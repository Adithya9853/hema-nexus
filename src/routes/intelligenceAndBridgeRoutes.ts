import { GoogleGenAI } from '@google/genai';
import { Router, type Response } from 'express';
import { and, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  calibrationRecords,
  clinicalAnnotations,
  deviceEvents,
  deviceHealthTelemetry,
  devices,
  diagnosticVerificationEvents,
  hospitals,
  measurements,
  patients,
  reports,
  resultPassports,
  stripBatches,
  stripProfiles,
  testSessions,
  testTypes,
} from '../db/schema.ts';
import {
  requireAuth,
  requireRoles,
  type AuthRequest,
} from '../middleware/auth.ts';
import {
  andAll,
  appendAuditLog,
  buildUserOrHospitalScope,
  canAccessPatientRecord,
  canAccessScopedRecord,
  getClientIp,
  sanitizeText,
} from './helpers.ts';

export const intelligenceBridgeRouter = Router();

let cachedAi: GoogleGenAI | null = null;
function getServerGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey: apiKey.trim(),
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAi;
}

// --- 1. Hema Device Health Intelligence ---
intelligenceBridgeRouter.get(
  '/device-intelligence/:deviceId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const deviceId = Number(req.params.deviceId);
      if (!Number.isInteger(deviceId) || deviceId <= 0) {
        res.status(400).json({ error: 'Invalid device ID.' });
        return;
      }

      const [device] = await db
        .select()
        .from(devices)
        .where(eq(devices.id, deviceId))
        .limit(1);
      if (!device || !canAccessScopedRecord(device, dbUser)) {
        res.status(404).json({ error: 'Device not found.' });
        return;
      }

      const [events, calRows, telemetryRows, sessionRows, measRows, verifRows] =
        await Promise.all([
          db
            .select()
            .from(deviceEvents)
            .where(eq(deviceEvents.deviceId, deviceId))
            .orderBy(desc(deviceEvents.createdAt))
            .limit(120),
          db
            .select()
            .from(calibrationRecords)
            .where(eq(calibrationRecords.deviceId, deviceId))
            .orderBy(desc(calibrationRecords.calibrationDate))
            .limit(60),
          db
            .select()
            .from(deviceHealthTelemetry)
            .where(eq(deviceHealthTelemetry.deviceId, deviceId))
            .orderBy(desc(deviceHealthTelemetry.recordedAt))
            .limit(80),
          db
            .select()
            .from(testSessions)
            .where(eq(testSessions.deviceId, deviceId))
            .orderBy(desc(testSessions.startedAt))
            .limit(120),
          db
            .select()
            .from(measurements)
            .where(eq(measurements.deviceId, deviceId))
            .orderBy(desc(measurements.measuredAt))
            .limit(120),
          db
            .select()
            .from(diagnosticVerificationEvents)
            .where(eq(diagnosticVerificationEvents.deviceId, deviceId))
            .orderBy(desc(diagnosticVerificationEvents.createdAt))
            .limit(80),
        ]);

      const errorEvents = events.filter((e) => e.eventType === 'error');
      const failedSessions = sessionRows.filter(
        (s) => s.sessionStatus === 'failed',
      );
      const completedSessions = sessionRows.filter(
        (s) => s.sessionStatus === 'completed',
      );
      const qcFailures = telemetryRows.filter(
        (t) => t.recordType === 'qc_failure',
      );
      const calibrationFailures = calRows.filter(
        (c) =>
          c.calibrationStatus === 'failed' ||
          c.calibrationStatus === 'expired',
      );

      const latestMeasuredTelemetry =
        telemetryRows.find(
          (t) => t.recordType === 'telemetry' && t.telemetrySource === 'measured',
        ) ?? null;

      res.json({
        device,
        engineeringIndicators: {
          totalEvents: events.length,
          communicationErrorCount: errorEvents.length,
          completedSessionsCount: completedSessions.length,
          failedSessionsCount: failedSessions.length,
          totalMeasurementsCount: measRows.length,
          calibrationTotal: calRows.length,
          calibrationFailureOrExpiryCount: calibrationFailures.length,
          qcFailureCount: qcFailures.length,
          rejectedIntegrityCount: verifRows.filter(
            (v) => v.overallStatus === 'REJECTED',
          ).length,
          repeatedFailureAlert:
            errorEvents.length >= 3 ||
            qcFailures.length >= 2 ||
            calibrationFailures.length >= 2,
          indicatorProvenance:
            'Calculated strictly from persisted device_events, test_sessions, calibration_records, and telemetry logs. No synthetic health scores.',
        },
        capabilityMatrix: {
          connectionHistory: 'measured',
          calibrationTracking: 'measured',
          errorLogTracking: 'measured',
          batteryAndThermalSensors: latestMeasuredTelemetry
            ? 'measured'
            : device.connectionType === 'simulated'
              ? 'simulated'
              : 'unsupported',
          electrodeDriftSensor:
            device.transportType === 'raspberry_pi' ? 'measured' : 'unsupported',
        },
        events,
        calibrations: calRows,
        telemetryAndMaintenance: telemetryRows,
        recentSessions: sessionRows.slice(0, 20),
      });
    } catch (error) {
      console.error('Failed to load Device Intelligence:', error);
      res.status(500).json({ error: 'Unable to load device intelligence.' });
    }
  },
);

