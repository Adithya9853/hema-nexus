CREATE TABLE "clinical_annotations" (
	"id" serial PRIMARY KEY NOT NULL,
	"patient_record_id" integer NOT NULL,
	"measurement_id" integer,
	"report_id" integer,
	"author_uid" text NOT NULL,
	"author_name" text,
	"hospital_id" integer,
	"note_type" text DEFAULT 'clinician_note' NOT NULL,
	"content" text NOT NULL,
	"followup_date" timestamp,
	"review_status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "device_health_telemetry" (
	"id" serial PRIMARY KEY NOT NULL,
	"device_id" integer NOT NULL,
	"user_uid" text NOT NULL,
	"hospital_id" integer,
	"record_type" text NOT NULL,
	"telemetry_source" text DEFAULT 'measured' NOT NULL,
	"battery_pct" double precision,
	"temperature_c" double precision,
	"signal_stability_pct" double precision,
	"drift_indicator" text,
	"summary" text NOT NULL,
	"details" jsonb,
	"recorded_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "diagnostic_verification_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"verification_code" text NOT NULL,
	"user_uid" text NOT NULL,
	"hospital_id" integer,
	"session_id" integer,
	"measurement_id" integer,
	"device_id" integer,
	"strip_batch_id" integer,
	"test_slug" text NOT NULL,
	"data_source" text NOT NULL,
	"is_simulated" boolean DEFAULT false NOT NULL,
	"overall_status" text NOT NULL,
	"stage_summary" jsonb NOT NULL,
	"failure_reasons" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"retest_of_event_id" integer,
	"released_to_history" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "diagnostic_verification_events_verification_code_unique" UNIQUE("verification_code")
);
--> statement-breakpoint
CREATE TABLE "facility_consumables" (
	"id" serial PRIMARY KEY NOT NULL,
	"hospital_id" integer,
	"owner_uid" text NOT NULL,
	"item_name" text NOT NULL,
	"category" text DEFAULT 'reagent_strip' NOT NULL,
	"strip_profile_id" integer,
	"lot_number" text,
	"quantity_on_hand" integer DEFAULT 0 NOT NULL,
	"reorder_level" integer DEFAULT 10 NOT NULL,
	"unit" text DEFAULT 'units' NOT NULL,
	"expiry_date" timestamp,
	"notes" text,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "patient_facility_links" (
	"id" serial PRIMARY KEY NOT NULL,
	"patient_record_id" integer,
	"patient_uid" text,
	"facility_id" integer,
	"recipient_email" text,
	"access_scope" text DEFAULT 'full_diagnostic' NOT NULL,
	"consent_status" text DEFAULT 'active' NOT NULL,
	"granted_by_uid" text NOT NULL,
	"expires_at" timestamp,
	"notes" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "patient_qr_tokens" (
	"id" serial PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"patient_record_id" integer,
	"user_uid" text,
	"hospital_id" integer,
	"status" text DEFAULT 'active' NOT NULL,
	"expires_at" timestamp NOT NULL,
	"last_scanned_at" timestamp,
	"last_scanned_by_uid" text,
	"scan_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "patient_qr_tokens_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "result_passports" (
	"id" serial PRIMARY KEY NOT NULL,
	"passport_code" text NOT NULL,
	"measurement_id" integer NOT NULL,
	"verification_event_id" integer,
	"user_uid" text NOT NULL,
	"patient_record_id" integer,
	"hospital_id" integer,
	"device_id" integer,
	"strip_batch_id" integer,
	"calibration_record_id" integer,
	"verification_status" text NOT NULL,
	"sha256_digest" text NOT NULL,
	"previous_digest" text,
	"passport_payload" jsonb NOT NULL,
	"released_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "result_passports_passport_code_unique" UNIQUE("passport_code"),
	CONSTRAINT "result_passports_measurement_id_unique" UNIQUE("measurement_id")
);
--> statement-breakpoint
CREATE TABLE "strip_batches" (
	"id" serial PRIMARY KEY NOT NULL,
	"strip_profile_id" integer NOT NULL,
	"owner_uid" text NOT NULL,
	"hospital_id" integer,
	"lot_number" text NOT NULL,
	"barcode_payload" text,
	"expiry_date" timestamp NOT NULL,
	"qc_status" text DEFAULT 'passed' NOT NULL,
	"calibration_parameters" jsonb DEFAULT '{"slope":1,"offset":0,"lotFactor":1}'::jsonb NOT NULL,
	"damage_reported" boolean DEFAULT false NOT NULL,
	"storage_condition" text,
	"usage_count" integer DEFAULT 0 NOT NULL,
	"max_uses" integer DEFAULT 100 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "strip_profiles" (
	"id" serial PRIMARY KEY NOT NULL,
	"strip_code" text NOT NULL,
	"test_slug" text NOT NULL,
	"manufacturer" text NOT NULL,
	"product_model" text NOT NULL,
	"sensing_technology" text NOT NULL,
	"reader_protocol" text NOT NULL,
	"calibration_profile_code" text NOT NULL,
	"required_sample_type" text NOT NULL,
	"compatible_reader_models" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"compatibility_restrictions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"supported_qc_checks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "strip_profiles_strip_code_unique" UNIQUE("strip_code")
);
--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "transport_type" text DEFAULT 'ble' NOT NULL;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "gateway_endpoint" text;--> statement-breakpoint
ALTER TABLE "hospitals" ADD COLUMN "facility_type" text DEFAULT 'hospital' NOT NULL;--> statement-breakpoint
ALTER TABLE "hospitals" ADD COLUMN "authorized_test_slugs" jsonb;--> statement-breakpoint
ALTER TABLE "hospitals" ADD COLUMN "staff_qualification_verified" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "hospitals" ADD COLUMN "facility_notes" text;--> statement-breakpoint
ALTER TABLE "measurements" ADD COLUMN "strip_batch_id" integer;--> statement-breakpoint
ALTER TABLE "measurements" ADD COLUMN "verification_status" text DEFAULT 'VERIFIED' NOT NULL;--> statement-breakpoint
ALTER TABLE "measurements" ADD COLUMN "fasting_status" text;--> statement-breakpoint
ALTER TABLE "measurements" ADD COLUMN "integrity_event_id" integer;--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "abha_ready_ref" text;--> statement-breakpoint
ALTER TABLE "test_sessions" ADD COLUMN "queue_status" text DEFAULT 'in_progress' NOT NULL;--> statement-breakpoint
ALTER TABLE "test_sessions" ADD COLUMN "visit_type" text DEFAULT 'scheduled' NOT NULL;--> statement-breakpoint
ALTER TABLE "test_sessions" ADD COLUMN "reviewed_by_uid" text;--> statement-breakpoint
ALTER TABLE "test_sessions" ADD COLUMN "reviewed_at" timestamp;--> statement-breakpoint
ALTER TABLE "clinical_annotations" ADD CONSTRAINT "clinical_annotations_patient_record_id_patients_id_fk" FOREIGN KEY ("patient_record_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_annotations" ADD CONSTRAINT "clinical_annotations_measurement_id_measurements_id_fk" FOREIGN KEY ("measurement_id") REFERENCES "public"."measurements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_annotations" ADD CONSTRAINT "clinical_annotations_report_id_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."reports"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_annotations" ADD CONSTRAINT "clinical_annotations_author_uid_users_uid_fk" FOREIGN KEY ("author_uid") REFERENCES "public"."users"("uid") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_annotations" ADD CONSTRAINT "clinical_annotations_hospital_id_hospitals_id_fk" FOREIGN KEY ("hospital_id") REFERENCES "public"."hospitals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "device_health_telemetry" ADD CONSTRAINT "device_health_telemetry_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "device_health_telemetry" ADD CONSTRAINT "device_health_telemetry_user_uid_users_uid_fk" FOREIGN KEY ("user_uid") REFERENCES "public"."users"("uid") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "device_health_telemetry" ADD CONSTRAINT "device_health_telemetry_hospital_id_hospitals_id_fk" FOREIGN KEY ("hospital_id") REFERENCES "public"."hospitals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagnostic_verification_events" ADD CONSTRAINT "diagnostic_verification_events_user_uid_users_uid_fk" FOREIGN KEY ("user_uid") REFERENCES "public"."users"("uid") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagnostic_verification_events" ADD CONSTRAINT "diagnostic_verification_events_hospital_id_hospitals_id_fk" FOREIGN KEY ("hospital_id") REFERENCES "public"."hospitals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagnostic_verification_events" ADD CONSTRAINT "diagnostic_verification_events_session_id_test_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."test_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagnostic_verification_events" ADD CONSTRAINT "diagnostic_verification_events_measurement_id_measurements_id_fk" FOREIGN KEY ("measurement_id") REFERENCES "public"."measurements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagnostic_verification_events" ADD CONSTRAINT "diagnostic_verification_events_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagnostic_verification_events" ADD CONSTRAINT "diagnostic_verification_events_strip_batch_id_strip_batches_id_fk" FOREIGN KEY ("strip_batch_id") REFERENCES "public"."strip_batches"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "facility_consumables" ADD CONSTRAINT "facility_consumables_hospital_id_hospitals_id_fk" FOREIGN KEY ("hospital_id") REFERENCES "public"."hospitals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "facility_consumables" ADD CONSTRAINT "facility_consumables_owner_uid_users_uid_fk" FOREIGN KEY ("owner_uid") REFERENCES "public"."users"("uid") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "facility_consumables" ADD CONSTRAINT "facility_consumables_strip_profile_id_strip_profiles_id_fk" FOREIGN KEY ("strip_profile_id") REFERENCES "public"."strip_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_facility_links" ADD CONSTRAINT "patient_facility_links_patient_record_id_patients_id_fk" FOREIGN KEY ("patient_record_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_facility_links" ADD CONSTRAINT "patient_facility_links_patient_uid_users_uid_fk" FOREIGN KEY ("patient_uid") REFERENCES "public"."users"("uid") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_facility_links" ADD CONSTRAINT "patient_facility_links_facility_id_hospitals_id_fk" FOREIGN KEY ("facility_id") REFERENCES "public"."hospitals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_qr_tokens" ADD CONSTRAINT "patient_qr_tokens_patient_record_id_patients_id_fk" FOREIGN KEY ("patient_record_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_qr_tokens" ADD CONSTRAINT "patient_qr_tokens_user_uid_users_uid_fk" FOREIGN KEY ("user_uid") REFERENCES "public"."users"("uid") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_qr_tokens" ADD CONSTRAINT "patient_qr_tokens_hospital_id_hospitals_id_fk" FOREIGN KEY ("hospital_id") REFERENCES "public"."hospitals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "result_passports" ADD CONSTRAINT "result_passports_measurement_id_measurements_id_fk" FOREIGN KEY ("measurement_id") REFERENCES "public"."measurements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "result_passports" ADD CONSTRAINT "result_passports_verification_event_id_diagnostic_verification_events_id_fk" FOREIGN KEY ("verification_event_id") REFERENCES "public"."diagnostic_verification_events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "result_passports" ADD CONSTRAINT "result_passports_user_uid_users_uid_fk" FOREIGN KEY ("user_uid") REFERENCES "public"."users"("uid") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "result_passports" ADD CONSTRAINT "result_passports_patient_record_id_patients_id_fk" FOREIGN KEY ("patient_record_id") REFERENCES "public"."patients"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "result_passports" ADD CONSTRAINT "result_passports_hospital_id_hospitals_id_fk" FOREIGN KEY ("hospital_id") REFERENCES "public"."hospitals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "result_passports" ADD CONSTRAINT "result_passports_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "result_passports" ADD CONSTRAINT "result_passports_strip_batch_id_strip_batches_id_fk" FOREIGN KEY ("strip_batch_id") REFERENCES "public"."strip_batches"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "result_passports" ADD CONSTRAINT "result_passports_calibration_record_id_calibration_records_id_fk" FOREIGN KEY ("calibration_record_id") REFERENCES "public"."calibration_records"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strip_batches" ADD CONSTRAINT "strip_batches_strip_profile_id_strip_profiles_id_fk" FOREIGN KEY ("strip_profile_id") REFERENCES "public"."strip_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strip_batches" ADD CONSTRAINT "strip_batches_owner_uid_users_uid_fk" FOREIGN KEY ("owner_uid") REFERENCES "public"."users"("uid") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strip_batches" ADD CONSTRAINT "strip_batches_hospital_id_hospitals_id_fk" FOREIGN KEY ("hospital_id") REFERENCES "public"."hospitals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "clinical_ann_patient_id_idx" ON "clinical_annotations" USING btree ("patient_record_id");--> statement-breakpoint
CREATE INDEX "clinical_ann_hospital_id_idx" ON "clinical_annotations" USING btree ("hospital_id");--> statement-breakpoint
CREATE INDEX "device_telemetry_device_id_idx" ON "device_health_telemetry" USING btree ("device_id");--> statement-breakpoint
CREATE INDEX "device_telemetry_hospital_id_idx" ON "device_health_telemetry" USING btree ("hospital_id");--> statement-breakpoint
CREATE INDEX "device_telemetry_recorded_at_idx" ON "device_health_telemetry" USING btree ("recorded_at");--> statement-breakpoint
CREATE INDEX "diag_verif_user_uid_idx" ON "diagnostic_verification_events" USING btree ("user_uid");--> statement-breakpoint
CREATE INDEX "diag_verif_hospital_id_idx" ON "diagnostic_verification_events" USING btree ("hospital_id");--> statement-breakpoint
CREATE INDEX "diag_verif_measurement_id_idx" ON "diagnostic_verification_events" USING btree ("measurement_id");--> statement-breakpoint
CREATE INDEX "diag_verif_created_at_idx" ON "diagnostic_verification_events" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "facility_consumables_hospital_id_idx" ON "facility_consumables" USING btree ("hospital_id");--> statement-breakpoint
CREATE INDEX "facility_consumables_owner_uid_idx" ON "facility_consumables" USING btree ("owner_uid");--> statement-breakpoint
CREATE INDEX "patient_facility_links_patient_uid_idx" ON "patient_facility_links" USING btree ("patient_uid");--> statement-breakpoint
CREATE INDEX "patient_facility_links_facility_id_idx" ON "patient_facility_links" USING btree ("facility_id");--> statement-breakpoint
CREATE INDEX "patient_facility_links_patient_rec_idx" ON "patient_facility_links" USING btree ("patient_record_id");--> statement-breakpoint
CREATE INDEX "patient_qr_tokens_user_uid_idx" ON "patient_qr_tokens" USING btree ("user_uid");--> statement-breakpoint
CREATE INDEX "patient_qr_tokens_patient_id_idx" ON "patient_qr_tokens" USING btree ("patient_record_id");--> statement-breakpoint
CREATE INDEX "patient_qr_tokens_status_idx" ON "patient_qr_tokens" USING btree ("status");--> statement-breakpoint
CREATE INDEX "result_passports_user_uid_idx" ON "result_passports" USING btree ("user_uid");--> statement-breakpoint
CREATE INDEX "result_passports_hospital_id_idx" ON "result_passports" USING btree ("hospital_id");--> statement-breakpoint
CREATE INDEX "result_passports_patient_id_idx" ON "result_passports" USING btree ("patient_record_id");--> statement-breakpoint
CREATE INDEX "strip_batches_owner_uid_idx" ON "strip_batches" USING btree ("owner_uid");--> statement-breakpoint
CREATE INDEX "strip_batches_hospital_id_idx" ON "strip_batches" USING btree ("hospital_id");--> statement-breakpoint
CREATE INDEX "strip_batches_lot_number_idx" ON "strip_batches" USING btree ("lot_number");--> statement-breakpoint
CREATE INDEX "strip_profiles_test_slug_idx" ON "strip_profiles" USING btree ("test_slug");--> statement-breakpoint
ALTER TABLE "measurements" ADD CONSTRAINT "measurements_strip_batch_id_strip_batches_id_fk" FOREIGN KEY ("strip_batch_id") REFERENCES "public"."strip_batches"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "hospitals_facility_type_idx" ON "hospitals" USING btree ("facility_type");--> statement-breakpoint
CREATE INDEX "test_sessions_queue_status_idx" ON "test_sessions" USING btree ("queue_status");