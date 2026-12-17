import crypto from 'node:crypto';
import { Router, type Response } from 'express';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  calibrationRecords,
  devices,
  diagnosticVerificationEvents,
  measurements,
  patients,
  resultPassports,
  stripBatches,
  stripProfiles,
  testSessions,
} from '../db/schema.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import {
  appendAuditLog,
  buildUserOrHospitalScope,
  canAccessScopedRecord,
  getClientIp,
  sanitizeText,
  uniqueCode,
} from './helpers.ts';

export const integrityPassportRouter = Router();

function canonicalizeJson(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeJson);
  }
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(obj).sort()) {
      const entry = obj[key];
      if (entry !== undefined) {
        sorted[key] = canonicalizeJson(entry);
      }
    }
    return sorted;
  }
  return value;
}

export function computePassportSha256(
  payload: Record<string, unknown>,
  previousDigest: string | null,
): string {
  const canonical = JSON.stringify(
    canonicalizeJson({
      previousDigest: previousDigest ?? 'GENESIS',
      payload,
    }),
  );
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export async function mintResultPassportRecord(params: {
  tx: any;
  measurement: typeof measurements.$inferSelect;
  userUid: string;
  operatorLabel: string;
  verificationEventId?: number | null;
  verificationStatus?: string;
  checksPassed?: string[];
  warnings?: string[];
  verificationCode?: string | null;
}) {
  const {
    tx,
    measurement,
    userUid,
    operatorLabel,
    verificationEventId = measurement.integrityEventId ?? null,
    verificationStatus = measurement.verificationStatus ||
      (measurement.isSimulated ? 'SIMULATED' : 'VERIFIED'),
    checksPassed = [],
    warnings = [],
    verificationCode = null,
  } = params;

  const [existing] = await tx
    .select()
    .from(resultPassports)
    .where(eq(resultPassports.measurementId, measurement.id))
    .limit(1);
  if (existing) return existing;

  let patientRef = `UID:${userUid.slice(0, 10)}`;
  if (measurement.patientRecordId) {
    const [pat] = await tx
      .select({ uhid: patients.uhid })
      .from(patients)
      .where(eq(patients.id, measurement.patientRecordId))
      .limit(1);
    if (pat) patientRef = pat.uhid;
  }

  let deviceName =
    measurement.dataSource === 'manual_entry'
      ? 'Manual Clinical Log'
      : measurement.isSimulated
        ? 'Hema Nexus Simulator (ESP32-SIM)'
        : 'Unlinked Hardware';
  let deviceIdentifier =
    measurement.isSimulated ? 'SIM-HN-DEV-001' : 'MANUAL-ENTRY';
  let firmwareVersion: string | null = null;
  let calibrationCode: string | null = null;
  let calibrationRecordId: number | null = null;

  if (measurement.deviceId) {
    const [dev] = await tx
      .select()
      .from(devices)
      .where(eq(devices.id, measurement.deviceId))
      .limit(1);
    if (dev) {
      deviceName = dev.deviceName;
      deviceIdentifier = dev.deviceIdentifier;
      firmwareVersion = dev.firmwareVersion;
      const [latestCal] = await tx
        .select()
        .from(calibrationRecords)
        .where(eq(calibrationRecords.deviceId, dev.id))
        .orderBy(desc(calibrationRecords.calibrationDate))
        .limit(1);
      if (latestCal) {
        calibrationCode = latestCal.calibrationCode;
        calibrationRecordId = latestCal.id;
      }
    }
  }

  let stripCode: string | null = null;
  let stripLotNumber: string | null = null;
  if (measurement.stripBatchId) {
    const [batch] = await tx
      .select()
      .from(stripBatches)
      .where(eq(stripBatches.id, measurement.stripBatchId))
      .limit(1);
    if (batch) {
      stripLotNumber = batch.lotNumber;
      const [prof] = await tx
        .select({ stripCode: stripProfiles.stripCode })
        .from(stripProfiles)
        .where(eq(stripProfiles.id, batch.stripProfileId))
        .limit(1);
      if (prof) stripCode = prof.stripCode;
    }
  }

  let sessionCode: string | null = null;
  if (measurement.sessionId) {
    const [sess] = await tx
      .select({ sessionCode: testSessions.sessionCode })
      .from(testSessions)
      .where(eq(testSessions.id, measurement.sessionId))
      .limit(1);
    if (sess) sessionCode = sess.sessionCode;
  }

  const [lastPassport] = await tx
    .select({ sha256Digest: resultPassports.sha256Digest })
    .from(resultPassports)
    .orderBy(desc(resultPassports.id))
    .limit(1);

  const previousDigest = lastPassport?.sha256Digest ?? null;

  const passportPayload = {
    measurementId: measurement.id,
    testSlug: measurement.testType,
    testName: measurement.testName,
    measuredValue: measurement.measuredValue,
    secondaryValue: measurement.secondaryValue,
    unit: measurement.unit,
    measuredAt: new Date(measurement.measuredAt).toISOString(),
    clinicalStatus: measurement.status,
    dataSource: measurement.dataSource,
    isSimulated: measurement.isSimulated,
    fastingStatus: measurement.fastingStatus ?? null,
    patientRef,
    deviceName,
    deviceIdentifier,
    firmwareVersion,
    stripCode,
    stripLotNumber,
    calibrationCode,
    sessionCode,
    operatorLabel,
    checksPassed:
      checksPassed.length > 0
        ? checksPassed
        : [
            `Clinical status evaluated (${measurement.status})`,
            `Source recorded (${measurement.dataSource})`,
          ],
    warnings,
    verificationCode,
  };

  const sha256Digest = computePassportSha256(passportPayload, previousDigest);
  const passportCode = uniqueCode('HNP');

  const [created] = await tx
    .insert(resultPassports)
    .values({
      passportCode,
      measurementId: measurement.id,
      verificationEventId,
      userUid,
      patientRecordId: measurement.patientRecordId,
      hospitalId: measurement.hospitalId,
      deviceId: measurement.deviceId,
      stripBatchId: measurement.stripBatchId ?? null,
      calibrationRecordId,
      verificationStatus,
      sha256Digest,
      previousDigest,
      passportPayload,
    })
    .returning();

  return created;
}

// --- Integrity Verification Events (including preserved REJECTED attempts + retests) ---
integrityPassportRouter.get(
  '/integrity/events',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const scope = buildUserOrHospitalScope(
        diagnosticVerificationEvents.userUid,
        diagnosticVerificationEvents.hospitalId,
        dbUser,
      );
      const rows = await db
        .select()
        .from(diagnosticVerificationEvents)
        .where(scope)
        .orderBy(desc(diagnosticVerificationEvents.createdAt))
        .limit(120);
      res.json({ events: rows });
    } catch (error) {
      console.error('Failed to fetch verification events:', error);
      res.status(500).json({ error: 'Unable to load diagnostic integrity history.' });
    }
  },
);