intelligenceBridgeRouter.post(
  '/device-intelligence/:deviceId/records',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const deviceId = Number(req.params.deviceId);
      if (!Number.isInteger(deviceId) || deviceId <= 0) {
        res.status(400).json({ error: 'Invalid device ID.' });
        return;
      }

      const [device] = await db
        .select()
        .from(devices)
        .where(eq(devices.id, deviceId))
        .limit(1);
      if (!device || !canAccessScopedRecord(device, dbUser)) {
        res.status(404).json({ error: 'Device not found.' });
        return;
      }

      const body = req.body || {};
      const recordType =
        body.recordType === 'maintenance' ||
        body.recordType === 'qc_failure' ||
        body.recordType === 'firmware'
          ? body.recordType
          : 'telemetry';
      const telemetrySource =
        body.telemetrySource === 'simulated' ||
        device.connectionType === 'simulated'
          ? 'simulated'
          : 'measured';
      const summary = sanitizeText(body.summary, 280);
      if (!summary) {
        res.status(400).json({ error: 'Summary description is required.' });
        return;
      }

      const batteryPct =
        body.batteryPct !== undefined && body.batteryPct !== null && body.batteryPct !== ''
          ? Number(body.batteryPct)
          : null;
      const temperatureC =
        body.temperatureC !== undefined && body.temperatureC !== null && body.temperatureC !== ''
          ? Number(body.temperatureC)
          : null;
      const signalStabilityPct =
        body.signalStabilityPct !== undefined &&
        body.signalStabilityPct !== null &&
        body.signalStabilityPct !== ''
          ? Number(body.signalStabilityPct)
          : null;
      const driftIndicator = sanitizeText(body.driftIndicator, 80);

      if (batteryPct !== null && (!Number.isFinite(batteryPct) || batteryPct < 0 || batteryPct > 100)) {
        res.status(400).json({ error: 'batteryPct must be between 0 and 100.' });
        return;
      }
      if (temperatureC !== null && (!Number.isFinite(temperatureC) || temperatureC < -10 || temperatureC > 90)) {
        res.status(400).json({ error: 'temperatureC must be between -10 and 90 °C.' });
        return;
      }
      if (
        signalStabilityPct !== null &&
        (!Number.isFinite(signalStabilityPct) ||
          signalStabilityPct < 0 ||
          signalStabilityPct > 100)
      ) {
        res.status(400).json({ error: 'signalStabilityPct must be between 0 and 100.' });
        return;
      }

      const [created] = await db
        .insert(deviceHealthTelemetry)
        .values({
          deviceId,
          userUid: dbUser.uid,
          hospitalId: device.hospitalId ?? dbUser.hospitalId ?? null,
          recordType,
          telemetrySource,
          batteryPct,
          temperatureC,
          signalStabilityPct,
          driftIndicator,
          summary,
          details:
            body.details && typeof body.details === 'object' && !Array.isArray(body.details)
              ? (body.details as Record<string, unknown>)
              : null,
        })
        .returning();

      await appendAuditLog({
        userUid: dbUser.uid,
        actorRole: dbUser.role,
        hospitalId: device.hospitalId ?? dbUser.hospitalId,
        action: `DEVICE_${recordType.toUpperCase()}_LOGGED`,
        entityType: 'device',
        entityId: deviceId,
        ipAddress: getClientIp(req),
        details: { telemetrySource, summary },
      });

      res.status(201).json({ record: created });
    } catch (error) {
      console.error('Failed to save device health record:', error);
      res.status(500).json({ error: 'Unable to save device health record.' });
    }
  },
);

