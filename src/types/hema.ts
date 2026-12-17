export type NavSection =
  | 'home'
  | 'patients'
  | 'qr-scan'
  | 'my-qr'
  | 'share-records'
  | 'staff'
  | 'queue'
  | 'walk-in'
  | 'inventory'
  | 'activity'
  | 'notifications'
  | 'audit-logs'
  | 'device'
  | 'device-intelligence'
  | 'simulator'
  | 'integrity'
  | 'strips'
  | 'passports'
  | 'tests'
  | 'history'
  | 'trends'
  | 'reports'
  | 'research'
  | 'clinical-bridge'
  | 'profile'
  | 'settings'
  | 'admin';

export type AvailabilityStatus =
  | 'available'
  | 'device_required'
  | 'coming_soon'
  | 'unavailable';

export type ClinicalStatus =
  | 'normal'
  | 'borderline'
  | 'elevated'
  | 'low'
  | 'critical';

export type DataSourceType =
  | 'ble_device'
  | 'manual_entry'
  | 'simulated_device'
  | 'raspberry_pi_reader';

export type IntegrityStatus =
  | 'VERIFIED'
  | 'FLAGGED'
  | 'PENDING_REVIEW'
  | 'REJECTED'
  | 'SIMULATED';

export type FastingStatus =
  | 'fasting'
  | 'post_meal'
  | 'random'
  | 'not_applicable';

export type UserRole =
  | 'consumer'
  | 'patient'
  | 'hospital_operator'
  | 'clinician'
  | 'hospital_admin'
  | 'doctor'
  | 'nurse'
  | 'lab_technician'
  | 'medical_centre_admin'
  | 'diagnostic_operator'
  | 'admin';

export type AccountStatus = 'active' | 'suspended' | 'pending';
export type FacilityType =
  | 'hospital'
  | 'small_medical_centre'
  | 'diagnostic_centre';

export interface UserPreferences {
  theme: 'light' | 'dark' | 'system';
  unitSystem: 'conventional' | 'si';
  notificationsEnabled: boolean;
  deviceAlertsEnabled: boolean;
  autoSyncBle: boolean;
  shareQrIncludeEmergencyInfo: boolean;
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  fullName: string | null;
  phone: string | null;
  dateOfBirth: string | null;
  patientCode: string;
  avatarUrl: string | null;
  role: UserRole;
  accountStatus: AccountStatus;
  hospitalId: number | null;
  preferences: UserPreferences;
  createdAt: string;
  updatedAt: string;
}