integrityPassportRouter.post(
  '/integrity/events',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const body = req.body || {};

      const testSlug = sanitizeText(body.testSlug, 40);
      const dataSource = sanitizeText(body.dataSource, 40) || 'simulated_device';
      const overallStatus =
        body.overallStatus === 'VERIFIED' ||
        body.overallStatus === 'FLAGGED' ||
        body.overallStatus === 'PENDING_REVIEW' ||
        body.overallStatus === 'REJECTED' ||
        body.overallStatus === 'SIMULATED'
          ? body.overallStatus
          : 'PENDING_REVIEW';

      if (!testSlug || !body.stageSummary || typeof body.stageSummary !== 'object') {
        res.status(400).json({ error: 'testSlug and stageSummary are required.' });
        return;
      }

      const sessionId =
        body.sessionId && Number.isInteger(Number(body.sessionId))
          ? Number(body.sessionId)
          : null;
      const measurementId =
        body.measurementId && Number.isInteger(Number(body.measurementId))
          ? Number(body.measurementId)
          : null;
      const deviceId =
        body.deviceId && Number.isInteger(Number(body.deviceId))
          ? Number(body.deviceId)
          : null;
      const stripBatchId =
        body.stripBatchId && Number.isInteger(Number(body.stripBatchId))
          ? Number(body.stripBatchId)
          : null;
      const retestOfEventId =
        body.retestOfEventId && Number.isInteger(Number(body.retestOfEventId))
          ? Number(body.retestOfEventId)
          : null;

      if (retestOfEventId) {
        const [prior] = await db
          .select()
          .from(diagnosticVerificationEvents)
          .where(eq(diagnosticVerificationEvents.id, retestOfEventId))
          .limit(1);
        if (!prior || !canAccessScopedRecord(prior, dbUser)) {
          res.status(403).json({ error: 'Referenced prior verification attempt not authorized.' });
          return;
        }
      }

      const failureReasons = Array.isArray(body.failureReasons)
        ? body.failureReasons
            .filter((x: unknown): x is string => typeof x === 'string')
            .slice(0, 20)
        : [];

      const [created] = await db
        .insert(diagnosticVerificationEvents)
        .values({
          verificationCode: uniqueCode('HNV'),
          userUid: dbUser.uid,
          hospitalId: dbUser.hospitalId ?? null,
          sessionId,
          measurementId,
          deviceId,
          stripBatchId,
          testSlug,
          dataSource,
          isSimulated:
            Boolean(body.isSimulated) || dataSource === 'simulated_device',
          overallStatus,
          stageSummary: body.stageSummary as Record<string, unknown>,
          failureReasons,
          retestOfEventId,
          releasedToHistory: Boolean(body.releasedToHistory),
        })
        .returning();

      await appendAuditLog({
        userUid: dbUser.uid,
        actorRole: dbUser.role,
        hospitalId: dbUser.hospitalId,
        action:
          overallStatus === 'REJECTED'
            ? 'INTEGRITY_CHECK_REJECTED'
            : 'INTEGRITY_CHECK_RECORDED',
        entityType: 'verification_event',
        entityId: created.id,
        ipAddress: getClientIp(req),
        details: {
          verificationCode: created.verificationCode,
          testSlug,
          overallStatus,
          retestOfEventId,
          failureReasons,
        },
      });

      res.status(201).json({ event: created });
    } catch (error) {
      console.error('Failed to record verification event:', error);
      res.status(500).json({ error: 'Unable to save integrity verification event.' });
    }
  },
);

