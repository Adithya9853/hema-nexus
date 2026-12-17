import type { FacilityType, UserRole } from '../types/hema.ts';

export type DashboardWorkspace = 'hospital' | 'patient' | 'small_medical';

export const PATIENT_ROLES: readonly UserRole[] = ['consumer', 'patient'];

export const HOSPITAL_STAFF_ROLES: readonly UserRole[] = [
  'hospital_admin',
  'doctor',
  'nurse',
  'lab_technician',
  'hospital_operator',
  'clinician',
];

export const SMALL_MEDICAL_ROLES: readonly UserRole[] = [
  'medical_centre_admin',
  'diagnostic_operator',
];

export const ALL_VALID_ROLES: readonly UserRole[] = [
  'consumer',
  'patient',
  'hospital_admin',
  'doctor',
  'nurse',
  'lab_technician',
  'hospital_operator',
  'clinician',
  'medical_centre_admin',
  'diagnostic_operator',
  'admin',
];

export const FACILITY_MANAGED_ROLES: Record<FacilityType, UserRole[]> = {
  hospital: ['hospital_admin', 'doctor', 'nurse', 'lab_technician', 'hospital_operator', 'clinician'],
  small_medical_centre: ['medical_centre_admin', 'diagnostic_operator'],
  diagnostic_centre: ['medical_centre_admin', 'diagnostic_operator', 'lab_technician'],
};

export function isPatientRole(role?: string | null): boolean {
  return role === 'consumer' || role === 'patient';
}

export function isHospitalStaffRole(role?: string | null): boolean {
  return Boolean(role && HOSPITAL_STAFF_ROLES.includes(role as UserRole));
}

export function isSmallMedicalRole(role?: string | null): boolean {
  return Boolean(role && SMALL_MEDICAL_ROLES.includes(role as UserRole));
}

export function isAnyStaffRole(role?: string | null): boolean {
  return (
    role === 'admin' ||
    isHospitalStaffRole(role) ||
    isSmallMedicalRole(role)
  );
}

export function canManageFacilityStaff(role?: string | null): boolean {
  return (
    role === 'admin' ||
    role === 'hospital_admin' ||
    role === 'medical_centre_admin'
  );
}

export function canReviewClinicalResults(role?: string | null): boolean {
  return (
    role === 'admin' ||
    role === 'hospital_admin' ||
    role === 'doctor' ||
    role === 'clinician' ||
    role === 'medical_centre_admin'
  );
}

export function canEditReferenceRanges(role?: string | null): boolean {
  return role === 'admin' || role === 'clinician' || role === 'doctor';
}

export function canAccessResearchAnalytics(role?: string | null): boolean {
  return (
    role === 'admin' ||
    isHospitalStaffRole(role) ||
    role === 'medical_centre_admin'
  );
}

export function resolveDashboardWorkspace(
  role?: string | null,
  facilityType?: string | null,
): DashboardWorkspace {
  if (isSmallMedicalRole(role)) return 'small_medical';
  if (isHospitalStaffRole(role)) {
    if (
      facilityType === 'small_medical_centre' ||
      facilityType === 'diagnostic_centre'
    ) {
      return 'small_medical';
    }
    return 'hospital';
  }
  if (role === 'admin') {
    if (
      facilityType === 'small_medical_centre' ||
      facilityType === 'diagnostic_centre'
    ) {
      return 'small_medical';
    }
    return 'hospital';
  }
  return 'patient';
}

export function formatRoleLabel(role?: string | null): string {
  switch (role) {
    case 'consumer':
    case 'patient':
      return 'Patient';
    case 'hospital_admin':
      return 'Hospital Admin';
    case 'doctor':
      return 'Doctor';
    case 'nurse':
      return 'Nurse';
    case 'lab_technician':
      return 'Lab Technician';
    case 'hospital_operator':
      return 'Hospital Operator';
    case 'clinician':
      return 'Clinician';
    case 'medical_centre_admin':
      return 'Medical Centre Admin';
    case 'diagnostic_operator':
      return 'Diagnostic Operator';
    case 'admin':
      return 'Platform Admin';
    default:
      return role ? role.replace(/_/g, ' ') : 'Patient';
  }
}
