import crypto from 'node:crypto';
import { Router, type Response } from 'express';
import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  calibrationRecords,
  deviceEvents,
  devices,
  facilityConsumables,
  hospitals,
  measurements,
  patientFacilityLinks,
  patientQrTokens,
  patients,
  reports,
  testSessions,
  users,
  type UserRole,
} from '../db/schema.ts';
import { registerLocalUser, toPublicUser } from '../db/users.ts';
import {
  requireAnyStaff,
  requireAuth,
  requireFacilityAdmin,
  type AuthRequest,
} from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { FACILITY_MANAGED_ROLES, isPatientRole } from '../utils/rbac.ts';
import {
  andAll,
  appendAuditLog,
  buildUserOrHospitalScope,
  canAccessPatientRecord,
  canAccessScopedRecord,
  ensureFacilityAllowsTestSlug,
  getClientIp,
  isAnyStaffRole,
  sanitizeText,
  uniqueCode,
} from './helpers.ts';

export const multiRoleRouter = Router();

const qrScanLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 45,
  keyPrefix: 'qr-scan',
  message: 'Too many QR verification attempts. Please wait a moment.',
});

function resolveRequestedHospitalId(
  dbUser: NonNullable<AuthRequest['dbUser']>,
  queryHospitalId?: unknown,
): number | null {
  if (dbUser.role === 'admin') {
    const parsed = Number(queryHospitalId);
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
  }
  return dbUser.hospitalId ?? null;
}

// ==========================================
// 1. PATIENT QR TOKEN LIFECYCLE & SCANNER
// ==========================================

multiRoleRouter.get('/qr/my-token', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const now = new Date();

    const activeRows = await db
      .select()
      .from(patientQrTokens)
      .where(
        and(
          eq(patientQrTokens.userUid, dbUser.uid),
          eq(patientQrTokens.status, 'active'),
        ),
      )
      .orderBy(desc(patientQrTokens.createdAt))
      .limit(1);

    if (activeRows[0] && new Date(activeRows[0].expiresAt) > now) {
      res.json({ qrToken: activeRows[0] });
      return;
    }

    if (activeRows[0]) {
      await db
        .update(patientQrTokens)
        .set({ status: 'expired' })
        .where(eq(patientQrTokens.id, activeRows[0].id));
    }

    // Also link to user's matching patient record if one exists
    const [matchedPatient] = await db
      .select({ id: patients.id, hospitalId: patients.hospitalId })
      .from(patients)
      .where(
        or(
          eq(patients.ownerUid, dbUser.uid),
          ilike(patients.email, dbUser.email),
        ),
      )
      .orderBy(desc(patients.createdAt))
      .limit(1);

    const token = `HNQR-${crypto.randomBytes(16).toString('hex').toUpperCase()}`;
    const expiresAt = new Date(Date.now() + 30 * 86400000);

    const [created] = await db
      .insert(patientQrTokens)
      .values({
        token,
        patientRecordId: matchedPatient?.id ?? null,
        userUid: dbUser.uid,
        hospitalId: matchedPatient?.hospitalId ?? dbUser.hospitalId ?? null,
        status: 'active',
        expiresAt,
      })
      .returning();

    res.json({ qrToken: created });
  } catch (error) {
    console.error('Failed to get patient QR token:', error);
    res.status(500).json({ error: 'Unable to load your Health QR token.' });
  }
});

multiRoleRouter.post(
  '/qr/my-token/rotate',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const token = `HNQR-${crypto.randomBytes(16).toString('hex').toUpperCase()}`;
      const expiresAt = new Date(Date.now() + 30 * 86400000);

      const [matchedPatient] = await db
        .select({ id: patients.id, hospitalId: patients.hospitalId })
        .from(patients)
        .where(
          or(
            eq(patients.ownerUid, dbUser.uid),
            ilike(patients.email, dbUser.email),
          ),
        )
        .orderBy(desc(patients.createdAt))
        .limit(1);

      const created = await db.transaction(async (tx) => {
        await tx
          .update(patientQrTokens)
          .set({ status: 'revoked' })
          .where(
            and(
              eq(patientQrTokens.userUid, dbUser.uid),
              eq(patientQrTokens.status, 'active'),
            ),
          );

        const [row] = await tx
          .insert(patientQrTokens)
          .values({
            token,
            patientRecordId: matchedPatient?.id ?? null,
            userUid: dbUser.uid,
            hospitalId: matchedPatient?.hospitalId ?? dbUser.hospitalId ?? null,
            status: 'active',
            expiresAt,
          })
          .returning();
        return row;
      });

      await appendAuditLog({
        userUid: dbUser.uid,
        actorRole: dbUser.role,
        hospitalId: dbUser.hospitalId,
        action: 'QR_TOKEN_ROTATED',
        entityType: 'patient_qr',
        entityId: created.id,
        ipAddress: getClientIp(req),
      });

      res.status(201).json({ qrToken: created });
    } catch (error) {
      console.error('Failed to rotate QR token:', error);
      res.status(500).json({ error: 'Unable to rotate QR token.' });
    }
  },
);

multiRoleRouter.post(
  '/qr/my-token/revoke',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      await db
        .update(patientQrTokens)
        .set({ status: 'revoked' })
        .where(
          and(
            eq(patientQrTokens.userUid, dbUser.uid),
            eq(patientQrTokens.status, 'active'),
          ),
        );

      await appendAuditLog({
        userUid: dbUser.uid,
        actorRole: dbUser.role,
        hospitalId: dbUser.hospitalId,
        action: 'QR_TOKEN_REVOKED',
        entityType: 'patient_qr',
        ipAddress: getClientIp(req),
      });

      res.json({ ok: true });
    } catch (error) {
      console.error('Failed to revoke QR token:', error);
      res.status(500).json({ error: 'Unable to revoke QR token.' });
    }
  },
);

