import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export interface UserPreferences {
  theme: 'light' | 'dark' | 'system';
  unitSystem: 'conventional' | 'si';
  notificationsEnabled: boolean;
  deviceAlertsEnabled: boolean;
  autoSyncBle: boolean;
  shareQrIncludeEmergencyInfo: boolean;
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

// 8. Hospitals and Clinics (defined early so users, patients, devices, sessions, reports can FK to it)
export const hospitals = pgTable(
  'hospitals',
  {
    id: serial('id').primaryKey(),
    hospitalCode: text('hospital_code').notNull().unique(),
    name: text('name').notNull(),
    facilityType: text('facility_type').notNull().default('hospital'), // 'hospital' | 'small_medical_centre' | 'diagnostic_centre'
    address: text('address'),
    contactEmail: text('contact_email'),
    contactPhone: text('contact_phone'),
    registrationNumber: text('registration_number'),
    authorizedTestSlugs: jsonb('authorized_test_slugs').$type<string[] | null>(),
    staffQualificationVerified: boolean('staff_qualification_verified')
      .default(true)
      .notNull(),
    facilityNotes: text('facility_notes'),
    accountStatus: text('account_status').notNull().default('active'), // 'active' | 'pending' | 'suspended'
    ownerUid: text('owner_uid').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('hospitals_owner_uid_idx').on(table.ownerUid),
    index('hospitals_name_idx').on(table.name),
    index('hospitals_facility_type_idx').on(table.facilityType),
  ],
);

// 1. Users
export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    fullName: text('full_name'),
    phone: text('phone'),
    dateOfBirth: text('date_of_birth'),
    patientCode: text('patient_code').notNull(),
    avatarUrl: text('avatar_url'),
    passwordHash: text('password_hash'),
    role: text('role').notNull().default('consumer'), // 'consumer' | 'hospital_operator' | 'clinician' | 'admin'
    accountStatus: text('account_status').notNull().default('active'), // 'active' | 'suspended' | 'pending'
    hospitalId: integer('hospital_id').references(() => hospitals.id, {
      onDelete: 'set null',
    }),
    preferences: jsonb('preferences').$type<UserPreferences>().notNull().default({
      theme: 'light',
      unitSystem: 'conventional',
      notificationsEnabled: true,
      deviceAlertsEnabled: true,
      autoSyncBle: true,
      shareQrIncludeEmergencyInfo: false,
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('users_email_idx').on(table.email),
    index('users_role_idx').on(table.role),
    index('users_hospital_id_idx').on(table.hospitalId),
  ],
);

// 2. Patients
export const patients = pgTable(
  'patients',
  {
    id: serial('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    hospitalId: integer('hospital_id').references(() => hospitals.id, {
      onDelete: 'set null',
    }),
    uhid: text('uhid').notNull(),
    fullName: text('full_name').notNull(),
    dateOfBirth: text('date_of_birth'),
    sex: text('sex'),
    phone: text('phone'),
    email: text('email'),
    address: text('address'),
    notes: text('notes'),
    abhaReadyRef: text('abha_ready_ref'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('patients_owner_uid_idx').on(table.ownerUid),
    index('patients_hospital_id_idx').on(table.hospitalId),
    uniqueIndex('patients_owner_uhid_idx').on(table.ownerUid, table.uhid),
  ],
);

// 3. Devices
export const devices = pgTable(
  'devices',
  {
    id: serial('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    hospitalId: integer('hospital_id').references(() => hospitals.id, {
      onDelete: 'set null',
    }),
    deviceName: text('device_name').notNull(),
    deviceIdentifier: text('device_identifier').notNull(), // Serial / BLE MAC or SIM ID
    deviceModel: text('device_model').notNull().default('Hema Nexus Multi-Port v1'),
    firmwareVersion: text('firmware_version'),
    hardwareRevision: text('hardware_revision'),
    connectionType: text('connection_type').notNull().default('ble'), // 'ble' | 'simulated' | 'raspberry_pi'
    transportType: text('transport_type').notNull().default('ble'), // 'ble' | 'raspberry_pi' | 'simulated'
    gatewayEndpoint: text('gateway_endpoint'),
    status: text('status').notNull().default('paired'), // 'connected' | 'disconnected' | 'paired'
    calibrationStatus: text('calibration_status').notNull().default('uncalibrated'), // 'calibrated' | 'due' | 'overdue' | 'uncalibrated'
    sensorChannels: jsonb('sensor_channels').$type<string[]>(),
    lastConnectedAt: timestamp('last_connected_at'),
    lastCommunicationAt: timestamp('last_communication_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('devices_owner_uid_idx').on(table.ownerUid),
    index('devices_hospital_id_idx').on(table.hospitalId),
    index('devices_identifier_idx').on(table.deviceIdentifier),
  ],
);

// Device Connection History & Error Logs
export const deviceEvents = pgTable(
  'device_events',
  {
    id: serial('id').primaryKey(),
    deviceId: integer('device_id')
      .notNull()
      .references(() => devices.id, { onDelete: 'cascade' }),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    eventType: text('event_type').notNull(), // 'paired' | 'connected' | 'disconnected' | 'error' | 'calibration' | 'firmware_update'
    connectionMode: text('connection_mode').notNull().default('ble'), // 'ble' | 'simulated' | 'raspberry_pi'
    errorCode: text('error_code'),
    message: text('message').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('device_events_device_id_idx').on(table.deviceId),
    index('device_events_user_uid_idx').on(table.userUid),
    index('device_events_created_at_idx').on(table.createdAt),
  ],
);

// Test Catalog & Configurable Reference Ranges
export const testTypes = pgTable('test_types', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  testName: text('test_name').notNull(),
  category: text('category').notNull(), // 'blood' | 'physiological'
  portNumber: integer('port_number'),
  unit: text('unit').notNull(),
  secondaryUnit: text('secondary_unit'),
  availabilityStatus: text('availability_status').notNull(), // 'available' | 'device_required' | 'coming_soon' | 'unavailable'
  sensingMethod: text('sensing_method').notNull(),
  description: text('description').notNull(),
  instructions: jsonb('instructions').$type<string[]>().notNull(),
  referenceRangeConfig: jsonb('reference_range_config')
    .$type<ReferenceRangeConfig>()
    .notNull(),
  accentColor: text('accent_color').notNull().default('#2563EB'),
});

