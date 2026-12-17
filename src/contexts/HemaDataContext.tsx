import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { ApiError, apiRequest } from '../services/api/client.ts';
import {
  enqueueMeasurement,
  flushQueuedMeasurements,
  getQueuedMeasurements,
} from '../services/sync/offlineQueue.ts';
import type {
  AuditLogRecord,
  CalibrationRecord,
  DataSourceType,
  DeviceEventRecord,
  DeviceRecord,
  DiagnosticVerificationEventRecord,
  FacilityConsumableRecord,
  FacilityDirectoryItem,
  FacilityOverviewMetrics,
  FacilityQueueItem,
  FacilityType,
  FastingStatus,
  HospitalRecord,
  IntegrityStatus,
  MeasurementRecord,
  NotificationRecord,
  PatientQrScanResult,
  PatientQrTokenRecord,
  PatientRecord,
  PatientShareLinkRecord,
  QueuedMeasurementPayload,
  ReportRecord,
  ResultPassportRecord,
  StripBatchRecord,
  StripProfileRecord,
  TestSessionRecord,
  TestTypeRecord,
  UserProfile,
  UserRole,
} from '../types/hema.ts';
import {
  isAnyStaffRole,
  resolveDashboardWorkspace,
  type DashboardWorkspace,
} from '../utils/rbac.ts';
import { useAuth } from './AuthContext.tsx';