multiRoleRouter.post(
  '/qr/facility-token',
  requireAuth,
  requireAnyStaff,
  async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const patientRecordId = Number(req.body?.patientRecordId);
      if (!Number.isInteger(patientRecordId) || patientRecordId <= 0) {
        res.status(400).json({ error: 'Valid patientRecordId is required.' });
        return;
      }

      const [patientRow] = await db
        .select()
        .from(patients)
        .where(eq(patients.id, patientRecordId))
        .limit(1);
      const access = patientRow
        ? await canAccessPatientRecord(patientRow, dbUser)
        : { allowed: false, readOnly: true };
      if (!patientRow || !access.allowed) {
        res.status(404).json({ error: 'Patient record not found.' });
        return;
      }

      const [existingActive] = await db
        .select()
        .from(patientQrTokens)
        .where(
          and(
            eq(patientQrTokens.patientRecordId, patientRow.id),
            eq(patientQrTokens.status, 'active'),
          ),
        )
        .orderBy(desc(patientQrTokens.createdAt))
        .limit(1);

      if (existingActive && new Date(existingActive.expiresAt) > new Date()) {
        res.json({ qrToken: existingActive });
        return;
      }

      const token = `HNQR-${crypto.randomBytes(16).toString('hex').toUpperCase()}`;
      const [created] = await db
        .insert(patientQrTokens)
        .values({
          token,
          patientRecordId: patientRow.id,
          userUid: null,
          hospitalId: patientRow.hospitalId ?? dbUser.hospitalId ?? null,
          status: 'active',
          expiresAt: new Date(Date.now() + 90 * 86400000),
        })
        .returning();

      res.status(201).json({ qrToken: created });
    } catch (error) {
      console.error('Failed to mint facility patient QR token:', error);
      res.status(500).json({ error: 'Unable to generate patient QR token.' });
    }
  },
);