// 4. Test Sessions
export const testSessions = pgTable(
  'test_sessions',
  {
    id: serial('id').primaryKey(),
    sessionCode: text('session_code').notNull().unique(),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    patientRecordId: integer('patient_record_id').references(() => patients.id, {
      onDelete: 'set null',
    }),
    deviceId: integer('device_id').references(() => devices.id, {
      onDelete: 'set null',
    }),
    hospitalId: integer('hospital_id').references(() => hospitals.id, {
      onDelete: 'set null',
    }),
    operatorName: text('operator_name'),
    testMode: text('test_mode').notNull().default('simulated'), // 'simulated' | 'real' | 'manual' | 'raspberry_pi'
    sessionStatus: text('session_status').notNull().default('in_progress'), // 'in_progress' | 'completed' | 'failed' | 'cancelled'
    completionStatus: text('completion_status').notNull().default('incomplete'), // 'complete' | 'partial' | 'incomplete'
    queueStatus: text('queue_status').notNull().default('in_progress'), // 'queued' | 'in_progress' | 'awaiting_review' | 'completed' | 'flagged'
    visitType: text('visit_type').notNull().default('scheduled'), // 'scheduled' | 'walk_in'
    reviewedByUid: text('reviewed_by_uid'),
    reviewedAt: timestamp('reviewed_at'),
    selectedParameters: jsonb('selected_parameters').$type<string[]>().notNull().default([]),
    errorDetails: text('error_details'),
    startedAt: timestamp('started_at').defaultNow().notNull(),
    completedAt: timestamp('completed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('test_sessions_user_uid_idx').on(table.userUid),
    index('test_sessions_patient_id_idx').on(table.patientRecordId),
    index('test_sessions_hospital_id_idx').on(table.hospitalId),
    index('test_sessions_started_at_idx').on(table.startedAt),
    index('test_sessions_queue_status_idx').on(table.queueStatus),
  ],
);

// 10. Hema Strip DNA Profiles
export const stripProfiles = pgTable(
  'strip_profiles',
  {
    id: serial('id').primaryKey(),
    stripCode: text('strip_code').notNull().unique(),
    testSlug: text('test_slug').notNull(),
    manufacturer: text('manufacturer').notNull(),
    productModel: text('product_model').notNull(),
    sensingTechnology: text('sensing_technology').notNull(), // 'optical' | 'electrochemical' | 'photometric' | 'thermal_probe' | 'cuff_oscillometric'
    readerProtocol: text('reader_protocol').notNull(),
    calibrationProfileCode: text('calibration_profile_code').notNull(),
    requiredSampleType: text('required_sample_type').notNull(),
    compatibleReaderModels: jsonb('compatible_reader_models').$type<string[]>().notNull().default([]),
    compatibilityRestrictions: jsonb('compatibility_restrictions').$type<string[]>().notNull().default([]),
    supportedQcChecks: jsonb('supported_qc_checks').$type<string[]>().notNull().default([]),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('strip_profiles_test_slug_idx').on(table.testSlug)],
);

// 11. Strip Batches / Lots
export const stripBatches = pgTable(
  'strip_batches',
  {
    id: serial('id').primaryKey(),
    stripProfileId: integer('strip_profile_id')
      .notNull()
      .references(() => stripProfiles.id, { onDelete: 'cascade' }),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    hospitalId: integer('hospital_id').references(() => hospitals.id, {
      onDelete: 'set null',
    }),
    lotNumber: text('lot_number').notNull(),
    barcodePayload: text('barcode_payload'),
    expiryDate: timestamp('expiry_date').notNull(),
    qcStatus: text('qc_status').notNull().default('passed'), // 'passed' | 'pending' | 'failed'
    calibrationParameters: jsonb('calibration_parameters')
      .$type<{ slope?: number; offset?: number; lotFactor?: number; notes?: string }>()
      .notNull()
      .default({ slope: 1.0, offset: 0.0, lotFactor: 1.0 }),
    damageReported: boolean('damage_reported').default(false).notNull(),
    storageCondition: text('storage_condition'),
    usageCount: integer('usage_count').default(0).notNull(),
    maxUses: integer('max_uses').default(100).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('strip_batches_owner_uid_idx').on(table.ownerUid),
    index('strip_batches_hospital_id_idx').on(table.hospitalId),
    index('strip_batches_lot_number_idx').on(table.lotNumber),
  ],
);

// 5. Test Results (measurements)
export const measurements = pgTable(
  'measurements',
  {
    id: serial('id').primaryKey(),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    deviceId: integer('device_id').references(() => devices.id, {
      onDelete: 'set null',
    }),
    patientRecordId: integer('patient_record_id').references(() => patients.id, {
      onDelete: 'set null',
    }),
    sessionId: integer('session_id').references(() => testSessions.id, {
      onDelete: 'set null',
    }),
    hospitalId: integer('hospital_id').references(() => hospitals.id, {
      onDelete: 'set null',
    }),
    stripBatchId: integer('strip_batch_id').references(() => stripBatches.id, {
      onDelete: 'set null',
    }),
    testType: text('test_type').notNull(),
    testName: text('test_name').notNull(),
    measuredValue: doublePrecision('measured_value').notNull(),
    secondaryValue: doublePrecision('secondary_value'),
    unit: text('unit').notNull(),
    measuredAt: timestamp('measured_at').notNull(),
    status: text('status').notNull(), // 'normal' | 'borderline' | 'elevated' | 'low' | 'critical'
    dataSource: text('data_source').notNull(), // 'ble_device' | 'manual_entry' | 'simulated_device' | 'raspberry_pi_reader'
    isSimulated: boolean('is_simulated').default(false).notNull(),
    validationStatus: text('validation_status').notNull().default('validated'), // 'validated' | 'flagged' | 'pending_review'
    verificationStatus: text('verification_status').notNull().default('VERIFIED'), // 'VERIFIED' | 'FLAGGED' | 'PENDING_REVIEW' | 'REJECTED' | 'SIMULATED'
    fastingStatus: text('fasting_status'), // 'fasting' | 'post_meal' | 'random' | 'not_applicable'
    integrityEventId: integer('integrity_event_id'),
    referenceRangeSnapshot: jsonb('reference_range_snapshot').$type<ReferenceRangeConfig | null>(),
    idempotencyKey: text('idempotency_key').unique(),
    notes: text('notes'),
    rawPacketHex: text('raw_packet_hex'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('measurements_user_uid_idx').on(table.userUid),
    index('measurements_measured_at_idx').on(table.measuredAt),
    index('measurements_test_type_idx').on(table.testType),
    index('measurements_patient_id_idx').on(table.patientRecordId),
    index('measurements_session_id_idx').on(table.sessionId),
    index('measurements_hospital_id_idx').on(table.hospitalId),
  ],
);

// 6. Calibration Records
export const calibrationRecords = pgTable(
  'calibration_records',
  {
    id: serial('id').primaryKey(),
    calibrationCode: text('calibration_code').notNull().unique(),
    deviceId: integer('device_id')
      .notNull()
      .references(() => devices.id, { onDelete: 'cascade' }),
    hospitalId: integer('hospital_id').references(() => hospitals.id, {
      onDelete: 'set null',
    }),
    sensorChannel: text('sensor_channel').notNull(),
    calibrationDate: timestamp('calibration_date').defaultNow().notNull(),
    calibrationParameters: jsonb('calibration_parameters')
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    calibrationStatus: text('calibration_status').notNull().default('passed'), // 'passed' | 'pending' | 'failed' | 'expired'
    verifiedByUid: text('verified_by_uid').references(() => users.uid, {
      onDelete: 'set null',
    }),
    verifiedByName: text('verified_by_name'),
    nextDueDate: timestamp('next_due_date'),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('calibration_records_device_id_idx').on(table.deviceId),
    index('calibration_records_hospital_id_idx').on(table.hospitalId),
    index('calibration_records_status_idx').on(table.calibrationStatus),
  ],
);

// 7. Reports
export const reports = pgTable(
  'reports',
  {
    id: serial('id').primaryKey(),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    patientRecordId: integer('patient_record_id').references(() => patients.id, {
      onDelete: 'set null',
    }),
    sessionId: integer('session_id').references(() => testSessions.id, {
      onDelete: 'set null',
    }),
    hospitalId: integer('hospital_id').references(() => hospitals.id, {
      onDelete: 'set null',
    }),
    reportCode: text('report_code').notNull().unique(),
    title: text('title').notNull(),
    patientName: text('patient_name').notNull(),
    patientId: text('patient_id').notNull(),
    measurementIds: jsonb('measurement_ids').$type<number[]>().notNull(),
    includesSimulatedData: boolean('includes_simulated_data')
      .default(false)
      .notNull(),
    reportFileLocation: text('report_file_location'),
    verificationStatus: text('verification_status').notNull().default('verified'), // 'verified' | 'simulated_only' | 'draft'
    generatedByUid: text('generated_by_uid').references(() => users.uid, {
      onDelete: 'set null',
    }),
    generatedByName: text('generated_by_name'),
    summaryNotes: text('summary_notes'),
    deviceSnapshot: jsonb('device_snapshot').$type<{
      deviceName: string;
      deviceIdentifier: string;
      firmwareVersion?: string | null;
      isSimulated?: boolean;
    } | null>(),
    generatedAt: timestamp('generated_at').defaultNow().notNull(),
  },
  (table) => [
    index('reports_user_uid_idx').on(table.userUid),
    index('reports_patient_id_idx').on(table.patientRecordId),
    index('reports_hospital_id_idx').on(table.hospitalId),
  ],
);

// Notifications
export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    message: text('message').notNull(),
    category: text('category').notNull(), // 'measurement' | 'device' | 'report' | 'system'
    isRead: boolean('is_read').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('notifications_user_uid_idx').on(table.userUid)],
);