interface HemaDataContextValue {
  testCatalog: TestTypeRecord[];
  hospitals: HospitalRecord[];
  devices: DeviceRecord[];
  patients: PatientRecord[];
  testSessions: TestSessionRecord[];
  calibrations: CalibrationRecord[];
  measurements: MeasurementRecord[];
  reports: ReportRecord[];
  notifications: NotificationRecord[];
  auditLogs: AuditLogRecord[];
  stripProfiles: StripProfileRecord[];
  stripBatches: StripBatchRecord[];
  verificationEvents: DiagnosticVerificationEventRecord[];
  passports: ResultPassportRecord[];
  queuedMeasurements: QueuedMeasurementPayload[];
  qrToken: PatientQrTokenRecord | null;
  patientShares: PatientShareLinkRecord[];
  facilitiesDirectory: FacilityDirectoryItem[];
  facilityOverview: FacilityOverviewMetrics | null;
  facilityStaff: UserProfile[];
  facilityQueue: FacilityQueueItem[];
  facilityConsumables: FacilityConsumableRecord[];
  activeFacility: HospitalRecord | null;
  workspaceMode: DashboardWorkspace;
  previewWorkspace: DashboardWorkspace | null;
  setPreviewWorkspace: (workspace: DashboardWorkspace | null) => void;
  isTestAuthorizedForFacility: (testSlug: string) => boolean;
  loading: boolean;
  error: string | null;
  backendHealthy: boolean | null;
  refreshAll: () => Promise<void>;
  refreshFacilityData: () => Promise<void>;
  registerHospital: (payload: {
    name: string;
    facilityType?: FacilityType;
    address?: string | null;
    contactEmail?: string | null;
    contactPhone?: string | null;
    registrationNumber?: string | null;
    authorizedTestSlugs?: string[] | null;
    staffQualificationVerified?: boolean;
    facilityNotes?: string | null;
  }) => Promise<HospitalRecord>;
  registerDevice: (payload: {
    deviceName: string;
    deviceIdentifier: string;
    deviceModel?: string | null;
    firmwareVersion?: string | null;
    hardwareRevision?: string | null;
    connectionType?: 'ble' | 'simulated' | 'raspberry_pi';
    transportType?: 'ble' | 'simulated' | 'raspberry_pi';
    gatewayEndpoint?: string | null;
  }) => Promise<DeviceRecord>;
  updateDeviceStatus: (
    id: number,
    patch: {
      status?: 'connected' | 'disconnected' | 'paired';
      deviceName?: string;
      firmwareVersion?: string;
    },
  ) => Promise<DeviceRecord>;
  removeDevice: (id: number) => Promise<void>;
  fetchDeviceEvents: (deviceId: number) => Promise<DeviceEventRecord[]>;
  logDeviceEvent: (
    deviceId: number,
    payload: {
      eventType: DeviceEventRecord['eventType'];
      connectionMode: 'ble' | 'simulated' | 'raspberry_pi';
      errorCode?: string | null;
      message: string;
    },
  ) => Promise<void>;
  recordCalibration: (payload: {
    deviceId: number;
    sensorChannel: string;
    calibrationStatus: 'passed' | 'pending' | 'failed' | 'expired';
    calibrationParameters?: Record<string, unknown>;
    nextDueDate?: string | null;
    notes?: string | null;
  }) => Promise<CalibrationRecord>;
  registerPatient: (payload: {
    fullName: string;
    uhid?: string | null;
    dateOfBirth?: string | null;
    sex?: string | null;
    phone?: string | null;
    email?: string | null;
    address?: string | null;
    notes?: string | null;
  }) => Promise<PatientRecord>;
  updatePatient: (
    id: number,
    patch: {
      fullName?: string;
      dateOfBirth?: string | null;
      sex?: string | null;
      phone?: string | null;
      email?: string | null;
      address?: string | null;
      notes?: string | null;
    },
  ) => Promise<PatientRecord>;
  removePatient: (id: number) => Promise<void>;
  createTestSession: (payload: {
    patientRecordId?: number | null;
    deviceId?: number | null;
    testMode: 'simulated' | 'real' | 'manual' | 'raspberry_pi';
    selectedParameters: string[];
  }) => Promise<TestSessionRecord>;
  updateTestSession: (
    id: number,
    patch: {
      sessionStatus?: TestSessionRecord['sessionStatus'];
      completionStatus?: TestSessionRecord['completionStatus'];
      queueStatus?: TestSessionRecord['queueStatus'];
      visitType?: TestSessionRecord['visitType'];
      markReviewed?: boolean;
      errorDetails?: string | null;
    },
  ) => Promise<TestSessionRecord>;
  recordMeasurement: (payload: {
    testType: string;
    measuredValue: number;
    secondaryValue?: number | null;
    measuredAt?: string;
    dataSource: DataSourceType;
    deviceId?: number | null;
    patientRecordId?: number | null;
    sessionId?: number | null;
    stripBatchId?: number | null;
    fastingStatus?: FastingStatus | string | null;
    integrityEventId?: number | null;
    verificationStatus?: IntegrityStatus | string;
    notes?: string | null;
    rawPacketHex?: string | null;
    explicitIdempotencyKey?: string | null;
    simulateApiFailure?: boolean;
    simulateNetworkInterruption?: boolean;
  }) => Promise<{
    saved: MeasurementRecord | null;
    passport?: ResultPassportRecord | null;
    queued: boolean;
    deduplicated: boolean;
  }>;
  removeMeasurement: (id: number) => Promise<void>;
  syncQueue: () => Promise<{ syncedCount: number; remainingCount: number }>;
  generateReport: (payload: {
    title: string;
    measurementIds: number[];
    patientRecordId?: number | null;
    sessionId?: number | null;
    summaryNotes?: string | null;
  }) => Promise<{ report: ReportRecord; measurements: MeasurementRecord[] }>;
  removeReport: (id: number) => Promise<void>;
  markNotificationRead: (id: number) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  logAuditEvent: (payload: {
    action: string;
    entityType: string;
    entityId?: string | number | null;
    details?: Record<string, unknown>;
  }) => Promise<void>;
  createStripBatch: (payload: {
    stripProfileId: number;
    lotNumber: string;
    expiryDate: string;
    qcStatus?: 'passed' | 'pending' | 'failed';
    storageCondition?: string | null;
    maxUses?: number;
    slope?: number;
    offset?: number;
    lotFactor?: number;
    notes?: string;
    damageReported?: boolean;
  }) => Promise<StripBatchRecord>;
  updateStripBatch: (
    id: number,
    patch: { qcStatus?: 'passed' | 'pending' | 'failed'; damageReported?: boolean },
  ) => Promise<StripBatchRecord>;
  verifyStripBarcode: (payload: {
    barcodePayload: string;
    testSlug?: string;
    readerModel?: string;
  }) => Promise<{
    valid: boolean;
    reason?: string;
    profile: StripProfileRecord | null;
    batch: StripBatchRecord | null;
    parsedLot?: string | null;
    parsedExpiry?: string | null;
    errors?: string[];
    warnings?: string[];
    scannerMethodNote?: string;
  }>;
  recordIntegrityEvent: (payload: {
    testSlug: string;
    dataSource: string;
    isSimulated?: boolean;
    overallStatus: IntegrityStatus;
    stageSummary: Record<string, unknown>;
    failureReasons?: string[];
    sessionId?: number | null;
    measurementId?: number | null;
    deviceId?: number | null;
    stripBatchId?: number | null;
    retestOfEventId?: number | null;
    releasedToHistory?: boolean;
  }) => Promise<DiagnosticVerificationEventRecord>;
  fetchPassport: (codeOrMeasurementId: string | number) => Promise<{
    passport: ResultPassportRecord;
    integrityVerified: boolean;
    recomputedDigest: string;
  }>;
  backfillPassport: (measurementId: number) => Promise<ResultPassportRecord>;
  rotateMyQrToken: () => Promise<PatientQrTokenRecord>;
  revokeMyQrToken: () => Promise<void>;
  mintFacilityPatientQr: (patientRecordId: number) => Promise<PatientQrTokenRecord>;
  scanPatientQr: (qrPayload: string) => Promise<PatientQrScanResult>;
  createPatientShare: (payload: {
    facilityId?: number | null;
    recipientEmail?: string | null;
    accessScope?: 'full_diagnostic' | 'reports_only';
    expiresInDays?: number | null;
    notes?: string | null;
  }) => Promise<PatientShareLinkRecord>;
  revokePatientShare: (id: number) => Promise<void>;
  addFacilityStaffMember: (payload: {
    email: string;
    fullName: string;
    password: string;
    role: UserRole;
    phone?: string | null;
    hospitalId?: number | null;
  }) => Promise<UserProfile>;
  updateFacilityStaffMember: (
    uid: string,
    patch: { role?: UserRole; accountStatus?: 'active' | 'suspended' | 'pending' },
  ) => Promise<UserProfile>;
  registerWalkInPatient: (payload: {
    patientRecordId?: number | null;
    fullName?: string;
    phone?: string | null;
    sex?: string | null;
    dateOfBirth?: string | null;
    notes?: string | null;
    selectedParameters: string[];
    testMode?: 'simulated' | 'real' | 'manual';
  }) => Promise<{ patient: PatientRecord; session: TestSessionRecord }>;
  createFacilityConsumable: (payload: {
    itemName: string;
    category?: FacilityConsumableRecord['category'];
    stripProfileId?: number | null;
    lotNumber?: string | null;
    quantityOnHand: number;
    reorderLevel?: number;
    unit?: string;
    expiryDate?: string | null;
    notes?: string | null;
  }) => Promise<FacilityConsumableRecord>;
  updateFacilityConsumable: (
    id: number,
    patch: Partial<{
      itemName: string;
      quantityOnHand: number;
      reorderLevel: number;
      lotNumber: string | null;
      expiryDate: string | null;
      notes: string | null;
    }>,
  ) => Promise<FacilityConsumableRecord>;
  removeFacilityConsumable: (id: number) => Promise<void>;
}

const HemaDataContext = createContext<HemaDataContextValue | null>(null);

