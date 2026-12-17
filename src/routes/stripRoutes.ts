import { Router, type Response } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { ensureStripCatalogSeeded } from '../db/seed.ts';
import { stripBatches, stripProfiles, testTypes } from '../db/schema.ts';
import {
  requireAuth,
  requireRoles,
  type AuthRequest,
} from '../middleware/auth.ts';
import {
  appendAuditLog,
  buildUserOrHospitalScope,
  canAccessScopedRecord,
  getClientIp,
  sanitizeText,
} from './helpers.ts';

export const stripRouter = Router();

stripRouter.get('/profiles', requireAuth, async (_req: AuthRequest, res: Response) => {
  try {
    await ensureStripCatalogSeeded();
    const rows = await db
      .select()
      .from(stripProfiles)
      .orderBy(stripProfiles.testSlug, stripProfiles.stripCode);
    res.json({ profiles: rows });
  } catch (error) {
    console.error('Failed to load Strip DNA profiles:', error);
    res.status(500).json({ error: 'Unable to load Strip DNA profiles.' });
  }
});

stripRouter.post(
  '/profiles',
  requireAuth,
  requireRoles(
    'admin',
    'hospital_admin',
    'doctor',
    'nurse',
    'lab_technician',
    'hospital_operator',
    'clinician',
    'medical_centre_admin',
    'diagnostic_operator',
  ),
  async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const body = req.body || {};
      const stripCode = sanitizeText(body.stripCode, 60)?.toUpperCase();
      const testSlug = sanitizeText(body.testSlug, 40);
      const manufacturer = sanitizeText(body.manufacturer, 120);
      const productModel = sanitizeText(body.productModel, 120);
      const sensingTechnology = sanitizeText(body.sensingTechnology, 40) || 'electrochemical';
      const readerProtocol = sanitizeText(body.readerProtocol, 80);
      const calibrationProfileCode = sanitizeText(body.calibrationProfileCode, 60);
      const requiredSampleType = sanitizeText(body.requiredSampleType, 120);

      if (
        !stripCode ||
        !testSlug ||
        !manufacturer ||
        !productModel ||
        !readerProtocol ||
        !calibrationProfileCode ||
        !requiredSampleType
      ) {
        res.status(400).json({
          error:
            'stripCode, testSlug, manufacturer, productModel, readerProtocol, calibrationProfileCode, and requiredSampleType are required.',
        });
        return;
      }

      const [validTest] = await db
        .select({ slug: testTypes.slug })
        .from(testTypes)
        .where(eq(testTypes.slug, testSlug))
        .limit(1);
      if (!validTest) {
        res.status(400).json({ error: `Unknown diagnostic test slug: ${testSlug}` });
        return;
      }

      const compatibleReaderModels = Array.isArray(body.compatibleReaderModels)
        ? body.compatibleReaderModels
            .filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
            .slice(0, 12)
        : ['Hema Nexus Multi-Port v1', 'Hema Nexus Raspberry Pi Reader v2'];
      const compatibilityRestrictions = Array.isArray(body.compatibilityRestrictions)
        ? body.compatibilityRestrictions
            .filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
            .slice(0, 12)
        : [];
      const supportedQcChecks = Array.isArray(body.supportedQcChecks)
        ? body.supportedQcChecks
            .filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
            .slice(0, 12)
        : ['Batch expiry check', 'Calibration curve match'];

      const [created] = await db
        .insert(stripProfiles)
        .values({
          stripCode,
          testSlug,
          manufacturer,
          productModel,
          sensingTechnology,
          readerProtocol,
          calibrationProfileCode,
          requiredSampleType,
          compatibleReaderModels,
          compatibilityRestrictions,
          supportedQcChecks,
          isActive: true,
        })
        .returning();

      await appendAuditLog({
        userUid: dbUser.uid,
        actorRole: dbUser.role,
        hospitalId: dbUser.hospitalId,
        action: 'STRIP_PROFILE_CREATED',
        entityType: 'strip_profile',
        entityId: created.id,
        ipAddress: getClientIp(req),
        details: { stripCode, testSlug },
      });

      res.status(201).json({ profile: created });
    } catch (error: any) {
      if (error?.code === '23505') {
        res.status(409).json({ error: 'Strip code already exists in Strip DNA catalog.' });
        return;
      }
      console.error('Failed to create strip profile:', error);
      res.status(500).json({ error: 'Unable to create strip profile.' });
    }
  },
);