multiRoleRouter.post(
  '/qr/scan',
  requireAuth,
  requireAnyStaff,
  qrScanLimiter,
  async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const rawInput = sanitizeText(req.body?.token, 400);
      if (!rawInput) {
        res.status(400).json({ error: 'QR token payload is required.' });
        return;
      }

      // Extract opaque token whether scanned directly ("HNQR-...") or via JSON wrapper ({ issuer:'hema-nexus', token:'HNQR-...' })
      let extractedToken = rawInput;
      if (rawInput.startsWith('{')) {
        try {
          const parsed = JSON.parse(rawInput) as Record<string, unknown>;
          if (typeof parsed.token === 'string' && parsed.token.trim()) {
            extractedToken = parsed.token.trim();
          } else if (typeof parsed.patientId === 'string' && parsed.patientId.trim()) {
            // Reject legacy non-token QR payloads unless matched to active user patientCode? No — enforce opaque tokens or look up user patientCode ONLY if user owns active token
            extractedToken = parsed.patientId.trim();
          }
        } catch {
          res.status(400).json({ error: 'Malformed QR payload.' });
          return;
        }
      }

      const [qrRow] = await db
        .select()
        .from(patientQrTokens)
        .where(eq(patientQrTokens.token, extractedToken.toUpperCase()))
        .limit(1);

      if (!qrRow) {
        await appendAuditLog({
          userUid: dbUser.uid,
          actorRole: dbUser.role,
          hospitalId: dbUser.hospitalId,
          action: 'QR_SCAN_INVALID',
          entityType: 'patient_qr',
          ipAddress: getClientIp(req),
          details: { reason: 'Unknown or invalid opaque token' },
        });
        res.status(404).json({
          error: 'Invalid or unrecognized Patient QR token.',
          code: 'QR_INVALID',
        });
        return;
      }

      if (qrRow.status === 'revoked') {
        await appendAuditLog({
          userUid: dbUser.uid,
          actorRole: dbUser.role,
          hospitalId: dbUser.hospitalId,
          action: 'QR_SCAN_REVOKED',
          entityType: 'patient_qr',
          entityId: qrRow.id,
          ipAddress: getClientIp(req),
        });
        res.status(410).json({
          error: 'This Patient QR token has been revoked by the patient or administrator.',
          code: 'QR_REVOKED',
        });
        return;
      }

      const now = new Date();
      if (qrRow.status === 'expired' || new Date(qrRow.expiresAt) <= now) {
        if (qrRow.status !== 'expired') {
          await db
            .update(patientQrTokens)
            .set({ status: 'expired' })
            .where(eq(patientQrTokens.id, qrRow.id));
        }
        await appendAuditLog({
          userUid: dbUser.uid,
          actorRole: dbUser.role,
          hospitalId: dbUser.hospitalId,
          action: 'QR_SCAN_EXPIRED',
          entityType: 'patient_qr',
          entityId: qrRow.id,
          ipAddress: getClientIp(req),
        });
        res.status(410).json({
          error: 'This Patient QR token has expired. Ask the patient to refresh their QR code.',
          code: 'QR_EXPIRED',
        });
        return;
      }

      const duplicateScan = Boolean(
        qrRow.lastScannedAt &&
          qrRow.lastScannedByUid === dbUser.uid &&
          now.getTime() - new Date(qrRow.lastScannedAt).getTime() < 15_000,
      );

      let resolvedPatient: typeof patients.$inferSelect | null = null;
      let facilityAccessMode: 'facility_record' | 'consented_share' | 'qr_checkin_linked' =
        'facility_record';

      if (qrRow.patientRecordId) {
        const [pat] = await db
          .select()
          .from(patients)
          .where(eq(patients.id, qrRow.patientRecordId))
          .limit(1);
        if (pat) {
          const access = await canAccessPatientRecord(pat, dbUser);
          if (access.allowed) {
            resolvedPatient = pat;
            facilityAccessMode =
              pat.hospitalId === dbUser.hospitalId || dbUser.role === 'admin'
                ? 'facility_record'
                : 'consented_share';
          }
        }
      }

      // If QR token was presented directly by a registered Patient account at check-in
      if (!resolvedPatient && qrRow.userUid) {
        const [userRow] = await db
          .select()
          .from(users)
          .where(eq(users.uid, qrRow.userUid))
          .limit(1);
        if (userRow) {
          // Check if this facility already has a patient record for this email/UHID
          const existingFacilityPat = await db
            .select()
            .from(patients)
            .where(
              and(
                dbUser.hospitalId
                  ? eq(patients.hospitalId, dbUser.hospitalId)
                  : eq(patients.ownerUid, dbUser.uid),
                or(
                  ilike(patients.email, userRow.email),
                  eq(patients.uhid, userRow.patientCode),
                ),
              ),
            )
            .limit(1);

          if (existingFacilityPat[0]) {
            resolvedPatient = existingFacilityPat[0];
            facilityAccessMode = 'qr_checkin_linked';
          } else {
            // Presenting physical QR at check-in authorizes this facility to link the patient chart
            const [createdPat] = await db
              .insert(patients)
              .values({
                ownerUid: dbUser.uid,
                hospitalId: dbUser.hospitalId ?? null,
                uhid: userRow.patientCode,
                fullName: userRow.fullName || userRow.email,
                dateOfBirth: userRow.dateOfBirth,
                phone: userRow.phone,
                email: userRow.email,
                notes: 'Checked in via verified Patient Health QR token.',
              })
              .returning();
            resolvedPatient = createdPat;
            facilityAccessMode = 'qr_checkin_linked';
          }
        }
      }

      if (!resolvedPatient) {
        await appendAuditLog({
          userUid: dbUser.uid,
          actorRole: dbUser.role,
          hospitalId: dbUser.hospitalId,
          action: 'QR_SCAN_UNAUTHORIZED_FACILITY',
          entityType: 'patient_qr',
          entityId: qrRow.id,
          ipAddress: getClientIp(req),
        });
        res.status(403).json({
          error:
            'Patient record is assigned to another facility and has not shared access with your facility.',
          code: 'QR_FACILITY_UNAUTHORIZED',
        });
        return;
      }

      await db
        .update(patientQrTokens)
        .set({
          lastScannedAt: now,
          lastScannedByUid: dbUser.uid,
          scanCount: sql`${patientQrTokens.scanCount} + 1`,
        })
        .where(eq(patientQrTokens.id, qrRow.id));

      const [recentMeasurements, recentSessions, recentReports] =
        await Promise.all([
          db
            .select()
            .from(measurements)
            .where(eq(measurements.patientRecordId, resolvedPatient.id))
            .orderBy(desc(measurements.measuredAt))
            .limit(12),
          db
            .select()
            .from(testSessions)
            .where(eq(testSessions.patientRecordId, resolvedPatient.id))
            .orderBy(desc(testSessions.startedAt))
            .limit(8),
          db
            .select()
            .from(reports)
            .where(eq(reports.patientRecordId, resolvedPatient.id))
            .orderBy(desc(reports.generatedAt))
            .limit(6),
        ]);

      await appendAuditLog({
        userUid: dbUser.uid,
        actorRole: dbUser.role,
        hospitalId: dbUser.hospitalId,
        action: duplicateScan ? 'QR_SCAN_DUPLICATE' : 'QR_SCAN_SUCCESS',
        entityType: 'patient',
        entityId: resolvedPatient.id,
        ipAddress: getClientIp(req),
        details: {
          qrTokenId: qrRow.id,
          uhid: resolvedPatient.uhid,
          facilityAccessMode,
          duplicateScan,
        },
      });

      res.json({
        patient: resolvedPatient,
        recentMeasurements,
        recentSessions,
        recentReports,
        duplicateScan,
        facilityAccessMode,
        scannedAt: now.toISOString(),
      });
    } catch (error) {
      console.error('QR scan failed:', error);
      res.status(500).json({ error: 'Unable to verify Patient QR token.' });
    }
  },
);

// ==========================================
// 2. PATIENT RECORD SHARING & CONSENT
// ==========================================

multiRoleRouter.get(
  '/facilities/directory',
  requireAuth,
  async (_req: AuthRequest, res: Response) => {
    try {
      const rows = await db
        .select({
          id: hospitals.id,
          hospitalCode: hospitals.hospitalCode,
          name: hospitals.name,
          facilityType: hospitals.facilityType,
          address: hospitals.address,
          accountStatus: hospitals.accountStatus,
        })
        .from(hospitals)
        .where(eq(hospitals.accountStatus, 'active'))
        .orderBy(hospitals.name);
      res.json({ facilities: rows });
    } catch (error) {
      console.error('Failed to list facilities directory:', error);
      res.status(500).json({ error: 'Unable to load authorized facilities.' });
    }
  },
);