export function HemaDataProvider({ children }: { children: React.ReactNode }) {
  const { profile, isAuthenticated } = useAuth();
  const activeUid = profile?.uid ?? null;

  const [testCatalog, setTestCatalog] = useState<TestTypeRecord[]>([]);
  const [hospitals, setHospitals] = useState<HospitalRecord[]>([]);
  const [devices, setDevices] = useState<DeviceRecord[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [testSessions, setTestSessions] = useState<TestSessionRecord[]>([]);
  const [calibrations, setCalibrations] = useState<CalibrationRecord[]>([]);
  const [measurements, setMeasurements] = useState<MeasurementRecord[]>([]);
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [stripProfiles, setStripProfiles] = useState<StripProfileRecord[]>([]);
  const [stripBatches, setStripBatches] = useState<StripBatchRecord[]>([]);
  const [verificationEvents, setVerificationEvents] = useState<
    DiagnosticVerificationEventRecord[]
  >([]);
  const [passports, setPassports] = useState<ResultPassportRecord[]>([]);
  const [queuedMeasurements, setQueuedMeasurements] = useState<
    QueuedMeasurementPayload[]
  >([]);
  const [qrToken, setQrToken] = useState<PatientQrTokenRecord | null>(null);
  const [patientShares, setPatientShares] = useState<PatientShareLinkRecord[]>(
    [],
  );
  const [facilitiesDirectory, setFacilitiesDirectory] = useState<
    FacilityDirectoryItem[]
  >([]);
  const [facilityOverview, setFacilityOverview] =
    useState<FacilityOverviewMetrics | null>(null);
  const [facilityStaff, setFacilityStaff] = useState<UserProfile[]>([]);
  const [facilityQueue, setFacilityQueue] = useState<FacilityQueueItem[]>([]);
  const [facilityConsumables, setFacilityConsumables] = useState<
    FacilityConsumableRecord[]
  >([]);
  const [previewWorkspace, setPreviewWorkspaceState] =
    useState<DashboardWorkspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [backendHealthy, setBackendHealthy] = useState<boolean | null>(null);

  const activeFacility =
    facilityOverview?.facility ??
    hospitals.find((h) => h.id === profile?.hospitalId) ??
    hospitals[0] ??
    null;

  const baseWorkspace = resolveDashboardWorkspace(
    profile?.role,
    activeFacility?.facilityType ?? null,
  );
  const workspaceMode: DashboardWorkspace =
    profile?.role === 'admin' && previewWorkspace
      ? previewWorkspace
      : baseWorkspace;

  const setPreviewWorkspace = useCallback(
    (workspace: DashboardWorkspace | null) => {
      if (profile?.role === 'admin') {
        setPreviewWorkspaceState(workspace);
      } else {
        setPreviewWorkspaceState(null);
      }
    },
    [profile?.role],
  );

  const isTestAuthorizedForFacility = useCallback(
    (testSlug: string) => {
      if (!isAnyStaffRole(profile?.role)) return true;
      if (!activeFacility) return true;
      if (!activeFacility.staffQualificationVerified) return false;
      if (
        Array.isArray(activeFacility.authorizedTestSlugs) &&
        activeFacility.authorizedTestSlugs.length > 0
      ) {
        return activeFacility.authorizedTestSlugs.includes(testSlug);
      }
      return true;
    },
    [profile?.role, activeFacility],
  );

  const loadCatalogAndHealth = useCallback(async () => {
    try {
      const [healthRes, catalogRes] = await Promise.all([
        apiRequest<{ status: string }>('/api/health', { requiresAuth: false }),
        apiRequest<{ testTypes: TestTypeRecord[] }>('/api/test-types', {
          requiresAuth: false,
        }),
      ]);
      setBackendHealthy(healthRes.status === 'ok');
      setTestCatalog(catalogRes.testTypes);
    } catch (err) {
      setBackendHealthy(false);
      console.error('Failed to load test catalog:', err);
    }
  }, []);

  const refreshFacilityData = useCallback(async () => {
    if (!isAuthenticated || !activeUid || !isAnyStaffRole(profile?.role)) {
      return;
    }
    try {
      const [ovRes, staffRes, queueRes, consRes] = await Promise.all([
        apiRequest<{ overview: FacilityOverviewMetrics }>(
          '/api/facility/overview',
        ).catch(() => null),
        apiRequest<{ staff: UserProfile[] }>('/api/facility/staff').catch(
          () => null,
        ),
        apiRequest<{ queue: FacilityQueueItem[] }>('/api/facility/queue').catch(
          () => null,
        ),
        apiRequest<{ consumables: FacilityConsumableRecord[] }>(
          '/api/facility/consumables',
        ).catch(() => null),
      ]);
      if (ovRes) setFacilityOverview(ovRes.overview);
      if (staffRes) setFacilityStaff(staffRes.staff);
      if (queueRes) setFacilityQueue(queueRes.queue);
      if (consRes) setFacilityConsumables(consRes.consumables);
    } catch {
      // Non-blocking incremental facility refresh
    }
  }, [isAuthenticated, activeUid, profile?.role]);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await loadCatalogAndHealth();
      if (!isAuthenticated || !activeUid) {
        setHospitals([]);
        setDevices([]);
        setPatients([]);
        setTestSessions([]);
        setCalibrations([]);
        setMeasurements([]);
        setReports([]);
        setNotifications([]);
        setAuditLogs([]);
        setStripProfiles([]);
        setStripBatches([]);
        setVerificationEvents([]);
        setPassports([]);
        setQueuedMeasurements([]);
        setQrToken(null);
        setPatientShares([]);
        setFacilitiesDirectory([]);
        setFacilityOverview(null);
        setFacilityStaff([]);
        setFacilityQueue([]);
        setFacilityConsumables([]);
        setPreviewWorkspaceState(null);
        return;
      }

      const staffAccount = isAnyStaffRole(profile?.role);

      const [
        hospRes,
        devRes,
        patRes,
        sessRes,
        calRes,
        measRes,
        repRes,
        notifRes,
        auditRes,
        stripProfRes,
        stripBatchRes,
        verifRes,
        passportRes,
        qrRes,
        sharesRes,
        dirRes,
        facOvRes,
        facStaffRes,
        facQueueRes,
        facConsRes,
      ] = await Promise.all([
        apiRequest<{ hospitals: HospitalRecord[] }>('/api/hospitals'),
        apiRequest<{ devices: DeviceRecord[] }>('/api/devices'),
        apiRequest<{ patients: PatientRecord[] }>('/api/patients'),
        apiRequest<{ testSessions: TestSessionRecord[] }>('/api/test-sessions'),
        apiRequest<{ calibrations: CalibrationRecord[] }>('/api/calibrations'),
        apiRequest<{ measurements: MeasurementRecord[] }>(
          '/api/measurements?limit=350',
        ),
        apiRequest<{ reports: ReportRecord[] }>('/api/reports'),
        apiRequest<{ notifications: NotificationRecord[] }>(
          '/api/notifications',
        ),
        apiRequest<{ auditLogs: AuditLogRecord[] }>('/api/audit-logs'),
        apiRequest<{ profiles: StripProfileRecord[] }>('/api/strips/profiles').catch(
          () => ({ profiles: [] }),
        ),
        apiRequest<{ batches: StripBatchRecord[] }>('/api/strips/batches').catch(
          () => ({ batches: [] }),
        ),
        apiRequest<{ events: DiagnosticVerificationEventRecord[] }>(
          '/api/integrity/events',
        ).catch(() => ({ events: [] })),
        apiRequest<{ passports: ResultPassportRecord[] }>('/api/passports').catch(
          () => ({ passports: [] }),
        ),
        apiRequest<{ qrToken: PatientQrTokenRecord | null }>('/api/qr/my-token').catch(
          () => ({ qrToken: null }),
        ),
        apiRequest<{ shares: PatientShareLinkRecord[] }>('/api/patient/shares').catch(
          () => ({ shares: [] }),
        ),
        apiRequest<{ facilities: FacilityDirectoryItem[] }>(
          '/api/facilities/directory',
        ).catch(() => ({ facilities: [] })),
        staffAccount
          ? apiRequest<{ overview: FacilityOverviewMetrics | null }>(
              '/api/facility/overview',
            ).catch(() => ({ overview: null }))
          : Promise.resolve({ overview: null }),
        staffAccount
          ? apiRequest<{ staff: UserProfile[] }>('/api/facility/staff').catch(
              () => ({ staff: [] }),
            )
          : Promise.resolve({ staff: [] }),
        staffAccount
          ? apiRequest<{ queue: FacilityQueueItem[] }>('/api/facility/queue').catch(
              () => ({ queue: [] }),
            )
          : Promise.resolve({ queue: [] }),
        staffAccount
          ? apiRequest<{ consumables: FacilityConsumableRecord[] }>(
              '/api/facility/consumables',
            ).catch(() => ({ consumables: [] }))
          : Promise.resolve({ consumables: [] }),
      ]);

      setHospitals(hospRes.hospitals);
      setDevices(devRes.devices);
      setPatients(patRes.patients);
      setTestSessions(sessRes.testSessions);
      setCalibrations(calRes.calibrations);
      setMeasurements(measRes.measurements);
      setReports(repRes.reports);
      setNotifications(notifRes.notifications);
      setAuditLogs(auditRes.auditLogs);
      setStripProfiles(stripProfRes.profiles);
      setStripBatches(stripBatchRes.batches);
      setVerificationEvents(verifRes.events);
      setPassports(passportRes.passports);
      setQrToken(qrRes.qrToken);
      setPatientShares(sharesRes.shares);
      setFacilitiesDirectory(dirRes.facilities);
      setFacilityOverview(facOvRes.overview);
      setFacilityStaff(facStaffRes.staff);
      setFacilityQueue(facQueueRes.queue);
      setFacilityConsumables(facConsRes.consumables);
      setQueuedMeasurements(getQueuedMeasurements(activeUid));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to synchronize Hema Nexus records.',
      );
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, activeUid, profile?.role, loadCatalogAndHealth]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const refreshMeasurementActivity = useCallback(async () => {
    if (!isAuthenticated || !activeUid) return;
    try {
      const [measRes, notifRes, auditRes, passportRes, verifRes, batchRes] =
        await Promise.all([
          apiRequest<{ measurements: MeasurementRecord[] }>(
            '/api/measurements?limit=350',
          ),
          apiRequest<{ notifications: NotificationRecord[] }>(
            '/api/notifications',
          ),
          apiRequest<{ auditLogs: AuditLogRecord[] }>('/api/audit-logs'),
          apiRequest<{ passports: ResultPassportRecord[] }>('/api/passports').catch(
            () => null,
          ),
          apiRequest<{ events: DiagnosticVerificationEventRecord[] }>(
            '/api/integrity/events',
          ).catch(() => null),
          apiRequest<{ batches: StripBatchRecord[] }>('/api/strips/batches').catch(
            () => null,
          ),
        ]);
      setMeasurements(measRes.measurements);
      setNotifications(notifRes.notifications);
      setAuditLogs(auditRes.auditLogs);
      if (passportRes) setPassports(passportRes.passports);
      if (verifRes) setVerificationEvents(verifRes.events);
      if (batchRes) setStripBatches(batchRes.batches);
    } catch {
      // Fallback gracefully if incremental refresh hits a transient failure
    }
  }, [isAuthenticated, activeUid]);

  const registerHospital = useCallback(
    async (payload: {
      name: string;
      facilityType?: FacilityType;
      address?: string | null;
      contactEmail?: string | null;
      contactPhone?: string | null;
      registrationNumber?: string | null;
      authorizedTestSlugs?: string[] | null;
      staffQualificationVerified?: boolean;
      facilityNotes?: string | null;
    }) => {
      const res = await apiRequest<{ hospital: HospitalRecord }>(
        '/api/hospitals',
        {
          method: 'POST',
          body: payload,
        },
      );
      await refreshAll();
      return res.hospital;
    },
    [refreshAll],
  );

  const registerDevice = useCallback(
    async (payload: {
      deviceName: string;
      deviceIdentifier: string;
      deviceModel?: string | null;
      firmwareVersion?: string | null;
      hardwareRevision?: string | null;
      connectionType?: 'ble' | 'simulated' | 'raspberry_pi';
      transportType?: 'ble' | 'simulated' | 'raspberry_pi';
      gatewayEndpoint?: string | null;
    }) => {
      const res = await apiRequest<{ device: DeviceRecord }>('/api/devices', {
        method: 'POST',
        body: payload,
      });
      await refreshAll();
      return res.device;
    },
    [refreshAll],
  );

  const updateDeviceStatus = useCallback(
    async (
      id: number,
      patch: {
        status?: 'connected' | 'disconnected' | 'paired';
        deviceName?: string;
        firmwareVersion?: string;
      },
    ) => {
      const res = await apiRequest<{ device: DeviceRecord }>(
        `/api/devices/${id}`,
        {
          method: 'PATCH',
          body: patch,
        },
      );
      setDevices((prev) => prev.map((d) => (d.id === id ? res.device : d)));
      return res.device;
    },
    [],
  );

  const removeDevice = useCallback(async (id: number) => {
    await apiRequest(`/api/devices/${id}`, { method: 'DELETE' });
    setDevices((prev) => prev.filter((d) => d.id !== id));
  }, []);

  const fetchDeviceEvents = useCallback(async (deviceId: number) => {
    const res = await apiRequest<{ events: DeviceEventRecord[] }>(
      `/api/devices/${deviceId}/events`,
    );
    return res.events;
  }, []);

  const logDeviceEvent = useCallback(
    async (
      deviceId: number,
      payload: {
        eventType: DeviceEventRecord['eventType'];
        connectionMode: 'ble' | 'simulated' | 'raspberry_pi';
        errorCode?: string | null;
        message: string;
      },
    ) => {
      try {
        await apiRequest(`/api/devices/${deviceId}/events`, {
          method: 'POST',
          body: payload,
        });
      } catch {
        // Non-blocking diagnostic event logging
      }
    },
    [],
  );

  const recordCalibration = useCallback(
    async (payload: {
      deviceId: number;
      sensorChannel: string;
      calibrationStatus: 'passed' | 'pending' | 'failed' | 'expired';
      calibrationParameters?: Record<string, unknown>;
      nextDueDate?: string | null;
      notes?: string | null;
    }) => {
      const res = await apiRequest<{ calibration: CalibrationRecord }>(
        '/api/calibrations',
        {
          method: 'POST',
          body: payload,
        },
      );
      await refreshAll();
      return res.calibration;
    },
    [refreshAll],
  );

  const registerPatient = useCallback(
    async (payload: {
      fullName: string;
      uhid?: string | null;
      dateOfBirth?: string | null;
      sex?: string | null;
      phone?: string | null;
      email?: string | null;
      address?: string | null;
      notes?: string | null;
    }) => {
      const res = await apiRequest<{ patient: PatientRecord }>('/api/patients', {
        method: 'POST',
        body: payload,
      });
      await refreshAll();
      return res.patient;
    },
    [refreshAll],
  );

  const updatePatient = useCallback(
    async (
      id: number,
      patch: {
        fullName?: string;
        dateOfBirth?: string | null;
        sex?: string | null;
        phone?: string | null;
        email?: string | null;
        address?: string | null;
        notes?: string | null;
      },
    ) => {
      const res = await apiRequest<{ patient: PatientRecord }>(
        `/api/patients/${id}`,
        {
          method: 'PATCH',
          body: patch,
        },
      );
      setPatients((prev) => prev.map((p) => (p.id === id ? res.patient : p)));
      return res.patient;
    },
    [],
  );

  const removePatient = useCallback(
    async (id: number) => {
      await apiRequest(`/api/patients/${id}`, { method: 'DELETE' });
      await refreshAll();
    },
    [refreshAll],
  );

  const createTestSession = useCallback(
    async (payload: {
      patientRecordId?: number | null;
      deviceId?: number | null;
      testMode: 'simulated' | 'real' | 'manual' | 'raspberry_pi';
      selectedParameters: string[];
    }) => {
      const res = await apiRequest<{ testSession: TestSessionRecord }>(
        '/api/test-sessions',
        {
          method: 'POST',
          body: payload,
        },
      );
      setTestSessions((prev) => [res.testSession, ...prev]);
      return res.testSession;
    },
    [],
  );

  const updateTestSession = useCallback(
    async (
      id: number,
      patch: {
        sessionStatus?: TestSessionRecord['sessionStatus'];
        completionStatus?: TestSessionRecord['completionStatus'];
        queueStatus?: TestSessionRecord['queueStatus'];
        visitType?: TestSessionRecord['visitType'];
        markReviewed?: boolean;
        errorDetails?: string | null;
      },
    ) => {
      const res = await apiRequest<{ testSession: TestSessionRecord }>(
        `/api/test-sessions/${id}`,
        {
          method: 'PATCH',
          body: patch,
        },
      );
      setTestSessions((prev) =>
        prev.map((s) => (s.id === id ? res.testSession : s)),
      );
      void refreshFacilityData();
      return res.testSession;
    },
    [refreshFacilityData],
  );

  const logAuditEvent = useCallback(
    async (payload: {
      action: string;
      entityType: string;
      entityId?: string | number | null;
      details?: Record<string, unknown>;
    }) => {
      if (!activeUid) return;
      try {
        await apiRequest('/api/audit-logs', {
          method: 'POST',
          body: payload,
        });
        const auditRes = await apiRequest<{ auditLogs: AuditLogRecord[] }>(
          '/api/audit-logs',
        );
        setAuditLogs(auditRes.auditLogs);
      } catch {
        // Non-blocking audit call
      }
    },
    [activeUid],
  );

  const recordMeasurement = useCallback(
    async (payload: {
      testType: string;
      measuredValue: number;
      secondaryValue?: number | null;
      measuredAt?: string;
      dataSource: DataSourceType;
      deviceId?: number | null;
      patientRecordId?: number | null;
      sessionId?: number | null;
      stripBatchId?: number | null;
      fastingStatus?: FastingStatus | string | null;
      integrityEventId?: number | null;
      verificationStatus?: IntegrityStatus | string;
      notes?: string | null;
      rawPacketHex?: string | null;
      explicitIdempotencyKey?: string | null;
      simulateApiFailure?: boolean;
      simulateNetworkInterruption?: boolean;
    }) => {
      if (!activeUid) {
        throw new Error('You must be signed in to save measurements.');
      }

      const idempotencyKey =
        payload.explicitIdempotencyKey || crypto.randomUUID();

      const body = {
        testType: payload.testType,
        measuredValue: payload.measuredValue,
        secondaryValue: payload.secondaryValue ?? null,
        measuredAt: payload.measuredAt || new Date().toISOString(),
        dataSource: payload.dataSource,
        deviceId: payload.deviceId ?? null,
        patientRecordId: payload.patientRecordId ?? null,
        sessionId: payload.sessionId ?? null,
        stripBatchId: payload.stripBatchId ?? null,
        fastingStatus: payload.fastingStatus ?? null,
        integrityEventId: payload.integrityEventId ?? null,
        verificationStatus: payload.verificationStatus ?? undefined,
        idempotencyKey,
        notes: payload.notes ?? null,
        rawPacketHex: payload.rawPacketHex ?? null,
        ...(payload.simulateApiFailure ? { simulateApiFailure: true } : {}),
      };

      if (payload.simulateNetworkInterruption) {
        enqueueMeasurement(activeUid, {
          testType: body.testType,
          measuredValue: body.measuredValue,
          secondaryValue: body.secondaryValue,
          measuredAt: body.measuredAt,
          dataSource: body.dataSource,
          deviceId: body.deviceId,
          patientRecordId: body.patientRecordId,
          sessionId: body.sessionId,
          idempotencyKey: body.idempotencyKey,
          notes: body.notes,
          rawPacketHex: body.rawPacketHex,
        });
        setQueuedMeasurements(getQueuedMeasurements(activeUid));
        await logAuditEvent({
          action: 'SIMULATED_NETWORK_INTERRUPTION',
          entityType: 'measurement',
          details: { testType: body.testType, queued: true },
        });
        return { saved: null, passport: null, queued: true, deduplicated: false };
      }

      try {
        const res = await apiRequest<{
          measurement: MeasurementRecord;
          passport?: ResultPassportRecord | null;
          deduplicated?: boolean;
        }>('/api/measurements', {
          method: 'POST',
          body,
          retrySafe: !payload.simulateApiFailure,
        });
        await refreshMeasurementActivity();
        return {
          saved: res.measurement,
          passport: res.passport ?? null,
          queued: false,
          deduplicated: Boolean(res.deduplicated),
        };
      } catch (err: any) {
        if (payload.simulateApiFailure) {
          throw err;
        }
        const isTransient =
          err instanceof ApiError &&
          (err.status === 0 || err.status === 408 || err.status >= 500);
        if (isTransient) {
          enqueueMeasurement(activeUid, {
            testType: body.testType,
            measuredValue: body.measuredValue,
            secondaryValue: body.secondaryValue,
            measuredAt: body.measuredAt,
            dataSource: body.dataSource,
            deviceId: body.deviceId,
            patientRecordId: body.patientRecordId,
            sessionId: body.sessionId,
            idempotencyKey: body.idempotencyKey,
            notes: body.notes,
            rawPacketHex: body.rawPacketHex,
          });
          setQueuedMeasurements(getQueuedMeasurements(activeUid));
          return { saved: null, passport: null, queued: true, deduplicated: false };
        }
        throw err;
      }
    },
    [activeUid, refreshMeasurementActivity, logAuditEvent],
  );

  const removeMeasurement = useCallback(async (id: number) => {
    await apiRequest(`/api/measurements/${id}`, { method: 'DELETE' });
    setMeasurements((prev) => prev.filter((m) => m.id !== id));
  }, []);

  const syncQueue = useCallback(async () => {
    if (!activeUid) return { syncedCount: 0, remainingCount: 0 };
    const result = await flushQueuedMeasurements(activeUid);
    setQueuedMeasurements(result.remaining);
    if (result.synced.length > 0) {
      await refreshMeasurementActivity();
    }
    return {
      syncedCount: result.synced.length,
      remainingCount: result.remaining.length,
    };
  }, [activeUid, refreshMeasurementActivity]);

  // Automatically flush queued offline measurements when connectivity restores
  useEffect(() => {
    if (!isAuthenticated || !activeUid) return;
    const tryAutoSync = () => {
      if (
        typeof navigator !== 'undefined' &&
        navigator.onLine &&
        getQueuedMeasurements(activeUid).length > 0
      ) {
        void syncQueue().catch(() => {
          // Retain queue if backend is still unreachable
        });
      }
    };
    const handleOnline = () => tryAutoSync();
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [isAuthenticated, activeUid, syncQueue]);

  const generateReport = useCallback(
    async (payload: {
      title: string;
      measurementIds: number[];
      patientRecordId?: number | null;
      sessionId?: number | null;
      summaryNotes?: string | null;
    }) => {
      const res = await apiRequest<{
        report: ReportRecord;
        measurements: MeasurementRecord[];
      }>('/api/reports', {
        method: 'POST',
        body: payload,
      });
      const [repRes, notifRes, auditRes] = await Promise.all([
        apiRequest<{ reports: ReportRecord[] }>('/api/reports'),
        apiRequest<{ notifications: NotificationRecord[] }>(
          '/api/notifications',
        ),
        apiRequest<{ auditLogs: AuditLogRecord[] }>('/api/audit-logs'),
      ]);
      setReports(repRes.reports);
      setNotifications(notifRes.notifications);
      setAuditLogs(auditRes.auditLogs);
      return res;
    },
    [],
  );

  const removeReport = useCallback(async (id: number) => {
    await apiRequest(`/api/reports/${id}`, { method: 'DELETE' });
    setReports((prev) => prev.filter((r) => r.id !== id));
  }, []);

  const markNotificationRead = useCallback(async (id: number) => {
    await apiRequest(`/api/notifications/${id}/read`, { method: 'PATCH' });
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
    );
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  }, []);

  const createStripBatch = useCallback(
    async (payload: {
      stripProfileId: number;
      lotNumber: string;
      expiryDate: string;
      qcStatus?: 'passed' | 'pending' | 'failed';
      storageCondition?: string | null;
      maxUses?: number;
      slope?: number;
      offset?: number;
      lotFactor?: number;
      notes?: string;
      damageReported?: boolean;
    }) => {
      const res = await apiRequest<{ batch: StripBatchRecord }>(
        '/api/strips/batches',
        {
          method: 'POST',
          body: payload,
        },
      );
      setStripBatches((prev) => [res.batch, ...prev]);
      return res.batch;
    },
    [],
  );

  const updateStripBatch = useCallback(
    async (
      id: number,
      patch: { qcStatus?: 'passed' | 'pending' | 'failed'; damageReported?: boolean },
    ) => {
      const res = await apiRequest<{ batch: StripBatchRecord }>(
        `/api/strips/batches/${id}`,
        {
          method: 'PATCH',
          body: patch,
        },
      );
      setStripBatches((prev) =>
        prev.map((b) => (b.id === id ? { ...b, ...res.batch } : b)),
      );
      return res.batch;
    },
    [],
  );

  const verifyStripBarcode = useCallback(
    async (payload: {
      barcodePayload: string;
      testSlug?: string;
      readerModel?: string;
    }) => {
      return apiRequest<{
        valid: boolean;
        reason?: string;
        profile: StripProfileRecord | null;
        batch: StripBatchRecord | null;
        parsedLot?: string | null;
        parsedExpiry?: string | null;
        errors?: string[];
        warnings?: string[];
        scannerMethodNote?: string;
      }>('/api/strips/verify-barcode', {
        method: 'POST',
        body: payload,
      });
    },
    [],
  );

  const recordIntegrityEvent = useCallback(
    async (payload: {
      testSlug: string;
      dataSource: string;
      isSimulated?: boolean;
      overallStatus: IntegrityStatus;
      stageSummary: Record<string, unknown>;
      failureReasons?: string[];
      sessionId?: number | null;
      measurementId?: number | null;
      deviceId?: number | null;
      stripBatchId?: number | null;
      retestOfEventId?: number | null;
      releasedToHistory?: boolean;
    }) => {
      const res = await apiRequest<{
        event: DiagnosticVerificationEventRecord;
      }>('/api/integrity/events', {
        method: 'POST',
        body: payload,
      });
      setVerificationEvents((prev) => [res.event, ...prev]);
      return res.event;
    },
    [],
  );

  const fetchPassport = useCallback(
    async (codeOrMeasurementId: string | number) => {
      return apiRequest<{
        passport: ResultPassportRecord;
        integrityVerified: boolean;
        recomputedDigest: string;
      }>(`/api/passports/${encodeURIComponent(String(codeOrMeasurementId))}`);
    },
    [],
  );

  const backfillPassport = useCallback(async (measurementId: number) => {
    const res = await apiRequest<{ passport: ResultPassportRecord }>(
      `/api/passports/backfill/${measurementId}`,
      { method: 'POST' },
    );
    setPassports((prev) => {
      const filtered = prev.filter((p) => p.id !== res.passport.id);
      return [res.passport, ...filtered];
    });
    return res.passport;
  }, []);

  const rotateMyQrToken = useCallback(async () => {
    const res = await apiRequest<{ qrToken: PatientQrTokenRecord }>(
      '/api/qr/my-token/rotate',
      { method: 'POST' },
    );
    setQrToken(res.qrToken);
    return res.qrToken;
  }, []);

  const revokeMyQrToken = useCallback(async () => {
    await apiRequest('/api/qr/my-token/revoke', { method: 'POST' });
    setQrToken((prev) => (prev ? { ...prev, status: 'revoked' } : null));
  }, []);

  const mintFacilityPatientQr = useCallback(async (patientRecordId: number) => {
    const res = await apiRequest<{ qrToken: PatientQrTokenRecord }>(
      '/api/qr/facility-token',
      { method: 'POST', body: { patientRecordId } },
    );
    return res.qrToken;
  }, []);

  const scanPatientQr = useCallback(
    async (qrPayload: string) => {
      const res = await apiRequest<PatientQrScanResult>('/api/qr/scan', {
        method: 'POST',
        body: { qrPayload },
      });
      await refreshAll();
      return res;
    },
    [refreshAll],
  );

  const createPatientShare = useCallback(
    async (payload: {
      facilityId?: number | null;
      recipientEmail?: string | null;
      accessScope?: 'full_diagnostic' | 'reports_only';
      expiresInDays?: number | null;
      notes?: string | null;
    }) => {
      await apiRequest<{ share: PatientShareLinkRecord }>('/api/patient/shares', {
        method: 'POST',
        body: payload,
      });
      const res = await apiRequest<{ shares: PatientShareLinkRecord[] }>(
        '/api/patient/shares',
      );
      setPatientShares(res.shares);
      const created = res.shares[0];
      return created;
    },
    [],
  );

  const revokePatientShare = useCallback(async (id: number) => {
    await apiRequest(`/api/patient/shares/${id}`, { method: 'DELETE' });
    setPatientShares((prev) =>
      prev.map((s) => (s.id === id ? { ...s, consentStatus: 'revoked' } : s)),
    );
  }, []);

  const addFacilityStaffMember = useCallback(
    async (payload: {
      email: string;
      fullName: string;
      password: string;
      role: UserRole;
      phone?: string | null;
      hospitalId?: number | null;
    }) => {
      const res = await apiRequest<{ staffMember: UserProfile }>(
        '/api/facility/staff',
        { method: 'POST', body: payload },
      );
      await refreshFacilityData();
      return res.staffMember;
    },
    [refreshFacilityData],
  );

  const updateFacilityStaffMember = useCallback(
    async (
      uid: string,
      patch: {
        role?: UserRole;
        accountStatus?: 'active' | 'suspended' | 'pending';
      },
    ) => {
      const res = await apiRequest<{ staffMember: UserProfile }>(
        `/api/facility/staff/${encodeURIComponent(uid)}`,
        { method: 'PATCH', body: patch },
      );
      setFacilityStaff((prev) =>
        prev.map((m) => (m.uid === uid ? res.staffMember : m)),
      );
      return res.staffMember;
    },
    [],
  );

  const registerWalkInPatient = useCallback(
    async (payload: {
      patientRecordId?: number | null;
      fullName?: string;
      phone?: string | null;
      sex?: string | null;
      dateOfBirth?: string | null;
      notes?: string | null;
      selectedParameters: string[];
      testMode?: 'simulated' | 'real' | 'manual';
    }) => {
      const res = await apiRequest<{
        patient: PatientRecord;
        session: TestSessionRecord;
      }>('/api/facility/walk-in', {
        method: 'POST',
        body: payload,
      });
      await refreshAll();
      return res;
    },
    [refreshAll],
  );

  const createFacilityConsumable = useCallback(
    async (payload: {
      itemName: string;
      category?: FacilityConsumableRecord['category'];
      stripProfileId?: number | null;
      lotNumber?: string | null;
      quantityOnHand: number;
      reorderLevel?: number;
      unit?: string;
      expiryDate?: string | null;
      notes?: string | null;
    }) => {
      const res = await apiRequest<{ consumable: FacilityConsumableRecord }>(
        '/api/facility/consumables',
        { method: 'POST', body: payload },
      );
      setFacilityConsumables((prev) => [res.consumable, ...prev]);
      void refreshFacilityData();
      return res.consumable;
    },
    [refreshFacilityData],
  );

  const updateFacilityConsumable = useCallback(
    async (
      id: number,
      patch: Partial<{
        itemName: string;
        quantityOnHand: number;
        reorderLevel: number;
        lotNumber: string | null;
        expiryDate: string | null;
        notes: string | null;
      }>,
    ) => {
      const res = await apiRequest<{ consumable: FacilityConsumableRecord }>(
        `/api/facility/consumables/${id}`,
        { method: 'PATCH', body: patch },
      );
      setFacilityConsumables((prev) =>
        prev.map((c) => (c.id === id ? res.consumable : c)),
      );
      void refreshFacilityData();
      return res.consumable;
    },
    [refreshFacilityData],
  );

  const removeFacilityConsumable = useCallback(
    async (id: number) => {
      await apiRequest(`/api/facility/consumables/${id}`, {
        method: 'DELETE',
      });
      setFacilityConsumables((prev) => prev.filter((c) => c.id !== id));
      void refreshFacilityData();
    },
    [refreshFacilityData],
  );

  return (
    <HemaDataContext.Provider
      value={{
        testCatalog,
        hospitals,
        devices,
        patients,
        testSessions,
        calibrations,
        measurements,
        reports,
        notifications,
        auditLogs,
        stripProfiles,
        stripBatches,
        verificationEvents,
        passports,
        queuedMeasurements,
        qrToken,
        patientShares,
        facilitiesDirectory,
        facilityOverview,
        facilityStaff,
        facilityQueue,
        facilityConsumables,
        activeFacility,
        workspaceMode,
        previewWorkspace,
        setPreviewWorkspace,
        isTestAuthorizedForFacility,
        loading,
        error,
        backendHealthy,
        refreshAll,
        refreshFacilityData,
        registerHospital,
        registerDevice,
        updateDeviceStatus,
        removeDevice,
        fetchDeviceEvents,
        logDeviceEvent,
        recordCalibration,
        registerPatient,
        updatePatient,
        removePatient,
        createTestSession,
        updateTestSession,
        recordMeasurement,
        removeMeasurement,
        syncQueue,
        generateReport,
        removeReport,
        markNotificationRead,
        markAllNotificationsRead,
        logAuditEvent,
        createStripBatch,
        updateStripBatch,
        verifyStripBarcode,
        recordIntegrityEvent,
        fetchPassport,
        backfillPassport,
        rotateMyQrToken,
        revokeMyQrToken,
        mintFacilityPatientQr,
        scanPatientQr,
        createPatientShare,
        revokePatientShare,
        addFacilityStaffMember,
        updateFacilityStaffMember,
        registerWalkInPatient,
        createFacilityConsumable,
        updateFacilityConsumable,
        removeFacilityConsumable,
      }}
    >
      {children}
    </HemaDataContext.Provider>
  );
}

export function useHemaData() {
  const ctx = useContext(HemaDataContext);
  if (!ctx) {
    throw new Error('useHemaData must be used within HemaDataProvider');
  }
  return ctx;
}