stripRouter.get('/batches', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureStripCatalogSeeded();
    const dbUser = req.dbUser!;
    const scope = buildUserOrHospitalScope(
      stripBatches.ownerUid,
      stripBatches.hospitalId,
      dbUser,
    );

    const [batchRows, profileRows] = await Promise.all([
      db
        .select()
        .from(stripBatches)
        .where(scope)
        .orderBy(desc(stripBatches.createdAt))
        .limit(150),
      db.select().from(stripProfiles),
    ]);

    const profileMap = new Map(profileRows.map((p) => [p.id, p]));
    const enriched = batchRows.map((b) => ({
      ...b,
      profile: profileMap.get(b.stripProfileId),
    }));

    res.json({ batches: enriched });
  } catch (error) {
    console.error('Failed to load strip batches:', error);
    res.status(500).json({ error: 'Unable to load strip batches.' });
  }
});

stripRouter.post('/batches', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const body = req.body || {};
    const stripProfileId = Number(body.stripProfileId);
    const lotNumber = sanitizeText(body.lotNumber, 60)?.toUpperCase();
    const expiryDateRaw = sanitizeText(body.expiryDate, 40);
    const qcStatus =
      body.qcStatus === 'pending' || body.qcStatus === 'failed'
        ? body.qcStatus
        : 'passed';
    const storageCondition = sanitizeText(body.storageCondition, 120);
    const maxUses = Math.min(Math.max(Number(body.maxUses) || 50, 1), 10000);

    if (!Number.isInteger(stripProfileId) || stripProfileId <= 0 || !lotNumber || !expiryDateRaw) {
      res.status(400).json({
        error: 'stripProfileId, lotNumber, and expiryDate are required.',
      });
      return;
    }

    const [profileRow] = await db
      .select()
      .from(stripProfiles)
      .where(eq(stripProfiles.id, stripProfileId))
      .limit(1);
    if (!profileRow) {
      res.status(404).json({ error: 'Referenced Strip DNA profile not found.' });
      return;
    }

    const expiryDate = new Date(expiryDateRaw);
    if (Number.isNaN(expiryDate.getTime())) {
      res.status(400).json({ error: 'Invalid expiryDate timestamp.' });
      return;
    }

    const slope = Number(body.slope);
    const offset = Number(body.offset);
    const lotFactor = Number(body.lotFactor);
    const calibrationParameters = {
      slope: Number.isFinite(slope) && slope > 0 ? slope : 1.0,
      offset: Number.isFinite(offset) ? offset : 0.0,
      lotFactor: Number.isFinite(lotFactor) && lotFactor > 0 ? lotFactor : 1.0,
      notes: sanitizeText(body.notes, 200) || undefined,
    };

    const barcodePayload =
      sanitizeText(body.barcodePayload, 160) ||
      `HNSTRIP|${profileRow.stripCode}|LOT:${lotNumber}|EXP:${expiryDate.toISOString().slice(0, 10)}`;

    const [created] = await db
      .insert(stripBatches)
      .values({
        stripProfileId,
        ownerUid: dbUser.uid,
        hospitalId: dbUser.hospitalId ?? null,
        lotNumber,
        barcodePayload,
        expiryDate,
        qcStatus,
        calibrationParameters,
        damageReported: Boolean(body.damageReported),
        storageCondition,
        usageCount: 0,
        maxUses,
      })
      .returning();

    await appendAuditLog({
      userUid: dbUser.uid,
      actorRole: dbUser.role,
      hospitalId: dbUser.hospitalId,
      action: 'STRIP_BATCH_REGISTERED',
      entityType: 'strip_batch',
      entityId: created.id,
      ipAddress: getClientIp(req),
      details: {
        stripCode: profileRow.stripCode,
        lotNumber,
        expiryDate: expiryDate.toISOString(),
        qcStatus,
      },
    });

    res.status(201).json({
      batch: { ...created, profile: profileRow },
    });
  } catch (error) {
    console.error('Failed to register strip batch:', error);
    res.status(500).json({ error: 'Unable to register strip batch.' });
  }
});