export interface HospitalRecord {
  id: number;
  hospitalCode: string;
  name: string;
  facilityType: FacilityType;
  address: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  registrationNumber: string | null;
  authorizedTestSlugs: string[] | null;
  staffQualificationVerified: boolean;
  facilityNotes: string | null;
  accountStatus: AccountStatus;
  ownerUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface PatientRecord {
  id: number;
  ownerUid: string;
  hospitalId: number | null;
  uhid: string;
  fullName: string;
  dateOfBirth: string | null;
  sex: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  abhaReadyRef?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DeviceRecord {
  id: number;
  ownerUid: string;
  hospitalId: number | null;
  deviceName: string;
  deviceIdentifier: string;
  deviceModel: string;
  firmwareVersion: string | null;
  hardwareRevision: string | null;
  connectionType: string;
  transportType?: 'ble' | 'raspberry_pi' | 'simulated' | string;
  gatewayEndpoint?: string | null;
  status: 'connected' | 'disconnected' | 'paired';
  calibrationStatus: 'calibrated' | 'due' | 'overdue' | 'uncalibrated';
  sensorChannels: string[] | null;
  lastConnectedAt: string | null;
  lastCommunicationAt: string | null;
  createdAt: string;
}

export interface DeviceEventRecord {
  id: number;
  deviceId: number;
  userUid: string;
  eventType:
    | 'paired'
    | 'connected'
    | 'disconnected'
    | 'error'
    | 'calibration'
    | 'firmware_update';
  connectionMode: 'ble' | 'simulated' | 'raspberry_pi';
  errorCode: string | null;
  message: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface CalibrationRecord {
  id: number;
  calibrationCode: string;
  deviceId: number;
  hospitalId: number | null;
  sensorChannel: string;
  calibrationDate: string;
  calibrationParameters: Record<string, unknown>;
  calibrationStatus: 'passed' | 'pending' | 'failed' | 'expired';
  verifiedByUid: string | null;
  verifiedByName: string | null;
  nextDueDate: string | null;
  notes: string | null;
  createdAt: string;
}

export interface TestSessionRecord {
  id: number;
  sessionCode: string;
  userUid: string;
  patientRecordId: number | null;
  deviceId: number | null;
  hospitalId: number | null;
  operatorName: string | null;
  testMode: 'simulated' | 'real' | 'manual' | 'raspberry_pi';
  sessionStatus: 'in_progress' | 'completed' | 'failed' | 'cancelled';
  completionStatus: 'complete' | 'partial' | 'incomplete';
  queueStatus: 'queued' | 'in_progress' | 'awaiting_review' | 'completed' | 'flagged';
  visitType: 'scheduled' | 'walk_in';
  reviewedByUid: string | null;
  reviewedAt: string | null;
  selectedParameters: string[];
  errorDetails: string | null;
  startedAt: string;
  completedAt: string | null;
  createdAt: string;
}

export interface ReferenceRangeConfig {
  minNormal: number;
  maxNormal: number;
  borderlineLow?: number;
  borderlineHigh?: number;
  criticalLow?: number;
  criticalHigh?: number;
  secondaryMinNormal?: number;
  secondaryMaxNormal?: number;
  secondaryLabel?: string;
  notes?: string;
}

export interface TestTypeRecord {
  id: number;
  slug: string;
  testName: string;
  category: 'blood' | 'physiological';
  portNumber: number | null;
  unit: string;
  secondaryUnit: string | null;
  availabilityStatus: AvailabilityStatus;
  sensingMethod: string;
  description: string;
  instructions: string[];
  referenceRangeConfig: ReferenceRangeConfig;
  accentColor: string;
}

export interface MeasurementRecord {
  id: number;
  userUid: string;
  deviceId: number | null;
  patientRecordId: number | null;
  sessionId: number | null;
  hospitalId: number | null;
  stripBatchId?: number | null;
  testType: string;
  testName: string;
  measuredValue: number;
  secondaryValue: number | null;
  unit: string;
  measuredAt: string;
  status: ClinicalStatus;
  dataSource: DataSourceType;
  isSimulated: boolean;
  validationStatus: 'validated' | 'flagged' | 'pending_review';
  verificationStatus?: IntegrityStatus | string;
  fastingStatus?: FastingStatus | string | null;
  integrityEventId?: number | null;
  referenceRangeSnapshot: ReferenceRangeConfig | null;
  idempotencyKey: string | null;
  notes: string | null;
  rawPacketHex: string | null;
  createdAt: string;
}

export interface ReportRecord {
  id: number;
  userUid: string;
  patientRecordId: number | null;
  sessionId: number | null;
  hospitalId: number | null;
  reportCode: string;
  title: string;
  patientName: string;
  patientId: string;
  measurementIds: number[];
  includesSimulatedData: boolean;
  reportFileLocation: string | null;
  verificationStatus: 'verified' | 'simulated_only' | 'draft';
  generatedByUid: string | null;
  generatedByName: string | null;
  summaryNotes: string | null;
  deviceSnapshot: {
    deviceName: string;
    deviceIdentifier: string;
    firmwareVersion?: string | null;
    isSimulated?: boolean;
  } | null;
  generatedAt: string;
}

export interface NotificationRecord {
  id: number;
  userUid: string;
  title: string;
  message: string;
  category: 'measurement' | 'device' | 'report' | 'system';
  isRead: boolean;
  createdAt: string;
}

export interface AuditLogRecord {
  id: number;
  userUid: string;
  actorRole: string;
  hospitalId: number | null;
  action: string;
  entityType: string;
  entityId: string | null;
  ipAddress: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export interface QueuedMeasurementPayload {
  idempotencyKey: string;
  testType: string;
  measuredValue: number;
  secondaryValue: number | null;
  measuredAt: string;
  dataSource: DataSourceType;
  deviceId: number | null;
  patientRecordId?: number | null;
  sessionId?: number | null;
  notes: string | null;
  rawPacketHex: string | null;
  queuedAt: string;
  attempts: number;
  lastError?: string;
}

export interface StripProfileRecord {
  id: number;
  stripCode: string;
  testSlug: string;
  manufacturer: string;
  productModel: string;
  sensingTechnology: string;
  readerProtocol: string;
  calibrationProfileCode: string;
  requiredSampleType: string;
  compatibleReaderModels: string[];
  compatibilityRestrictions: string[];
  supportedQcChecks: string[];
  isActive: boolean;
  createdAt: string;
}

export interface StripBatchRecord {
  id: number;
  stripProfileId: number;
  ownerUid: string;
  hospitalId: number | null;
  lotNumber: string;
  barcodePayload: string | null;
  expiryDate: string;
  qcStatus: 'passed' | 'pending' | 'failed';
  calibrationParameters: {
    slope?: number;
    offset?: number;
    lotFactor?: number;
    notes?: string;
  };
  damageReported: boolean;
  storageCondition: string | null;
  usageCount: number;
  maxUses: number;
  createdAt: string;
  profile?: StripProfileRecord;
}

export type SensorSupportState = 'measured' | 'simulated' | 'unsupported';

export interface IntegrityStageCheck {
  stageNumber: 1 | 2 | 3 | 4 | 5 | 6;
  stageKey:
    | 'strip_identity'
    | 'sample_integrity'
    | 'reader_readiness'
    | 'measurement_capture'
    | 'result_verification'
    | 'result_release';
  title: string;
  passed: boolean;
  blocked: boolean;
  supportState: SensorSupportState;
  statusLabel: string;
  details: string[];
  warnings: string[];
}

export interface DiagnosticVerificationEventRecord {
  id: number;
  verificationCode: string;
  userUid: string;
  hospitalId: number | null;
  sessionId: number | null;
  measurementId: number | null;
  deviceId: number | null;
  stripBatchId: number | null;
  testSlug: string;
  dataSource: string;
  isSimulated: boolean;
  overallStatus: IntegrityStatus;
  stageSummary: {
    stages: IntegrityStageCheck[];
    sampleTypeChecked?: string;
    stripCode?: string | null;
    lotNumber?: string | null;
    calibrationCode?: string | null;
    retestRecommended?: boolean;
  };
  failureReasons: string[];
  retestOfEventId: number | null;
  releasedToHistory: boolean;
  createdAt: string;
}

export interface ResultPassportRecord {
  id: number;
  passportCode: string;
  measurementId: number;
  verificationEventId: number | null;
  userUid: string;
  patientRecordId: number | null;
  hospitalId: number | null;
  deviceId: number | null;
  stripBatchId: number | null;
  calibrationRecordId: number | null;
  verificationStatus: IntegrityStatus | string;
  sha256Digest: string;
  previousDigest: string | null;
  passportPayload: {
    measurementId: number;
    testSlug: string;
    testName: string;
    measuredValue: number;
    secondaryValue: number | null;
    unit: string;
    measuredAt: string;
    clinicalStatus: string;
    dataSource: string;
    isSimulated: boolean;
    fastingStatus?: string | null;
    patientRef: string;
    deviceName: string;
    deviceIdentifier: string;
    firmwareVersion: string | null;
    stripCode: string | null;
    stripLotNumber: string | null;
    calibrationCode: string | null;
    sessionCode: string | null;
    operatorLabel: string;
    checksPassed: string[];
    warnings: string[];
    verificationCode: string | null;
  };
  releasedAt: string;
  createdAt: string;
}

export interface DeviceHealthTelemetryRecord {
  id: number;
  deviceId: number;
  userUid: string;
  hospitalId: number | null;
  recordType: 'telemetry' | 'maintenance' | 'qc_failure' | 'firmware';
  telemetrySource: 'measured' | 'simulated';
  batteryPct: number | null;
  temperatureC: number | null;
  signalStabilityPct: number | null;
  driftIndicator: string | null;
  summary: string;
  details: Record<string, unknown> | null;
  recordedAt: string;
}

export interface ClinicalAnnotationRecord {
  id: number;
  patientRecordId: number;
  measurementId: number | null;
  reportId: number | null;
  authorUid: string;
  authorName: string | null;
  hospitalId: number | null;
  noteType: 'clinician_note' | 'followup' | 'quality_review' | 'abdm_metadata';
  content: string;
  followupDate: string | null;
  reviewStatus: 'open' | 'acknowledged' | 'completed';
  createdAt: string;
}

export interface PatientQrTokenRecord {
  id: number;
  token: string;
  patientRecordId: number | null;
  userUid: string | null;
  hospitalId: number | null;
  status: 'active' | 'revoked' | 'expired';
  expiresAt: string;
  lastScannedAt: string | null;
  lastScannedByUid: string | null;
  scanCount: number;
  createdAt: string;
}

export interface PatientShareLinkRecord {
  id: number;
  patientRecordId: number | null;
  patientUid: string | null;
  facilityId: number | null;
  facilityName?: string | null;
  facilityType?: FacilityType | string | null;
  recipientEmail: string | null;
  accessScope: 'full_diagnostic' | 'reports_only';
  consentStatus: 'active' | 'revoked';
  grantedByUid: string;
  expiresAt: string | null;
  notes: string | null;
  createdAt: string;
}

export interface FacilityConsumableRecord {
  id: number;
  hospitalId: number | null;
  ownerUid: string;
  itemName: string;
  category: 'reagent_strip' | 'lancet' | 'cuvette' | 'swab' | 'ppe' | 'other';
  stripProfileId: number | null;
  lotNumber: string | null;
  quantityOnHand: number;
  reorderLevel: number;
  unit: string;
  expiryDate: string | null;
  notes: string | null;
  updatedAt: string;
  createdAt: string;
}

export interface FacilityOverviewMetrics {
  facility: HospitalRecord | null;
  totalPatients: number;
  testsToday: number;
  awaitingReviewCount: number;
  completedTestsCount: number;
  flaggedResultsCount: number;
  queuedCount: number;
  walkInTodayCount: number;
  connectedDevicesCount: number;
  maintenanceAlertsCount: number;
  lowStockConsumablesCount: number;
  staffCount: number;
}

export interface FacilityDirectoryItem {
  id: number;
  hospitalCode: string;
  name: string;
  facilityType: FacilityType;
  address: string | null;
  accountStatus: AccountStatus;
}

export interface FacilityQueueItem extends TestSessionRecord {
  patientName: string | null;
  patientUhid: string | null;
}

export interface PatientQrScanResult {
  patient: PatientRecord;
  recentMeasurements: MeasurementRecord[];
  recentSessions: TestSessionRecord[];
  recentReports: ReportRecord[];
  duplicateScan: boolean;
  facilityAccessMode: string;
  scannedAt: string;
}