// 9. Audit Logs
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    actorRole: text('actor_role').notNull().default('consumer'),
    hospitalId: integer('hospital_id').references(() => hospitals.id, {
      onDelete: 'set null',
    }),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    ipAddress: text('ip_address'),
    details: jsonb('details').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('audit_logs_user_uid_idx').on(table.userUid),
    index('audit_logs_hospital_id_idx').on(table.hospitalId),
    index('audit_logs_created_at_idx').on(table.createdAt),
  ],
);

// 12. Diagnostic Integrity Verification Events (6-stage pipeline + controlled retesting)
export const diagnosticVerificationEvents = pgTable(
  'diagnostic_verification_events',
  {
    id: serial('id').primaryKey(),
    verificationCode: text('verification_code').notNull().unique(),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    hospitalId: integer('hospital_id').references(() => hospitals.id, {
      onDelete: 'set null',
    }),
    sessionId: integer('session_id').references(() => testSessions.id, {
      onDelete: 'set null',
    }),
    measurementId: integer('measurement_id').references(() => measurements.id, {
      onDelete: 'set null',
    }),
    deviceId: integer('device_id').references(() => devices.id, {
      onDelete: 'set null',
    }),
    stripBatchId: integer('strip_batch_id').references(() => stripBatches.id, {
      onDelete: 'set null',
    }),
    testSlug: text('test_slug').notNull(),
    dataSource: text('data_source').notNull(),
    isSimulated: boolean('is_simulated').default(false).notNull(),
    overallStatus: text('overall_status').notNull(), // 'VERIFIED' | 'FLAGGED' | 'PENDING_REVIEW' | 'REJECTED' | 'SIMULATED'
    stageSummary: jsonb('stage_summary').$type<Record<string, unknown>>().notNull(),
    failureReasons: jsonb('failure_reasons').$type<string[]>().notNull().default([]),
    retestOfEventId: integer('retest_of_event_id'),
    releasedToHistory: boolean('released_to_history').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('diag_verif_user_uid_idx').on(table.userUid),
    index('diag_verif_hospital_id_idx').on(table.hospitalId),
    index('diag_verif_measurement_id_idx').on(table.measurementId),
    index('diag_verif_created_at_idx').on(table.createdAt),
  ],
);