// --- Hema Result Passports ---
integrityPassportRouter.get(
  '/passports',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const scope = buildUserOrHospitalScope(
        resultPassports.userUid,
        resultPassports.hospitalId,
        dbUser,
      );
      const rows = await db
        .select()
        .from(resultPassports)
        .where(scope)
        .orderBy(desc(resultPassports.releasedAt))
        .limit(150);
      res.json({ passports: rows });
    } catch (error) {
      console.error('Failed to load Result Passports:', error);
      res.status(500).json({ error: 'Unable to load Result Passports.' });
    }
  },
);

integrityPassportRouter.get(
  '/passports/:codeOrMeasurementId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const param = sanitizeText(req.params.codeOrMeasurementId, 80);
      if (!param) {
        res.status(400).json({ error: 'Passport code or measurement ID is required.' });
        return;
      }

      const isNumeric = /^\d+$/.test(param);
      const [found] = await db
        .select()
        .from(resultPassports)
        .where(
          isNumeric
            ? eq(resultPassports.measurementId, Number(param))
            : eq(resultPassports.passportCode, param.toUpperCase()),
        )
        .limit(1);

      if (!found || !canAccessScopedRecord(found, dbUser)) {
        res.status(404).json({
          error:
            'Result Passport not found or not authorized for your signed-in account.',
        });
        return;
      }

      const recomputedDigest = computePassportSha256(
        found.passportPayload,
        found.previousDigest,
      );
      const integrityVerified = recomputedDigest === found.sha256Digest;

      res.json({
        passport: found,
        integrityVerified,
        recomputedDigest,
      });
    } catch (error) {
      console.error('Failed to verify Result Passport:', error);
      res.status(500).json({ error: 'Unable to verify Result Passport.' });
    }
  },
);

integrityPassportRouter.post(
  '/passports/backfill/:measurementId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const measurementId = Number(req.params.measurementId);
      if (!Number.isInteger(measurementId) || measurementId <= 0) {
        res.status(400).json({ error: 'Invalid measurementId.' });
        return;
      }

      const [meas] = await db
        .select()
        .from(measurements)
        .where(eq(measurements.id, measurementId))
        .limit(1);
      if (!meas || !canAccessScopedRecord(meas, dbUser)) {
        res.status(404).json({ error: 'Measurement not found.' });
        return;
      }

      const passport = await db.transaction(async (tx) =>
        mintResultPassportRecord({
          tx,
          measurement: meas,
          userUid: meas.userUid,
          operatorLabel: dbUser.fullName || dbUser.email,
        }),
      );

      res.status(201).json({ passport });
    } catch (error) {
      console.error('Failed to backfill Result Passport:', error);
      res.status(500).json({ error: 'Unable to issue Result Passport.' });
    }
  },
);