multiRoleRouter.get(
  '/patient/shares',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const shareRows = await db
        .select()
        .from(patientFacilityLinks)
        .where(eq(patientFacilityLinks.patientUid, dbUser.uid))
        .orderBy(desc(patientFacilityLinks.createdAt));

      const facilityIds = Array.from(
        new Set(
          shareRows
            .map((s) => s.facilityId)
            .filter((id): id is number => id !== null),
        ),
      );
      const hospRows =
        facilityIds.length > 0 ? await db.select().from(hospitals) : [];
      const hospMap = new Map(hospRows.map((h) => [h.id, h]));

      const enriched = shareRows.map((s) => {
        const fac = s.facilityId ? hospMap.get(s.facilityId) : undefined;
        return {
          ...s,
          facilityName: fac?.name ?? null,
          facilityType: fac?.facilityType ?? null,
        };
      });

      res.json({ shares: enriched });
    } catch (error) {
      console.error('Failed to load patient shares:', error);
      res.status(500).json({ error: 'Unable to load shared record permissions.' });
    }
  },
);

multiRoleRouter.post(
  '/patient/shares',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const facilityIdRaw = req.body?.facilityId;
      const facilityId =
        facilityIdRaw !== null && facilityIdRaw !== undefined && facilityIdRaw !== ''
          ? Number(facilityIdRaw)
          : null;
      const recipientEmail = sanitizeText(req.body?.recipientEmail, 160)?.toLowerCase() ?? null;
      const accessScope =
        req.body?.accessScope === 'reports_only'
          ? 'reports_only'
          : 'full_diagnostic';
      const notes = sanitizeText(req.body?.notes, 240);
      const expiresInDays = Number(req.body?.expiresInDays);
      const expiresAt =
        Number.isFinite(expiresInDays) && expiresInDays > 0 && expiresInDays <= 365
          ? new Date(Date.now() + expiresInDays * 86400000)
          : null;

      if (!facilityId && !recipientEmail) {
        res.status(400).json({
          error: 'Select an authorized hospital/centre or enter a clinician email.',
        });
        return;
      }

      if (facilityId !== null) {
        if (!Number.isInteger(facilityId) || facilityId <= 0) {
          res.status(400).json({ error: 'Invalid facilityId.' });
          return;
        }
        const [fac] = await db
          .select({ id: hospitals.id })
          .from(hospitals)
          .where(eq(hospitals.id, facilityId))
          .limit(1);
        if (!fac) {
          res.status(404).json({ error: 'Selected hospital or clinic not found.' });
          return;
        }
      }

      // Match or create a personal patient record anchor so shared facilities can view timeline
      let [patientRow] = await db
        .select()
        .from(patients)
        .where(
          or(
            eq(patients.ownerUid, dbUser.uid),
            ilike(patients.email, dbUser.email),
          ),
        )
        .orderBy(desc(patients.createdAt))
        .limit(1);

      if (!patientRow) {
        const [createdPat] = await db
          .insert(patients)
          .values({
            ownerUid: dbUser.uid,
            hospitalId: null,
            uhid: dbUser.patientCode,
            fullName: dbUser.fullName || dbUser.email,
            dateOfBirth: dbUser.dateOfBirth,
            phone: dbUser.phone,
            email: dbUser.email,
            notes: 'Self-registered patient health profile',
          })
          .returning();
        patientRow = createdPat;
      }

      const [created] = await db
        .insert(patientFacilityLinks)
        .values({
          patientRecordId: patientRow.id,
          patientUid: dbUser.uid,
          facilityId,
          recipientEmail,
          accessScope,
          consentStatus: 'active',
          grantedByUid: dbUser.uid,
          expiresAt,
          notes,
        })
        .returning();

      await appendAuditLog({
        userUid: dbUser.uid,
        actorRole: dbUser.role,
        hospitalId: facilityId,
        action: 'PATIENT_RECORD_SHARED',
        entityType: 'patient_share',
        entityId: created.id,
        ipAddress: getClientIp(req),
        details: { facilityId, recipientEmail, accessScope },
      });

      res.status(201).json({ share: created });
    } catch (error) {
      console.error('Failed to share patient records:', error);
      res.status(500).json({ error: 'Unable to create record sharing consent.' });
    }
  },
);

multiRoleRouter.delete(
  '/patient/shares/:id',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const shareId = Number(req.params.id);
      if (!Number.isInteger(shareId) || shareId <= 0) {
        res.status(400).json({ error: 'Invalid share ID.' });
        return;
      }

      const [existing] = await db
        .select()
        .from(patientFacilityLinks)
        .where(eq(patientFacilityLinks.id, shareId))
        .limit(1);

      if (!existing || (existing.patientUid !== dbUser.uid && dbUser.role !== 'admin')) {
        res.status(404).json({ error: 'Share consent record not found.' });
        return;
      }

      const [updated] = await db
        .update(patientFacilityLinks)
        .set({ consentStatus: 'revoked' })
        .where(eq(patientFacilityLinks.id, shareId))
        .returning();

      await appendAuditLog({
        userUid: dbUser.uid,
        actorRole: dbUser.role,
        hospitalId: existing.facilityId,
        action: 'PATIENT_SHARE_REVOKED',
        entityType: 'patient_share',
        entityId: shareId,
        ipAddress: getClientIp(req),
      });

      res.json({ share: updated });
    } catch (error) {
      console.error('Failed to revoke share consent:', error);
      res.status(500).json({ error: 'Unable to revoke share consent.' });
    }
  },
);