// --- 2. Hema Health Intelligence (Server-Side Constrained Gemini Clinical Context Explainer) ---
intelligenceBridgeRouter.post(
  '/intelligence/explain',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const testTypeSlug = sanitizeText(req.body?.testType, 40);
      const patientRecordIdRaw = req.body?.patientRecordId;
      const patientRecordId =
        patientRecordIdRaw !== null &&
        patientRecordIdRaw !== undefined &&
        patientRecordIdRaw !== ''
          ? Number(patientRecordIdRaw)
          : null;

      if (!testTypeSlug) {
        res.status(400).json({ error: 'testType slug is required.' });
        return;
      }

      const [testMeta] = await db
        .select()
        .from(testTypes)
        .where(eq(testTypes.slug, testTypeSlug))
        .limit(1);
      if (!testMeta) {
        res.status(404).json({ error: 'Unknown diagnostic parameter.' });
        return;
      }

      const measScope = buildUserOrHospitalScope(
        measurements.userUid,
        measurements.hospitalId,
        dbUser,
      );

      const conditions = [measScope, eq(measurements.testType, testTypeSlug)];
      if (patientRecordId && Number.isInteger(patientRecordId) && patientRecordId > 0) {
        conditions.push(eq(measurements.patientRecordId, patientRecordId));
      }

      const historyRows = await db
        .select()
        .from(measurements)
        .where(andAll(conditions))
        .orderBy(desc(measurements.measuredAt))
        .limit(12);

      if (historyRows.length === 0) {
        res.status(400).json({
          error:
            'Record at least one measurement for this parameter before requesting a trend explanation.',
        });
        return;
      }

      const seriesForPrompt = historyRows
        .slice()
        .reverse()
        .map((r) => ({
          value: r.measuredValue,
          secondaryValue: r.secondaryValue,
          unit: r.unit,
          clinicalStatus: r.status,
          dataSource: r.dataSource,
          isSimulated: r.isSimulated,
          fastingStatus: r.fastingStatus ?? 'unspecified',
          verificationStatus: r.verificationStatus ?? 'VERIFIED',
          measuredAt: new Date(r.measuredAt).toISOString(),
        }));

      const anySimulated = historyRows.some(
        (r) => r.isSimulated || r.dataSource === 'simulated_device',
      );
      const anyCritical = historyRows.some((r) => r.status === 'critical');

      const ai = getServerGeminiClient();
      const systemInstruction = [
        'You are the Hema Nexus Clinical Trend Explainer.',
        'STRICT SAFETY RULES:',
        '1. Never make a medical diagnosis, prescribe medication, or tell a patient they do or do not have a disease.',
        '2. Never invent, extrapolate, or alter measurement values, reference ranges, timestamps, or medical history.',
        '3. Refer ONLY to the stored readings and clinical reference range provided in the input JSON.',
        '4. Never give false reassurance for elevated, low, or critical readings.',
        '5. If any readings are simulated (isSimulated=true), explicitly remind the user that simulated values are for software/workflow validation only.',
        '6. Use clear, calm, patient-accessible clinical educational language.',
      ].join('\n');

      const promptInput = JSON.stringify({
        biomarker: testMeta.testName,
        unit: testMeta.unit,
        secondaryUnit: testMeta.secondaryUnit,
        referenceRange: testMeta.referenceRangeConfig,
        containsSimulatedReadings: anySimulated,
        containsCriticalReadings: anyCritical,
        chronologicalReadings: seriesForPrompt,
      });

      const responseSchema = {
        type: 'object',
        properties: {
          plainLanguageSummary: { type: 'string' },
          trendObservation: { type: 'string' },
          contextConsiderations: {
            type: 'array',
            items: { type: 'string' },
          },
          questionsForClinician: {
            type: 'array',
            items: { type: 'string' },
          },
          urgentEscalationNotice: { type: 'string' },
        },
        required: [
          'plainLanguageSummary',
          'trendObservation',
          'contextConsiderations',
          'questionsForClinician',
          'urgentEscalationNotice',
        ],
      };

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: `Analyze ONLY these stored readings and reference range for educational trend review:\n${promptInput}`,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: responseSchema,
        },
      });

      const outputText = interaction.output_text;

      if (!outputText) {
        throw new Error('Empty response received from clinical explanation model.');
      }

      const parsed = JSON.parse(outputText);

      await appendAuditLog({
        userUid: dbUser.uid,
        actorRole: dbUser.role,
        hospitalId: dbUser.hospitalId,
        action: 'HEALTH_INTELLIGENCE_EXPLAINED',
        entityType: 'test_type',
        entityId: testTypeSlug,
        ipAddress: getClientIp(req),
        details: { readingsCount: historyRows.length, anySimulated },
      });

      res.json({
        explanation: parsed,
        readingsAnalyzed: historyRows.length,
        containsSimulatedData: anySimulated,
        disclaimer:
          'Educational Trend Summary Only — Not a medical diagnosis or treatment plan. Discuss abnormal, flagged, or critical readings promptly with a qualified clinician.',
      });
    } catch (error: any) {
      console.error('Gemini health intelligence explain error:', error);
      res.status(error?.status || 502).json({
        error:
          error?.message ||
          'Unable to generate AI trend explanation right now. Stored trend charts remain fully available.',
      });
    }
  },
);