// 13. Hema Result Passports (SHA-256 tamper-evident provenance ledger)
export const resultPassports = pgTable(
  'result_passports',
  {
    id: serial('id').primaryKey(),
    passportCode: text('passport_code').notNull().unique(),
    measurementId: integer('measurement_id')
      .notNull()
      .unique()
      .references(() => measurements.id, { onDelete: 'cascade' }),
    verificationEventId: integer('verification_event_id').references(
      () => diagnosticVerificationEvents.id,
      { onDelete: 'set null' },
    ),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    patientRecordId: integer('patient_record_id').references(() => patients.id, {
      onDelete: 'set null',
    }),
    hospitalId: integer('hospital_id').references(() => hospitals.id, {
      onDelete: 'set null',
    }),
    deviceId: integer('device_id').references(() => devices.id, {
      onDelete: 'set null',
    }),
    stripBatchId: integer('strip_batch_id').references(() => stripBatches.id, {
      onDelete: 'set null',
    }),
    calibrationRecordId: integer('calibration_record_id').references(
      () => calibrationRecords.id,
      { onDelete: 'set null' },
    ),
    verificationStatus: text('verification_status').notNull(), // 'VERIFIED' | 'FLAGGED' | 'PENDING_REVIEW' | 'REJECTED' | 'SIMULATED'
    sha256Digest: text('sha256_digest').notNull(),
    previousDigest: text('previous_digest'),
    passportPayload: jsonb('passport_payload').$type<Record<string, unknown>>().notNull(),
    releasedAt: timestamp('released_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('result_passports_user_uid_idx').on(table.userUid),
    index('result_passports_hospital_id_idx').on(table.hospitalId),
    index('result_passports_patient_id_idx').on(table.patientRecordId),
  ],
);

// 14. Device Health Telemetry & Maintenance Records
export const deviceHealthTelemetry = pgTable(
  'device_health_telemetry',
  {
    id: serial('id').primaryKey(),
    deviceId: integer('device_id')
      .notNull()
      .references(() => devices.id, { onDelete: 'cascade' }),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    hospitalId: integer('hospital_id').references(() => hospitals.id, {
      onDelete: 'set null',
    }),
    recordType: text('record_type').notNull(), // 'telemetry' | 'maintenance' | 'qc_failure' | 'firmware'
    telemetrySource: text('telemetry_source').notNull().default('measured'), // 'measured' | 'simulated'
    batteryPct: doublePrecision('battery_pct'),
    temperatureC: doublePrecision('temperature_c'),
    signalStabilityPct: doublePrecision('signal_stability_pct'),
    driftIndicator: text('drift_indicator'),
    summary: text('summary').notNull(),
    details: jsonb('details').$type<Record<string, unknown>>(),
    recordedAt: timestamp('recorded_at').defaultNow().notNull(),
  },
  (table) => [
    index('device_telemetry_device_id_idx').on(table.deviceId),
    index('device_telemetry_hospital_id_idx').on(table.hospitalId),
    index('device_telemetry_recorded_at_idx').on(table.recordedAt),
  ],
);

// 15. Clinical Bridge Annotations & Follow-Up Recommendations
export const clinicalAnnotations = pgTable(
  'clinical_annotations',
  {
    id: serial('id').primaryKey(),
    patientRecordId: integer('patient_record_id')
      .notNull()
      .references(() => patients.id, { onDelete: 'cascade' }),
    measurementId: integer('measurement_id').references(() => measurements.id, {
      onDelete: 'set null',
    }),
    reportId: integer('report_id').references(() => reports.id, {
      onDelete: 'set null',
    }),
    authorUid: text('author_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    authorName: text('author_name'),
    hospitalId: integer('hospital_id').references(() => hospitals.id, {
      onDelete: 'set null',
    }),
    noteType: text('note_type').notNull().default('clinician_note'), // 'clinician_note' | 'followup' | 'quality_review' | 'abdm_metadata'
    content: text('content').notNull(),
    followupDate: timestamp('followup_date'),
    reviewStatus: text('review_status').notNull().default('open'), // 'open' | 'acknowledged' | 'completed'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('clinical_ann_patient_id_idx').on(table.patientRecordId),
    index('clinical_ann_hospital_id_idx').on(table.hospitalId),
  ],
);

// 16. Opaque Patient QR Tokens (Zero PII embedded; resolves via authenticated server verification)
export const patientQrTokens = pgTable(
  'patient_qr_tokens',
  {
    id: serial('id').primaryKey(),
    token: text('token').notNull().unique(),
    patientRecordId: integer('patient_record_id').references(() => patients.id, {
      onDelete: 'cascade',
    }),
    userUid: text('user_uid').references(() => users.uid, {
      onDelete: 'cascade',
    }),
    hospitalId: integer('hospital_id').references(() => hospitals.id, {
      onDelete: 'set null',
    }),
    status: text('status').notNull().default('active'), // 'active' | 'revoked' | 'expired'
    expiresAt: timestamp('expires_at').notNull(),
    lastScannedAt: timestamp('last_scanned_at'),
    lastScannedByUid: text('last_scanned_by_uid'),
    scanCount: integer('scan_count').default(0).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('patient_qr_tokens_user_uid_idx').on(table.userUid),
    index('patient_qr_tokens_patient_id_idx').on(table.patientRecordId),
    index('patient_qr_tokens_status_idx').on(table.status),
  ],
);

// 17. Consent-Based Patient Record Shares (Patients grant/revoke facility or clinician access)
export const patientFacilityLinks = pgTable(
  'patient_facility_links',
  {
    id: serial('id').primaryKey(),
    patientRecordId: integer('patient_record_id').references(() => patients.id, {
      onDelete: 'cascade',
    }),
    patientUid: text('patient_uid').references(() => users.uid, {
      onDelete: 'cascade',
    }),
    facilityId: integer('facility_id').references(() => hospitals.id, {
      onDelete: 'cascade',
    }),
    recipientEmail: text('recipient_email'),
    accessScope: text('access_scope').notNull().default('full_diagnostic'), // 'full_diagnostic' | 'reports_only'
    consentStatus: text('consent_status').notNull().default('active'), // 'active' | 'revoked'
    grantedByUid: text('granted_by_uid').notNull(),
    expiresAt: timestamp('expires_at'),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('patient_facility_links_patient_uid_idx').on(table.patientUid),
    index('patient_facility_links_facility_id_idx').on(table.facilityId),
    index('patient_facility_links_patient_rec_idx').on(table.patientRecordId),
  ],
);

// 18. Facility Consumables / Diagnostic Inventory (Small Medical Centres & Hospital Labs)
export const facilityConsumables = pgTable(
  'facility_consumables',
  {
    id: serial('id').primaryKey(),
    hospitalId: integer('hospital_id').references(() => hospitals.id, {
      onDelete: 'cascade',
    }),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    itemName: text('item_name').notNull(),
    category: text('category').notNull().default('reagent_strip'), // 'reagent_strip' | 'lancet' | 'cuvette' | 'swab' | 'ppe' | 'other'
    stripProfileId: integer('strip_profile_id').references(() => stripProfiles.id, {
      onDelete: 'set null',
    }),
    lotNumber: text('lot_number'),
    quantityOnHand: integer('quantity_on_hand').default(0).notNull(),
    reorderLevel: integer('reorder_level').default(10).notNull(),
    unit: text('unit').notNull().default('units'),
    expiryDate: timestamp('expiry_date'),
    notes: text('notes'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('facility_consumables_hospital_id_idx').on(table.hospitalId),
    index('facility_consumables_owner_uid_idx').on(table.ownerUid),
  ],
);

// Relational Definitions
export const hospitalsRelations = relations(hospitals, ({ many }) => ({
  users: many(users),
  patients: many(patients),
  devices: many(devices),
  testSessions: many(testSessions),
  measurements: many(measurements),
  reports: many(reports),
  calibrationRecords: many(calibrationRecords),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  hospital: one(hospitals, {
    fields: [users.hospitalId],
    references: [hospitals.id],
  }),
  patients: many(patients),
  devices: many(devices),
  testSessions: many(testSessions),
  measurements: many(measurements),
  reports: many(reports),
  notifications: many(notifications),
  auditLogs: many(auditLogs),
}));

export const patientsRelations = relations(patients, ({ one, many }) => ({
  owner: one(users, {
    fields: [patients.ownerUid],
    references: [users.uid],
  }),
  hospital: one(hospitals, {
    fields: [patients.hospitalId],
    references: [hospitals.id],
  }),
  testSessions: many(testSessions),
  measurements: many(measurements),
  reports: many(reports),
}));

export const devicesRelations = relations(devices, ({ one, many }) => ({
  owner: one(users, {
    fields: [devices.ownerUid],
    references: [users.uid],
  }),
  hospital: one(hospitals, {
    fields: [devices.hospitalId],
    references: [hospitals.id],
  }),
  events: many(deviceEvents),
  calibrationRecords: many(calibrationRecords),
  testSessions: many(testSessions),
  measurements: many(measurements),
}));

export const deviceEventsRelations = relations(deviceEvents, ({ one }) => ({
  device: one(devices, {
    fields: [deviceEvents.deviceId],
    references: [devices.id],
  }),
  user: one(users, {
    fields: [deviceEvents.userUid],
    references: [users.uid],
  }),
}));

export const testSessionsRelations = relations(testSessions, ({ one, many }) => ({
  user: one(users, {
    fields: [testSessions.userUid],
    references: [users.uid],
  }),
  patient: one(patients, {
    fields: [testSessions.patientRecordId],
    references: [patients.id],
  }),
  device: one(devices, {
    fields: [testSessions.deviceId],
    references: [devices.id],
  }),
  hospital: one(hospitals, {
    fields: [testSessions.hospitalId],
    references: [hospitals.id],
  }),
  measurements: many(measurements),
  reports: many(reports),
}));

export const measurementsRelations = relations(measurements, ({ one }) => ({
  user: one(users, {
    fields: [measurements.userUid],
    references: [users.uid],
  }),
  device: one(devices, {
    fields: [measurements.deviceId],
    references: [devices.id],
  }),
  patient: one(patients, {
    fields: [measurements.patientRecordId],
    references: [patients.id],
  }),
  session: one(testSessions, {
    fields: [measurements.sessionId],
    references: [testSessions.id],
  }),
  hospital: one(hospitals, {
    fields: [measurements.hospitalId],
    references: [hospitals.id],
  }),
}));

export const calibrationRecordsRelations = relations(
  calibrationRecords,
  ({ one }) => ({
    device: one(devices, {
      fields: [calibrationRecords.deviceId],
      references: [devices.id],
    }),
    hospital: one(hospitals, {
      fields: [calibrationRecords.hospitalId],
      references: [hospitals.id],
    }),
    verifiedBy: one(users, {
      fields: [calibrationRecords.verifiedByUid],
      references: [users.uid],
    }),
  }),
);

export const reportsRelations = relations(reports, ({ one }) => ({
  user: one(users, {
    fields: [reports.userUid],
    references: [users.uid],
  }),
  patient: one(patients, {
    fields: [reports.patientRecordId],
    references: [patients.id],
  }),
  session: one(testSessions, {
    fields: [reports.sessionId],
    references: [testSessions.id],
  }),
  hospital: one(hospitals, {
    fields: [reports.hospitalId],
    references: [hospitals.id],
  }),
}));

export const notificationsRelations = relations(notifications, ({ one }) => ({
  user: one(users, {
    fields: [notifications.userUid],
    references: [users.uid],
  }),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  user: one(users, {
    fields: [auditLogs.userUid],
    references: [users.uid],
  }),
  hospital: one(hospitals, {
    fields: [auditLogs.hospitalId],
    references: [hospitals.id],
  }),
}));