// ==========================================
// 3. FACILITY OVERVIEW, STAFF MANAGEMENT & QUEUE
// ==========================================

multiRoleRouter.get(
  '/facility/overview',
  requireAuth,
  requireAnyStaff,
  async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const targetHospitalId = resolveRequestedHospitalId(
        dbUser,
        req.query.hospitalId,
      );

      const [facility] = targetHospitalId
        ? await db
            .select()
            .from(hospitals)
            .where(eq(hospitals.id, targetHospitalId))
            .limit(1)
        : [null];

      const patientScope = buildUserOrHospitalScope(
        patients.ownerUid,
        patients.hospitalId,
        dbUser,
      );
      const sessionScope = buildUserOrHospitalScope(
        testSessions.userUid,
        testSessions.hospitalId,
        dbUser,
      );
      const measScope = buildUserOrHospitalScope(
        measurements.userUid,
        measurements.hospitalId,
        dbUser,
      );
      const devScope = buildUserOrHospitalScope(
        devices.ownerUid,
        devices.hospitalId,
        dbUser,
      );

      const [
        patRows,
        sessionRows,
        measRows,
        devRows,
        calRows,
        errEvents,
        consumableRows,
        staffRows,
      ] = await Promise.all([
        db.select({ id: patients.id }).from(patients).where(patientScope),
        db
          .select()
          .from(testSessions)
          .where(sessionScope)
          .orderBy(desc(testSessions.startedAt))
          .limit(300),
        db
          .select({
            id: measurements.id,
            measuredAt: measurements.measuredAt,
            status: measurements.status,
            validationStatus: measurements.validationStatus,
          })
          .from(measurements)
          .where(measScope)
          .orderBy(desc(measurements.measuredAt))
          .limit(500),
        db.select().from(devices).where(devScope),
        targetHospitalId
          ? db
              .select()
              .from(calibrationRecords)
              .where(eq(calibrationRecords.hospitalId, targetHospitalId))
              .limit(100)
          : Promise.resolve([]),
        db
          .select({ id: deviceEvents.id, deviceId: deviceEvents.deviceId })
          .from(deviceEvents)
          .where(eq(deviceEvents.eventType, 'error'))
          .limit(100),
        targetHospitalId
          ? db
              .select()
              .from(facilityConsumables)
              .where(eq(facilityConsumables.hospitalId, targetHospitalId))
          : db
              .select()
              .from(facilityConsumables)
              .where(eq(facilityConsumables.ownerUid, dbUser.uid)),
        targetHospitalId
          ? db
              .select({ id: users.id })
              .from(users)
              .where(eq(users.hospitalId, targetHospitalId))
          : Promise.resolve([]),
      ]);

      const todayPrefix = new Date().toISOString().slice(0, 10);
      const testsToday = measRows.filter(
        (m) => new Date(m.measuredAt).toISOString().slice(0, 10) === todayPrefix,
      ).length;
      const awaitingReviewCount = sessionRows.filter(
        (s) => s.queueStatus === 'awaiting_review',
      ).length;
      const completedTestsCount = sessionRows.filter(
        (s) => s.sessionStatus === 'completed' || s.queueStatus === 'completed',
      ).length;
      const flaggedResultsCount = measRows.filter(
        (m) => m.status !== 'normal' || m.validationStatus === 'flagged',
      ).length;
      const queuedCount = sessionRows.filter(
        (s) => s.queueStatus === 'queued' || s.queueStatus === 'in_progress',
      ).length;
      const walkInTodayCount = sessionRows.filter(
        (s) =>
          s.visitType === 'walk_in' &&
          new Date(s.startedAt).toISOString().slice(0, 10) === todayPrefix,
      ).length;
      const connectedDevicesCount = devRows.filter(
        (d) => d.status === 'connected',
      ).length;

      const devIdSet = new Set(devRows.map((d) => d.id));
      const maintenanceAlertsCount =
        devRows.filter(
          (d) =>
            d.calibrationStatus === 'due' || d.calibrationStatus === 'overdue',
        ).length +
        calRows.filter(
          (c) =>
            c.calibrationStatus === 'failed' ||
            c.calibrationStatus === 'expired',
        ).length +
        errEvents.filter((e) => devIdSet.has(e.deviceId)).length;

      const lowStockConsumablesCount = consumableRows.filter(
        (c) => c.quantityOnHand <= c.reorderLevel,
      ).length;

      res.json({
        overview: {
          facility: facility ?? null,
          totalPatients: patRows.length,
          testsToday,
          awaitingReviewCount,
          completedTestsCount,
          flaggedResultsCount,
          queuedCount,
          walkInTodayCount,
          connectedDevicesCount,
          maintenanceAlertsCount,
          lowStockConsumablesCount,
          staffCount: staffRows.length,
        },
      });
    } catch (error) {
      console.error('Failed to compute facility overview:', error);
      res.status(500).json({ error: 'Unable to load facility overview metrics.' });
    }
  },
);

multiRoleRouter.get(
  '/facility/staff',
  requireAuth,
  requireAnyStaff,
  async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const targetHospitalId = resolveRequestedHospitalId(
        dbUser,
        req.query.hospitalId,
      );

      if (!targetHospitalId) {
        res.json({ staff: [dbUser] });
        return;
      }

      const rows = await db
        .select()
        .from(users)
        .where(eq(users.hospitalId, targetHospitalId))
        .orderBy(desc(users.createdAt));

      res.json({ staff: rows.map(toPublicUser) });
    } catch (error) {
      console.error('Failed to list facility staff:', error);
      res.status(500).json({ error: 'Unable to load facility staff list.' });
    }
  },
);

