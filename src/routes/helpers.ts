import crypto from 'node:crypto';
import type { Request } from 'express';
import { and, eq, or, type SQL } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  hospitals,
  patientFacilityLinks,
  patients,
} from '../db/schema.ts';
import type { PublicDbUser } from '../db/users.ts';
import {
  canAccessResearchAnalytics,
  canEditReferenceRanges,
  canManageFacilityStaff,
  canReviewClinicalResults,
  isAnyStaffRole,
  isHospitalStaffRole,
  isPatientRole,
  isSmallMedicalRole,
} from '../utils/rbac.ts';

export {
  canAccessResearchAnalytics,
  canEditReferenceRanges,
  canManageFacilityStaff,
  canReviewClinicalResults,
  isAnyStaffRole,
  isHospitalStaffRole,
  isPatientRole,
  isSmallMedicalRole,
};

export function sanitizeText(value: unknown, maxLen = 200): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.replace(/\0/g, '').trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

export function getClientIp(req: Request): string | null {
  if (req.ip) return req.ip.slice(0, 64);
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim().slice(0, 64);
  }
  return null;
}

export function isStaffRole(role: string | undefined | null): boolean {
  return isAnyStaffRole(role);
}

/**
 * Enforces patient-level and facility-level isolation:
 * - Patients/Consumers see only records owned by their UID.
 * - Hospital & Diagnostic Centre staff see records owned by their UID
 *   OR scoped to their assigned hospitalId (never another facility's data).
 */
export function buildUserOrHospitalScope(
  uidColumn: any,
  hospitalIdColumn: any,
  user: PublicDbUser,
): SQL {
  if (isAnyStaffRole(user.role) && user.hospitalId) {
    return or(
      eq(uidColumn, user.uid),
      eq(hospitalIdColumn, user.hospitalId),
    ) as SQL;
  }
  return eq(uidColumn, user.uid);
}

export function canAccessScopedRecord(
  record: { ownerUid?: string; userUid?: string; hospitalId?: number | null },
  user: PublicDbUser,
): boolean {
  if (user.role === 'admin') return true;
  const owner = record.ownerUid ?? record.userUid;
  if (owner && owner === user.uid) return true;
  if (
    isAnyStaffRole(user.role) &&
    user.hospitalId &&
    record.hospitalId === user.hospitalId
  ) {
    return true;
  }
  return false;
}

/**
 * Checks whether a user can read a patient's record via direct ownership,
 * same facility assignment, patient email match (for Patient Dashboard read-only view),
 * or an active non-expired consent share link in patient_facility_links.
 */
export async function canAccessPatientRecord(
  patient: typeof patients.$inferSelect,
  user: PublicDbUser,
): Promise<{ allowed: boolean; readOnly: boolean }> {
  if (canAccessScopedRecord(patient, user)) {
    const readOnly =
      isPatientRole(user.role) && patient.hospitalId !== null;
    return { allowed: true, readOnly };
  }

  // Patient viewing their own facility-registered record (matched strictly by verified email)
  if (
    isPatientRole(user.role) &&
    patient.email &&
    patient.email.trim().toLowerCase() === user.email.trim().toLowerCase()
  ) {
    return { allowed: true, readOnly: true };
  }

  // Staff / Facility checking active consent grant
  if (isAnyStaffRole(user.role)) {
    const shareRows = await db
      .select()
      .from(patientFacilityLinks)
      .where(
        and(
          eq(patientFacilityLinks.patientRecordId, patient.id),
          eq(patientFacilityLinks.consentStatus, 'active'),
        ),
      );
    const now = Date.now();
    const matched = shareRows.find((link) => {
      if (link.expiresAt && new Date(link.expiresAt).getTime() < now) {
        return false;
      }
      if (user.hospitalId && link.facilityId === user.hospitalId) return true;
      if (
        link.recipientEmail &&
        link.recipientEmail.trim().toLowerCase() ===
          user.email.trim().toLowerCase()
      ) {
        return true;
      }
      return false;
    });
    if (matched) {
      return {
        allowed: true,
        readOnly: matched.accessScope === 'reports_only',
      };
    }
  }

  return { allowed: false, readOnly: true };
}

export async function ensureFacilityAllowsTestSlug(
  hospitalId: number | null | undefined,
  testSlug: string,
): Promise<{ allowed: boolean; reason?: string; facilityType?: string }> {
  if (!hospitalId) return { allowed: true };
  const [facility] = await db
    .select({
      facilityType: hospitals.facilityType,
      authorizedTestSlugs: hospitals.authorizedTestSlugs,
      staffQualificationVerified: hospitals.staffQualificationVerified,
      name: hospitals.name,
    })
    .from(hospitals)
    .where(eq(hospitals.id, hospitalId))
    .limit(1);

  if (!facility) return { allowed: true };
  if (!facility.staffQualificationVerified) {
    return {
      allowed: false,
      facilityType: facility.facilityType,
      reason: `${facility.name} diagnostic authorization is pending staff qualification verification.`,
    };
  }
  if (
    Array.isArray(facility.authorizedTestSlugs) &&
    facility.authorizedTestSlugs.length > 0 &&
    !facility.authorizedTestSlugs.includes(testSlug)
  ) {
    return {
      allowed: false,
      facilityType: facility.facilityType,
      reason: `Diagnostic test "${testSlug}" is not enabled in ${facility.name}'s authorized test scope.`,
    };
  }
  return { allowed: true, facilityType: facility.facilityType };
}

export async function appendAuditLog(params: {
  userUid: string;
  actorRole?: string;
  hospitalId?: number | null;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  ipAddress?: string | null;
  details?: Record<string, unknown>;
}) {
  try {
    await db.insert(auditLogs).values({
      userUid: params.userUid,
      actorRole: params.actorRole || 'patient',
      hospitalId: params.hospitalId ?? null,
      action: params.action,
      entityType: params.entityType,
      entityId:
        params.entityId !== undefined && params.entityId !== null
          ? String(params.entityId)
          : null,
      ipAddress: params.ipAddress ?? null,
      details: params.details || null,
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}

export function uniqueCode(prefix: string): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${datePart}-${rand}`;
}

export function andAll(conditions: (SQL | undefined)[]): SQL | undefined {
  const valid = conditions.filter((c): c is SQL => Boolean(c));
  if (valid.length === 0) return undefined;
  return valid.length === 1 ? valid[0] : and(...valid);
}