// --- 3. Hema Research Mode (Role-Restricted, Hospital-Isolated, De-Identified Analytics) ---
async function computeDeidentifiedResearchSummary(req: AuthRequest) {
  const dbUser = req.dbUser!;
  const testFilter = sanitizeText(req.query.testType, 40);
  const hospitalFilter = Number(req.query.hospitalId);
  const deviceFilter = Number(req.query.deviceId);
  const includeSimulated = req.query.includeSimulated !== 'false';
  const fromParam = sanitizeText(req.query.from, 40);
  const toParam = sanitizeText(req.query.to, 40);

  const effectiveHospitalId =
    dbUser.role === 'admin' &&
    Number.isInteger(hospitalFilter) &&
    hospitalFilter > 0
      ? hospitalFilter
      : dbUser.role !== 'admin'
        ? dbUser.hospitalId
        : null;

  const sessionScope =
    dbUser.role === 'admin' && !effectiveHospitalId
      ? undefined
      : effectiveHospitalId
        ? eq(testSessions.hospitalId, effectiveHospitalId)
        : eq(testSessions.userUid, dbUser.uid);

  const measScope =
    dbUser.role === 'admin' && !effectiveHospitalId
      ? undefined
      : effectiveHospitalId
        ? eq(measurements.hospitalId, effectiveHospitalId)
        : eq(measurements.userUid, dbUser.uid);

  const verifScope =
    dbUser.role === 'admin' && !effectiveHospitalId
      ? undefined
      : effectiveHospitalId
        ? eq(diagnosticVerificationEvents.hospitalId, effectiveHospitalId)
        : eq(diagnosticVerificationEvents.userUid, dbUser.uid);

  const devScope =
    dbUser.role === 'admin' && !effectiveHospitalId
      ? undefined
      : effectiveHospitalId
        ? eq(devices.hospitalId, effectiveHospitalId)
        : eq(devices.ownerUid, dbUser.uid);

  const fromDate = fromParam ? new Date(fromParam) : null;
  const toDate = toParam ? new Date(toParam) : null;
  const validFrom = fromDate && !Number.isNaN(fromDate.getTime()) ? fromDate : null;
  const validTo = toDate && !Number.isNaN(toDate.getTime()) ? toDate : null;

  const [sessionRows, measRows, verifRows, devRows, batchRows, profileRows] =
    await Promise.all([
      db
        .select()
        .from(testSessions)
        .where(
          andAll([
            sessionScope,
            Number.isInteger(deviceFilter) && deviceFilter > 0
              ? eq(testSessions.deviceId, deviceFilter)
              : undefined,
            validFrom ? gte(testSessions.startedAt, validFrom) : undefined,
            validTo ? lte(testSessions.startedAt, validTo) : undefined,
          ]),
        )
        .limit(1000),
      db
        .select()
        .from(measurements)
        .where(
          andAll([
            measScope,
            testFilter && testFilter !== 'all'
              ? eq(measurements.testType, testFilter)
              : undefined,
            Number.isInteger(deviceFilter) && deviceFilter > 0
              ? eq(measurements.deviceId, deviceFilter)
              : undefined,
            !includeSimulated ? eq(measurements.isSimulated, false) : undefined,
            validFrom ? gte(measurements.measuredAt, validFrom) : undefined,
            validTo ? lte(measurements.measuredAt, validTo) : undefined,
          ]),
        )
        .limit(1500),
      db
        .select()
        .from(diagnosticVerificationEvents)
        .where(
          andAll([
            verifScope,
            testFilter && testFilter !== 'all'
              ? eq(diagnosticVerificationEvents.testSlug, testFilter)
              : undefined,
            Number.isInteger(deviceFilter) && deviceFilter > 0
              ? eq(diagnosticVerificationEvents.deviceId, deviceFilter)
              : undefined,
            !includeSimulated
              ? eq(diagnosticVerificationEvents.isSimulated, false)
              : undefined,
            validFrom
              ? gte(diagnosticVerificationEvents.createdAt, validFrom)
              : undefined,
            validTo
              ? lte(diagnosticVerificationEvents.createdAt, validTo)
              : undefined,
          ]),
        )
        .limit(1000),
      db.select().from(devices).where(devScope).limit(200),
      db.select().from(stripBatches).limit(200),
      db.select().from(stripProfiles),
    ]);

  const devIds = devRows.map((d) => d.id);
  const [devErrorEvents, calRows] =
    devIds.length > 0
      ? await Promise.all([
          db
            .select()
            .from(deviceEvents)
            .where(
              and(
                inArray(deviceEvents.deviceId, devIds),
                eq(deviceEvents.eventType, 'error'),
              ),
            )
            .limit(400),
          db
            .select()
            .from(calibrationRecords)
            .where(inArray(calibrationRecords.deviceId, devIds))
            .limit(400),
        ])
      : [[], []];

  const filteredSessions = includeSimulated
    ? sessionRows
    : sessionRows.filter((s) => s.testMode !== 'simulated');

  const completedSessions = filteredSessions.filter(
    (s) => s.sessionStatus === 'completed',
  ).length;
  const failedSessions = filteredSessions.filter(
    (s) => s.sessionStatus === 'failed',
  ).length;

  const rejectionReasonsMap = new Map<string, number>();
  let repeatAttemptsCount = 0;
  for (const ev of verifRows) {
    if (ev.retestOfEventId) repeatAttemptsCount += 1;
    for (const reason of ev.failureReasons || []) {
      rejectionReasonsMap.set(reason, (rejectionReasonsMap.get(reason) || 0) + 1);
    }
  }

  const deviceErrorFreq = new Map<string, number>();
  for (const e of devErrorEvents) {
    const code = e.errorCode || 'UNSPECIFIED_ERROR';
    deviceErrorFreq.set(code, (deviceErrorFreq.get(code) || 0) + 1);
  }

  const profileMap = new Map(profileRows.map((p) => [p.id, p]));
  const batchPatterns = batchRows
    .map((b) => {
      const batchMeas = measRows.filter((m) => m.stripBatchId === b.id);
      const batchRej = verifRows.filter(
        (v) => v.stripBatchId === b.id && v.overallStatus === 'REJECTED',
      ).length;
      const prof = profileMap.get(b.stripProfileId);
      return {
        lotNumber: b.lotNumber,
        stripCode: prof?.stripCode || 'UNKNOWN',
        testSlug: prof?.testSlug || 'unknown',
        qcStatus: b.qcStatus,
        damageReported: b.damageReported,
        usageCount: b.usageCount,
        measurementsLinked: batchMeas.length,
        rejectedCount: batchRej,
      };
    })
    .filter((b) => b.usageCount > 0 || b.measurementsLinked > 0 || b.rejectedCount > 0 || b.qcStatus !== 'passed');

  // Aggregated operator workflow count (no PII emails exposed)
  const operatorMetrics = new Map<
    string,
    { operatorLabel: string; sessionsRun: number; failedSessions: number }
  >();
  for (const s of filteredSessions) {
    const key = `OP-${s.userUid.slice(0, 6).toUpperCase()}`;
    const current = operatorMetrics.get(key) || {
      operatorLabel: key,
      sessionsRun: 0,
      failedSessions: 0,
    };
    current.sessionsRun += 1;
    if (s.sessionStatus === 'failed') current.failedSessions += 1;
    operatorMetrics.set(key, current);
  }

  // De-identified test breakdown
  const byTestMap = new Map<
    string,
    { testType: string; total: number; simulated: number; real: number; abnormal: number }
  >();
  for (const m of measRows) {
    const cur = byTestMap.get(m.testType) || {
      testType: m.testName,
      total: 0,
      simulated: 0,
      real: 0,
      abnormal: 0,
    };
    cur.total += 1;
    if (m.isSimulated || m.dataSource === 'simulated_device') cur.simulated += 1;
    else cur.real += 1;
    if (m.status !== 'normal') cur.abnormal += 1;
    byTestMap.set(m.testType, cur);
  }

  const calFailures = calRows.filter(
    (c) => c.calibrationStatus === 'failed' || c.calibrationStatus === 'expired',
  ).length;

  return {
    scope: {
      hospitalId: effectiveHospitalId,
      role: dbUser.role,
      includeSimulated,
      deidentifiedNotice:
        'Aggregated operational & quality metrics only. Patient names, emails, phones, and personal identifiers are strictly excluded. Never used to alter calibration or diagnostic thresholds.',
    },
    kpis: {
      totalSessions: filteredSessions.length,
      completedSessions,
      failedSessions,
      completionRatePct:
        filteredSessions.length > 0
          ? Math.round((completedSessions / filteredSessions.length) * 1000) / 10
          : 0,
      failedTestRatePct:
        filteredSessions.length > 0
          ? Math.round((failedSessions / filteredSessions.length) * 1000) / 10
          : 0,
      totalMeasurements: measRows.length,
      simulatedMeasurementsCount: measRows.filter(
        (m) => m.isSimulated || m.dataSource === 'simulated_device',
      ).length,
      realMeasurementsCount: measRows.filter(
        (m) => !m.isSimulated && m.dataSource !== 'simulated_device',
      ).length,
      repeatTestsCount: repeatAttemptsCount,
      repeatTestFrequencyPct:
        verifRows.length > 0
          ? Math.round((repeatAttemptsCount / verifRows.length) * 1000) / 10
          : 0,
      calibrationFailuresCount: calFailures,
      totalCalibrationsCount: calRows.length,
      deviceErrorCount: devErrorEvents.length,
    },
    rejectionReasons: Array.from(rejectionReasonsMap.entries()).map(
      ([reason, count]) => ({ reason, count }),
    ),
    deviceErrorsByCode: Array.from(deviceErrorFreq.entries()).map(
      ([errorCode, count]) => ({ errorCode, count }),
    ),
    parameterBreakdown: Array.from(byTestMap.values()),
    stripBatchPatterns: batchPatterns,
    operatorWorkflowMetrics: Array.from(operatorMetrics.values()),
  };
}