multiRoleRouter.post(
  '/facility/staff',
  requireAuth,
  requireFacilityAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const actor = req.dbUser!;
      const targetHospitalId = resolveRequestedHospitalId(
        actor,
        req.body?.hospitalId,
      );

      if (!targetHospitalId) {
        res.status(400).json({
          error: 'An active hospital or medical centre must be linked before adding staff.',
        });
        return;
      }

      const [facility] = await db
        .select()
        .from(hospitals)
        .where(eq(hospitals.id, targetHospitalId))
        .limit(1);
      if (!facility) {
        res.status(404).json({ error: 'Facility not found.' });
        return;
      }

      const email = sanitizeText(req.body?.email, 160)?.toLowerCase();
      const fullName = sanitizeText(req.body?.fullName, 120);
      const phone = sanitizeText(req.body?.phone, 40);
      const password =
        typeof req.body?.password === 'string' ? req.body.password : '';
      const roleRaw = sanitizeText(req.body?.role, 40) as UserRole | null;

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Valid staff email address is required.' });
        return;
      }
      if (!fullName) {
        res.status(400).json({ error: 'Staff member full name is required.' });
        return;
      }
      if (password.length < 8 || password.length > 128) {
        res.status(400).json({
          error: 'Temporary password must be between 8 and 128 characters.',
        });
        return;
      }

      const facilityType =
        facility.facilityType === 'small_medical_centre' ||
        facility.facilityType === 'diagnostic_centre'
          ? facility.facilityType
          : 'hospital';
      const allowedForFacility = FACILITY_MANAGED_ROLES[facilityType];

      if (!roleRaw || roleRaw === 'admin' || !allowedForFacility.includes(roleRaw)) {
        res.status(403).json({
          error: `Role "${roleRaw || 'none'}" is not permitted for ${facility.name} (${facilityType.replace(/_/g, ' ')}).`,
        });
        return;
      }

      const created = await registerLocalUser({
        email,
        password,
        fullName,
        phone,
        role: roleRaw,
        hospitalId: facility.id,
      });

      await appendAuditLog({
        userUid: actor.uid,
        actorRole: actor.role,
        hospitalId: facility.id,
        action: 'STAFF_PROVISIONED',
        entityType: 'user',
        entityId: created.uid,
        ipAddress: getClientIp(req),
        details: {
          staffEmail: created.email,
          assignedRole: created.role,
          facilityId: facility.id,
        },
      });

      res.status(201).json({ staffMember: created });
    } catch (error: any) {
      if (error instanceof Error && error.message === 'EMAIL_EXISTS') {
        res.status(409).json({
          error: 'An account with this email already exists in Hema Nexus.',
        });
        return;
      }
      console.error('Failed to provision facility staff:', error);
      res.status(500).json({ error: 'Unable to provision staff account.' });
    }
  },
);

multiRoleRouter.patch(
  '/facility/staff/:uid',
  requireAuth,
  requireFacilityAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const actor = req.dbUser!;
      const targetUid = sanitizeText(req.params.uid, 128);
      if (!targetUid) {
        res.status(400).json({ error: 'Invalid staff UID.' });
        return;
      }

      const [target] = await db
        .select()
        .from(users)
        .where(eq(users.uid, targetUid))
        .limit(1);
      if (!target) {
        res.status(404).json({ error: 'Staff member not found.' });
        return;
      }

      if (
        actor.role !== 'admin' &&
        (!actor.hospitalId || target.hospitalId !== actor.hospitalId)
      ) {
        res.status(403).json({
          error: 'You can only manage staff assigned to your own facility.',
        });
        return;
      }

      if (target.role === 'admin' && actor.role !== 'admin') {
        res.status(403).json({
          error: 'Facility administrators cannot modify platform administrator accounts.',
        });
        return;
      }

      const roleRaw = sanitizeText(req.body?.role, 40) as UserRole | null;
      const statusRaw =
        req.body?.accountStatus === 'active' ||
        req.body?.accountStatus === 'suspended' ||
        req.body?.accountStatus === 'pending'
          ? req.body.accountStatus
          : undefined;

      if (roleRaw) {
        if (roleRaw === 'admin') {
          res.status(403).json({
            error: 'Platform administrator role cannot be assigned here.',
          });
          return;
        }
        const allowedSet = new Set([
          ...FACILITY_MANAGED_ROLES.hospital,
          ...FACILITY_MANAGED_ROLES.small_medical_centre,
          ...FACILITY_MANAGED_ROLES.diagnostic_centre,
          'patient',
          'consumer',
        ]);
        if (!allowedSet.has(roleRaw)) {
          res.status(400).json({ error: 'Invalid role value.' });
          return;
        }
      }

      if (
        target.uid === actor.uid &&
        (statusRaw === 'suspended' || (roleRaw && roleRaw !== actor.role))
      ) {
        res.status(400).json({
          error: 'You cannot demote or suspend your own active admin session.',
        });
        return;
      }

      const [updated] = await db
        .update(users)
        .set({
          ...(roleRaw ? { role: roleRaw } : {}),
          ...(statusRaw ? { accountStatus: statusRaw } : {}),
          updatedAt: new Date(),
        })
        .where(eq(users.uid, targetUid))
        .returning();

      await appendAuditLog({
        userUid: actor.uid,
        actorRole: actor.role,
        hospitalId: actor.hospitalId ?? target.hospitalId,
        action: 'STAFF_ROLE_UPDATED',
        entityType: 'user',
        entityId: targetUid,
        ipAddress: getClientIp(req),
        details: { role: roleRaw, accountStatus: statusRaw },
      });

      res.json({ staffMember: toPublicUser(updated) });
    } catch (error) {
      console.error('Failed to update staff member:', error);
      res.status(500).json({ error: 'Unable to update staff account.' });
    }
  },
);