stripRouter.patch('/batches/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const batchId = Number(req.params.id);
    if (!Number.isInteger(batchId) || batchId <= 0) {
      res.status(400).json({ error: 'Invalid strip batch ID.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(stripBatches)
      .where(eq(stripBatches.id, batchId))
      .limit(1);
    if (!existing || !canAccessScopedRecord(existing, dbUser)) {
      res.status(404).json({ error: 'Strip batch not found.' });
      return;
    }

    const qcStatus =
      req.body?.qcStatus === 'passed' ||
      req.body?.qcStatus === 'pending' ||
      req.body?.qcStatus === 'failed'
        ? req.body.qcStatus
        : undefined;
    const damageReported =
      typeof req.body?.damageReported === 'boolean'
        ? req.body.damageReported
        : undefined;

    const [updated] = await db
      .update(stripBatches)
      .set({
        ...(qcStatus ? { qcStatus } : {}),
        ...(damageReported !== undefined ? { damageReported } : {}),
      })
      .where(eq(stripBatches.id, batchId))
      .returning();

    await appendAuditLog({
      userUid: dbUser.uid,
      actorRole: dbUser.role,
      hospitalId: dbUser.hospitalId,
      action: 'STRIP_BATCH_UPDATED',
      entityType: 'strip_batch',
      entityId: batchId,
      ipAddress: getClientIp(req),
      details: { qcStatus, damageReported },
    });

    res.json({ batch: updated });
  } catch (error) {
    console.error('Failed to update strip batch:', error);
    res.status(500).json({ error: 'Unable to update strip batch.' });
  }
});

stripRouter.post('/verify-barcode', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureStripCatalogSeeded();
    const dbUser = req.dbUser!;
    const rawBarcode = sanitizeText(req.body?.barcodePayload, 200);
    const targetTestSlug = sanitizeText(req.body?.testSlug, 40);
    const readerModel = sanitizeText(req.body?.readerModel, 100);

    if (!rawBarcode) {
      res.status(400).json({ error: 'Barcode/QR payload is required.' });
      return;
    }

    // Expected format: HNSTRIP|<STRIP_CODE>|LOT:<LOT>|EXP:<YYYY-MM-DD>
    const parts = rawBarcode.split('|').map((s) => s.trim());
    const stripCode = parts.length >= 2 && parts[0] === 'HNSTRIP' ? parts[1].toUpperCase() : rawBarcode.toUpperCase();
    const lotPart = parts.find((p) => p.startsWith('LOT:'))?.slice(4);
    const expPart = parts.find((p) => p.startsWith('EXP:'))?.slice(4);

    const [profileRow] = await db
      .select()
      .from(stripProfiles)
      .where(eq(stripProfiles.stripCode, stripCode))
      .limit(1);

    if (!profileRow) {
      res.status(200).json({
        valid: false,
        reason: `Unrecognized Strip DNA code (${stripCode}). No matching reagent profile found.`,
        profile: null,
        batch: null,
      });
      return;
    }

    const warnings: string[] = [];
    const errors: string[] = [];

    if (targetTestSlug && profileRow.testSlug !== targetTestSlug) {
      errors.push(
        `Strip ${profileRow.stripCode} is engineered for "${profileRow.testSlug}", not "${targetTestSlug}".`,
      );
    }

    if (
      readerModel &&
      profileRow.compatibleReaderModels.length > 0 &&
      !profileRow.compatibleReaderModels.some(
        (m) => m.toLowerCase() === readerModel.toLowerCase(),
      )
    ) {
      warnings.push(
        `Reader "${readerModel}" is outside validated Strip DNA compatibility list (${profileRow.compatibleReaderModels.join(', ')}).`,
      );
    }

    let matchedBatch: typeof stripBatches.$inferSelect | null = null;
    if (lotPart) {
      const scope = buildUserOrHospitalScope(
        stripBatches.ownerUid,
        stripBatches.hospitalId,
        dbUser,
      );
      const [foundBatch] = await db
        .select()
        .from(stripBatches)
        .where(
          and(
            scope,
            eq(stripBatches.stripProfileId, profileRow.id),
            eq(stripBatches.lotNumber, lotPart.toUpperCase()),
          ),
        )
        .limit(1);
      matchedBatch = foundBatch ?? null;
    }

    const expiryCheckDate = matchedBatch
      ? new Date(matchedBatch.expiryDate)
      : expPart
        ? new Date(expPart)
        : null;

    if (expiryCheckDate && !Number.isNaN(expiryCheckDate.getTime()) && expiryCheckDate < new Date()) {
      errors.push(`Reagent lot expired on ${expiryCheckDate.toISOString().slice(0, 10)}.`);
    }
    if (matchedBatch?.damageReported) {
      errors.push(`Lot ${matchedBatch.lotNumber} is flagged as damaged/contaminated.`);
    }
    if (matchedBatch?.qcStatus === 'failed') {
      errors.push(`Lot ${matchedBatch.lotNumber} failed quality control checks.`);
    }

    res.json({
      valid: errors.length === 0,
      profile: profileRow,
      batch: matchedBatch,
      parsedLot: lotPart || null,
      parsedExpiry: expPart || null,
      errors,
      warnings,
      scannerMethodNote:
        'Barcode verification checks registry metadata. Automated optical strip scanning requires attached camera/BLE scanner hardware.',
    });
  } catch (error) {
    console.error('Strip barcode verification failed:', error);
    res.status(500).json({ error: 'Unable to verify strip barcode payload.' });
  }
});