intelligenceBridgeRouter.get(
  '/research/analytics',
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
  ),
  async (req: AuthRequest, res: Response) => {
    try {
      const summary = await computeDeidentifiedResearchSummary(req);
      res.json(summary);
    } catch (error) {
      console.error('Research analytics error:', error);
      res.status(500).json({ error: 'Unable to compute research analytics.' });
    }
  },
);

intelligenceBridgeRouter.get(
  '/research/export.csv',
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
  ),
  async (req: AuthRequest, res: Response) => {
    try {
      const summary = await computeDeidentifiedResearchSummary(req);
      const escapeCsv = (val: unknown) => {
        const str = String(val ?? '');
        const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
        return `"${neutralized.replace(/"/g, '""')}"`;
      };

      const lines: string[] = [
        'Section,Metric,Count_Or_Value,Notes',
        `Summary,Total Sessions,${summary.kpis.totalSessions},De-identified facility aggregate`,
        `Summary,Completion Rate (%),${summary.kpis.completionRatePct},Completed / Total sessions`,
        `Summary,Failed Test Rate (%),${summary.kpis.failedTestRatePct},Failed / Total sessions`,
        `Summary,Repeat Test Frequency (%),${summary.kpis.repeatTestFrequencyPct},Retests / Integrity Events`,
        `Summary,Total Measurements,${summary.kpis.totalMeasurements},Simulated=${summary.kpis.simulatedMeasurementsCount} Real=${summary.kpis.realMeasurementsCount}`,
        `Summary,Calibration Failures,${summary.kpis.calibrationFailuresCount},Total calibrations=${summary.kpis.totalCalibrationsCount}`,
      ];

      for (const p of summary.parameterBreakdown) {
        lines.push(
          [
            escapeCsv('Parameter'),
            escapeCsv(p.testType),
            escapeCsv(p.total),
            escapeCsv(`Simulated=${p.simulated}; Real=${p.real}; Abnormal=${p.abnormal}`),
          ].join(','),
        );
      }

      for (const r of summary.rejectionReasons) {
        lines.push(
          [
            escapeCsv('Rejection Reason'),
            escapeCsv(r.reason),
            escapeCsv(r.count),
            escapeCsv('Integrity Engine Block'),
          ].join(','),
        );
      }

      await appendAuditLog({
        userUid: req.dbUser!.uid,
        actorRole: req.dbUser!.role,
        hospitalId: req.dbUser!.hospitalId,
        action: 'RESEARCH_CSV_EXPORTED',
        entityType: 'research',
        ipAddress: getClientIp(req),
      });

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="hema-nexus-research-${new Date().toISOString().slice(0, 10)}.csv"`,
      );
      res.send(lines.join('\n'));
    } catch (error) {
      console.error('Research CSV export error:', error);
      res.status(500).json({ error: 'Unable to export research CSV.' });
    }
  },
);

// --- 4. Advanced Clinical Bridge ---
intelligenceBridgeRouter.get(
  '/clinical-bridge/patient/:patientId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const patientId = Number(req.params.patientId);
      if (!Number.isInteger(patientId) || patientId <= 0) {
        res.status(400).json({ error: 'Invalid patient ID.' });
        return;
      }

      const [patient] = await db
        .select()
        .from(patients)
        .where(eq(patients.id, patientId))
        .limit(1);
      const patientAccess = patient
        ? await canAccessPatientRecord(patient, dbUser)
        : { allowed: false, readOnly: true };
      if (!patient || !patientAccess.allowed) {
        res.status(404).json({ error: 'Patient record not found.' });
        return;
      }

      const [patientMeas, patientReports, patientPassports, patientSessions, annotations, hospitalRow] =
        await Promise.all([
          db
            .select()
            .from(measurements)
            .where(eq(measurements.patientRecordId, patientId))
            .orderBy(desc(measurements.measuredAt))
            .limit(200),
          db
            .select()
            .from(reports)
            .where(eq(reports.patientRecordId, patientId))
            .orderBy(desc(reports.generatedAt))
            .limit(80),
          db
            .select()
            .from(resultPassports)
            .where(eq(resultPassports.patientRecordId, patientId))
            .orderBy(desc(resultPassports.releasedAt))
            .limit(150),
          db
            .select()
            .from(testSessions)
            .where(eq(testSessions.patientRecordId, patientId))
            .orderBy(desc(testSessions.startedAt))
            .limit(80),
          db
            .select()
            .from(clinicalAnnotations)
            .where(eq(clinicalAnnotations.patientRecordId, patientId))
            .orderBy(desc(clinicalAnnotations.createdAt))
            .limit(80),
          patient.hospitalId
            ? db
                .select()
                .from(hospitals)
                .where(eq(hospitals.id, patient.hospitalId))
                .limit(1)
            : Promise.resolve([]),
        ]);

      const sessionIds = patientSessions.map((s) => s.id);
      const verifEvents =
        sessionIds.length > 0
          ? await db
              .select()
              .from(diagnosticVerificationEvents)
              .where(inArray(diagnosticVerificationEvents.sessionId, sessionIds))
              .orderBy(desc(diagnosticVerificationEvents.createdAt))
              .limit(80)
          : [];

      res.json({
        patient,
        hospital: hospitalRow[0] ?? null,
        measurements: patientMeas,
        reports: patientReports,
        passports: patientPassports,
        sessions: patientSessions,
        verificationEvents: verifEvents,
        annotations,
        interoperability: {
          abdmSchemaReady: true,
          abdmCertifiedIntegration: false,
          abhaAddress: patient.abhaReadyRef ?? null,
          notice:
            'Interoperability-ready schema (ABDM/ABHA identifier placeholder supported). Live ABDM Sandbox/Production API exchange is not yet connected or certified.',
        },
      });
    } catch (error) {
      console.error('Clinical Bridge patient load failed:', error);
      res.status(500).json({ error: 'Unable to load Clinical Bridge timeline.' });
    }
  },
);

intelligenceBridgeRouter.post(
  '/clinical-bridge/patient/:patientId/annotations',
  requireAuth,
  requireRoles(
    'admin',
    'hospital_admin',
    'doctor',
    'clinician',
    'hospital_operator',
    'medical_centre_admin',
  ),
  async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const patientId = Number(req.params.patientId);
      if (!Number.isInteger(patientId) || patientId <= 0) {
        res.status(400).json({ error: 'Invalid patient ID.' });
        return;
      }

      const [patient] = await db
        .select()
        .from(patients)
        .where(eq(patients.id, patientId))
        .limit(1);
      if (!patient || !canAccessScopedRecord(patient, dbUser)) {
        res.status(404).json({ error: 'Patient record not found.' });
        return;
      }

      const body = req.body || {};

      // Optional ABHA-ready reference update
      if (typeof body.abhaReadyRef === 'string') {
        const abhaVal = sanitizeText(body.abhaReadyRef, 80);
        await db
          .update(patients)
          .set({ abhaReadyRef: abhaVal, updatedAt: new Date() })
          .where(eq(patients.id, patientId));
      }

      const content = sanitizeText(body.content, 800);
      if (!content) {
        res.status(400).json({ error: 'Clinical note content is required.' });
        return;
      }

      const noteType =
        body.noteType === 'followup' ||
        body.noteType === 'quality_review' ||
        body.noteType === 'abdm_metadata'
          ? body.noteType
          : 'clinician_note';
      const followupDate =
        typeof body.followupDate === 'string' && body.followupDate.trim()
          ? new Date(body.followupDate)
          : null;
      if (followupDate && Number.isNaN(followupDate.getTime())) {
        res.status(400).json({ error: 'Invalid followupDate.' });
        return;
      }

      const [created] = await db
        .insert(clinicalAnnotations)
        .values({
          patientRecordId: patientId,
          measurementId:
            body.measurementId && Number.isInteger(Number(body.measurementId))
              ? Number(body.measurementId)
              : null,
          reportId:
            body.reportId && Number.isInteger(Number(body.reportId))
              ? Number(body.reportId)
              : null,
          authorUid: dbUser.uid,
          authorName: dbUser.fullName || dbUser.email,
          hospitalId: patient.hospitalId ?? dbUser.hospitalId ?? null,
          noteType,
          content,
          followupDate,
          reviewStatus: 'open',
        })
        .returning();

      await appendAuditLog({
        userUid: dbUser.uid,
        actorRole: dbUser.role,
        hospitalId: patient.hospitalId ?? dbUser.hospitalId,
        action: 'CLINICAL_ANNOTATION_ADDED',
        entityType: 'patient',
        entityId: patientId,
        ipAddress: getClientIp(req),
        details: { noteType, annotationId: created.id },
      });

      res.status(201).json({ annotation: created });
    } catch (error) {
      console.error('Clinical annotation failed:', error);
      res.status(500).json({ error: 'Unable to save clinical note.' });
    }
  },
);