// ==========================================
// 4. FACILITY TEST QUEUE & WALK-IN CHECK-IN
// ==========================================

multiRoleRouter.get(
  '/facility/queue',
  requireAuth,
  requireAnyStaff,
  async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const sessionScope = buildUserOrHospitalScope(
        testSessions.userUid,
        testSessions.hospitalId,
        dbUser,
      );
      const statusFilter = sanitizeText(req.query.queueStatus, 40);
      const visitFilter = sanitizeText(req.query.visitType, 30);

      const whereClause = andAll([
        sessionScope,
        statusFilter && statusFilter !== 'all'
          ? eq(testSessions.queueStatus, statusFilter)
          : undefined,
        visitFilter && visitFilter !== 'all'
          ? eq(testSessions.visitType, visitFilter)
          : undefined,
      ]);

      const sessions = await db
        .select()
        .from(testSessions)
        .where(whereClause)
        .orderBy(desc(testSessions.startedAt), desc(testSessions.id))
        .limit(120);

      const patientScope = buildUserOrHospitalScope(
        patients.ownerUid,
        patients.hospitalId,
        dbUser,
      );
      const patRows = await db.select().from(patients).where(patientScope);
      const patMap = new Map(patRows.map((p) => [p.id, p]));

      const enriched = sessions.map((s) => {
        const pat = s.patientRecordId ? patMap.get(s.patientRecordId) : undefined;
        return {
          ...s,
          patientName: pat?.fullName ?? null,
          patientUhid: pat?.uhid ?? null,
        };
      });

      res.json({ queue: enriched });
    } catch (error) {
      console.error('Failed to load facility test queue:', error);
      res.status(500).json({ error: 'Unable to load diagnostic test queue.' });
    }
  },
);

multiRoleRouter.post(
  '/facility/walk-in',
  requireAuth,
  requireAnyStaff,
  async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const body = req.body || {};
      const existingPatientId = Number(body.patientRecordId);
      const selectedParameters = Array.isArray(body.selectedParameters)
        ? body.selectedParameters
            .filter((s: unknown): s is string => typeof s === 'string' && s.trim().length > 0)
            .slice(0, 15)
        : [];

      if (selectedParameters.length === 0) {
        res.status(400).json({
          error: 'Select at least one diagnostic parameter for the walk-in queue.',
        });
        return;
      }

      if (dbUser.hospitalId) {
        for (const slug of selectedParameters) {
          const authCheck = await ensureFacilityAllowsTestSlug(
            dbUser.hospitalId,
            slug,
          );
          if (!authCheck.allowed) {
            res.status(403).json({
              error:
                authCheck.reason ||
                `Test "${slug}" is not authorized for your facility.`,
            });
            return;
          }
        }
      }

      let patientRow: typeof patients.$inferSelect | null = null;
      if (Number.isInteger(existingPatientId) && existingPatientId > 0) {
        const [found] = await db
          .select()
          .from(patients)
          .where(eq(patients.id, existingPatientId))
          .limit(1);
        const access = found
          ? await canAccessPatientRecord(found, dbUser)
          : { allowed: false, readOnly: true };
        if (!found || !access.allowed) {
          res.status(404).json({ error: 'Patient record not found.' });
          return;
        }
        patientRow = found;
      } else {
        const fullName = sanitizeText(body.fullName, 120);
        const phone = sanitizeText(body.phone, 40);
        const sex = sanitizeText(body.sex, 24);
        const dateOfBirth =
          typeof body.dateOfBirth === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dateOfBirth.trim())
            ? body.dateOfBirth.trim()
            : null;
        if (!fullName) {
          res.status(400).json({
            error: 'Patient full name is required for walk-in registration.',
          });
          return;
        }
        const uhid = `WLK-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
        const [createdPat] = await db
          .insert(patients)
          .values({
            ownerUid: dbUser.uid,
            hospitalId: dbUser.hospitalId ?? null,
            uhid,
            fullName,
            phone,
            sex,
            dateOfBirth,
            notes: sanitizeText(body.notes, 260) || 'Walk-in diagnostic check-in',
          })
          .returning();
        patientRow = createdPat;
      }

      const [createdSession] = await db
        .insert(testSessions)
        .values({
          sessionCode: uniqueCode('HN-WLK'),
          userUid: dbUser.uid,
          patientRecordId: patientRow.id,
          hospitalId: dbUser.hospitalId ?? patientRow.hospitalId ?? null,
          operatorName: dbUser.fullName || dbUser.email,
          testMode:
            body.testMode === 'real' || body.testMode === 'manual'
              ? body.testMode
              : 'simulated',
          sessionStatus: 'in_progress',
          completionStatus: 'incomplete',
          queueStatus: 'queued',
          visitType: 'walk_in',
          selectedParameters,
        })
        .returning();

      await appendAuditLog({
        userUid: dbUser.uid,
        actorRole: dbUser.role,
        hospitalId: dbUser.hospitalId,
        action: 'WALK_IN_QUEUED',
        entityType: 'test_session',
        entityId: createdSession.id,
        ipAddress: getClientIp(req),
        details: {
          patientId: patientRow.id,
          uhid: patientRow.uhid,
          selectedParameters,
        },
      });

      res.status(201).json({ patient: patientRow, session: createdSession });
    } catch (error) {
      console.error('Walk-in registration failed:', error);
      res.status(500).json({ error: 'Unable to check in walk-in patient.' });
    }
  },
);

// ==========================================
// 5. FACILITY CONSUMABLES / REAGENT INVENTORY
// ==========================================

multiRoleRouter.get(
  '/facility/consumables',
  requireAuth,
  requireAnyStaff,
  async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const scope = buildUserOrHospitalScope(
        facilityConsumables.ownerUid,
        facilityConsumables.hospitalId,
        dbUser,
      );
      const rows = await db
        .select()
        .from(facilityConsumables)
        .where(scope)
        .orderBy(facilityConsumables.itemName);
      res.json({ consumables: rows });
    } catch (error) {
      console.error('Failed to load facility consumables:', error);
      res.status(500).json({ error: 'Unable to load consumables inventory.' });
    }
  },
);

multiRoleRouter.post(
  '/facility/consumables',
  requireAuth,
  requireAnyStaff,
  async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const body = req.body || {};
      const itemName = sanitizeText(body.itemName, 140);
      const category =
        body.category === 'reagent_strip' ||
        body.category === 'lancet' ||
        body.category === 'cuvette' ||
        body.category === 'swab' ||
        body.category === 'ppe'
          ? body.category
          : 'other';
      const lotNumber = sanitizeText(body.lotNumber, 60);
      const quantityOnHand = Math.max(0, Math.min(Number(body.quantityOnHand) || 0, 100000));
      const reorderLevel = Math.max(0, Math.min(Number(body.reorderLevel) || 10, 10000));
      const unit = sanitizeText(body.unit, 30) || 'units';
      const notes = sanitizeText(body.notes, 240);
      const expiryDate =
        typeof body.expiryDate === 'string' && body.expiryDate.trim()
          ? new Date(body.expiryDate)
          : null;

      if (!itemName) {
        res.status(400).json({ error: 'Consumable item name is required.' });
        return;
      }
      if (expiryDate && Number.isNaN(expiryDate.getTime())) {
        res.status(400).json({ error: 'Invalid expiry date.' });
        return;
      }

      const [created] = await db
        .insert(facilityConsumables)
        .values({
          hospitalId: dbUser.hospitalId ?? null,
          ownerUid: dbUser.uid,
          itemName,
          category,
          lotNumber,
          quantityOnHand,
          reorderLevel,
          unit,
          expiryDate,
          notes,
        })
        .returning();

      await appendAuditLog({
        userUid: dbUser.uid,
        actorRole: dbUser.role,
        hospitalId: dbUser.hospitalId,
        action: 'CONSUMABLE_ADDED',
        entityType: 'consumable',
        entityId: created.id,
        ipAddress: getClientIp(req),
        details: { itemName, category, quantityOnHand },
      });

      res.status(201).json({ consumable: created });
    } catch (error) {
      console.error('Failed to add consumable:', error);
      res.status(500).json({ error: 'Unable to save consumable stock item.' });
    }
  },
);

multiRoleRouter.patch(
  '/facility/consumables/:id',
  requireAuth,
  requireAnyStaff,
  async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid consumable ID.' });
        return;
      }

      const [existing] = await db
        .select()
        .from(facilityConsumables)
        .where(eq(facilityConsumables.id, id))
        .limit(1);
      if (!existing || !canAccessScopedRecord(existing, dbUser)) {
        res.status(404).json({ error: 'Consumable item not found.' });
        return;
      }

      const quantityOnHand =
        req.body?.quantityOnHand !== undefined
          ? Math.max(0, Math.min(Number(req.body.quantityOnHand), 100000))
          : undefined;
      const reorderLevel =
        req.body?.reorderLevel !== undefined
          ? Math.max(0, Math.min(Number(req.body.reorderLevel), 10000))
          : undefined;
      const lotNumber =
        req.body?.lotNumber !== undefined
          ? sanitizeText(req.body.lotNumber, 60)
          : undefined;

      const [updated] = await db
        .update(facilityConsumables)
        .set({
          ...(quantityOnHand !== undefined && Number.isFinite(quantityOnHand)
            ? { quantityOnHand }
            : {}),
          ...(reorderLevel !== undefined && Number.isFinite(reorderLevel)
            ? { reorderLevel }
            : {}),
          ...(lotNumber !== undefined ? { lotNumber } : {}),
          updatedAt: new Date(),
        })
        .where(eq(facilityConsumables.id, id))
        .returning();

      res.json({ consumable: updated });
    } catch (error) {
      console.error('Failed to update consumable:', error);
      res.status(500).json({ error: 'Unable to update consumable stock.' });
    }
  },
);

multiRoleRouter.delete(
  '/facility/consumables/:id',
  requireAuth,
  requireAnyStaff,
  async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid consumable ID.' });
        return;
      }

      const [existing] = await db
        .select()
        .from(facilityConsumables)
        .where(eq(facilityConsumables.id, id))
        .limit(1);
      if (!existing || !canAccessScopedRecord(existing, dbUser)) {
        res.status(404).json({ error: 'Consumable item not found.' });
        return;
      }

      await db
        .delete(facilityConsumables)
        .where(eq(facilityConsumables.id, id));
      res.json({ deletedId: id });
    } catch (error) {
      console.error('Failed to delete consumable:', error);
      res.status(500).json({ error: 'Unable to remove consumable item.' });
    }
  },
);
