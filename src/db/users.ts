import { and, eq, ilike, isNotNull, isNull, ne } from 'drizzle-orm';
import crypto from 'node:crypto';
import { db } from './index.ts';
import {
  users,
  type AccountStatus,
  type UserPreferences,
  type UserRole,
} from './schema.ts';
import { hashPassword, verifyPassword } from '../lib/sessionAuth.ts';

const DEFAULT_BOOTSTRAP_ADMINS = new Set(['tsadithya31@gmail.com']);

function isBootstrapAdminEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  if (DEFAULT_BOOTSTRAP_ADMINS.has(normalized)) return true;
  const configured = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return configured.includes(normalized);
}

function generatePatientCode(uid: string): string {
  const hash = Array.from(uid).reduce(
    (acc, ch) => (acc * 31 + ch.charCodeAt(0)) % 900000,
    100000,
  );
  return `HN-${String(hash).padStart(6, '0')}`;
}

export type DbUserRow = typeof users.$inferSelect;
export type PublicDbUser = Omit<DbUserRow, 'passwordHash'>;

export function toPublicUser(row: DbUserRow): PublicDbUser {
  const { passwordHash: _passwordHash, ...safe } = row;
  return safe;
}

export async function getUserByUid(uid: string): Promise<PublicDbUser | null> {
  const rows = await db
    .select()
    .from(users)
    .where(eq(users.uid, uid))
    .limit(1);
  return rows[0] ? toPublicUser(rows[0]) : null;
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null,
  avatarUrl?: string | null,
): Promise<PublicDbUser> {
  try {
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    if (existing.length > 0) {
      const current = existing[0];
      const shouldPromoteAdmin =
        isBootstrapAdminEmail(email) && current.role !== 'admin';
      if (current.email !== email || shouldPromoteAdmin) {
        const updated = await db
          .update(users)
          .set({
            email,
            ...(shouldPromoteAdmin ? { role: 'admin' } : {}),
            updatedAt: new Date(),
          })
          .where(eq(users.uid, uid))
          .returning();
        return toPublicUser(updated[0]);
      }
      return toPublicUser(current);
    }

    const initialRole: UserRole = isBootstrapAdminEmail(email)
      ? 'admin'
      : 'consumer';

    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        fullName: displayName || null,
        avatarUrl: avatarUrl || null,
        patientCode: generatePatientCode(uid),
        role: initialRole,
        accountStatus: 'active',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          updatedAt: new Date(),
        },
      })
      .returning();

    return toPublicUser(result[0]);
  } catch (error) {
    console.error('Database error in getOrCreateUser:', error);
    throw new Error('Failed to synchronize user profile.', { cause: error });
  }
}

export async function registerLocalUser(
  params: {
    email: string;
    password: string;
    fullName?: string | null;
    phone?: string | null;
    role?: UserRole;
    hospitalId?: number | null;
  },
  executor: Pick<typeof db, 'select' | 'insert'> = db,
): Promise<PublicDbUser> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const existing = await executor
    .select()
    .from(users)
    .where(ilike(users.email, normalizedEmail))
    .limit(1);

  if (existing.length > 0) {
    throw new Error('EMAIL_EXISTS');
  }

  const uid = `local_${crypto.randomUUID()}`;
  const passwordHash = hashPassword(params.password);
  const allowedStaffOrPatientRoles: UserRole[] = [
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
  ];
  const role: UserRole =
    params.role && allowedStaffOrPatientRoles.includes(params.role)
      ? params.role
      : 'patient';

  const inserted = await executor
    .insert(users)
    .values({
      uid,
      email: normalizedEmail,
      fullName: params.fullName || null,
      phone: params.phone || null,
      passwordHash,
      patientCode: generatePatientCode(uid),
      role,
      accountStatus: 'active',
      hospitalId: params.hospitalId ?? null,
    })
    .returning();

  return toPublicUser(inserted[0]);
}

export async function authenticateLocalUser(
  email: string,
  password: string,
): Promise<PublicDbUser | null> {
  const normalizedEmail = email.trim().toLowerCase();
  const rows = await db
    .select()
    .from(users)
    .where(ilike(users.email, normalizedEmail))
    .limit(1);

  const user = rows[0];
  if (!user || !user.passwordHash) {
    return null;
  }
  if (!verifyPassword(password, user.passwordHash)) {
    return null;
  }
  return toPublicUser(user);
}

export async function updateUserProfile(
  uid: string,
  patch: {
    fullName?: string | null;
    phone?: string | null;
    dateOfBirth?: string | null;
    preferences?: UserPreferences;
  },
): Promise<PublicDbUser | null> {
  try {
    const result = await db
      .update(users)
      .set({
        ...(patch.fullName !== undefined ? { fullName: patch.fullName } : {}),
        ...(patch.phone !== undefined ? { phone: patch.phone } : {}),
        ...(patch.dateOfBirth !== undefined
          ? { dateOfBirth: patch.dateOfBirth }
          : {}),
        ...(patch.preferences !== undefined
          ? { preferences: patch.preferences }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.uid, uid))
      .returning();

    return result[0] ? toPublicUser(result[0]) : null;
  } catch (error) {
    console.error('Database error in updateUserProfile:', error);
    throw new Error('Failed to update user profile.', { cause: error });
  }
}

export async function adminUpdateUser(
  targetUid: string,
  patch: {
    role?: UserRole;
    accountStatus?: AccountStatus;
    hospitalId?: number | null;
  },
): Promise<PublicDbUser | null> {
  const result = await db
    .update(users)
    .set({
      ...(patch.role !== undefined ? { role: patch.role } : {}),
      ...(patch.accountStatus !== undefined
        ? { accountStatus: patch.accountStatus }
        : {}),
      ...(patch.hospitalId !== undefined ? { hospitalId: patch.hospitalId } : {}),
      updatedAt: new Date(),
    })
    .where(eq(users.uid, targetUid))
    .returning();

  return result[0] ? toPublicUser(result[0]) : null;
}

export async function hasConfiguredAdminPassword(): Promise<boolean> {
  const rows = await db
    .select({ uid: users.uid })
    .from(users)
    .where(and(eq(users.role, 'admin'), isNotNull(users.passwordHash)))
    .limit(1);
  return rows.length > 0;
}

export async function hasUnclaimedAdminAccount(): Promise<boolean> {
  const rows = await db
    .select({ uid: users.uid })
    .from(users)
    .where(
      and(
        eq(users.role, 'admin'),
        isNull(users.passwordHash),
        ne(users.accountStatus, 'suspended'),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export async function claimBootstrapAdminPassword(
  email: string,
  password: string,
): Promise<PublicDbUser | null> {
  const normalizedEmail = email.trim().toLowerCase();
  const passwordHash = hashPassword(password);

  return db.transaction(async (tx) => {
    const alreadyClaimed = await tx
      .select({ uid: users.uid })
      .from(users)
      .where(and(eq(users.role, 'admin'), isNotNull(users.passwordHash)))
      .limit(1);

    if (alreadyClaimed.length > 0) {
      throw new Error('ADMIN_ALREADY_CLAIMED');
    }

    const updated = await tx
      .update(users)
      .set({
        passwordHash,
        updatedAt: new Date(),
      })
      .where(
        and(
          ilike(users.email, normalizedEmail),
          eq(users.role, 'admin'),
          isNull(users.passwordHash),
          ne(users.accountStatus, 'suspended'),
        ),
      )
      .returning();

    if (updated.length === 0) {
      return null;
    }

    return toPublicUser(updated[0]);
  });
}

export async function getActiveAdminByEmail(
  email: string,
): Promise<PublicDbUser | null> {
  const normalizedEmail = email.trim().toLowerCase();
  const rows = await db
    .select()
    .from(users)
    .where(
      and(
        ilike(users.email, normalizedEmail),
        eq(users.role, 'admin'),
        ne(users.accountStatus, 'suspended'),
      ),
    )
    .limit(1);
  return rows[0] ? toPublicUser(rows[0]) : null;
}

export async function hasUserLocalPassword(uid: string): Promise<boolean> {
  const rows = await db
    .select({ passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.uid, uid))
    .limit(1);
  return Boolean(rows[0]?.passwordHash);
}

export async function setUserLocalPassword(
  uid: string,
  newPassword: string,
  currentPassword?: string,
): Promise<'ok' | 'invalid_current' | 'not_found'> {
  const rows = await db
    .select({
      uid: users.uid,
      passwordHash: users.passwordHash,
    })
    .from(users)
    .where(eq(users.uid, uid))
    .limit(1);

  const row = rows[0];
  if (!row) return 'not_found';

  if (row.passwordHash) {
    if (!currentPassword || !verifyPassword(currentPassword, row.passwordHash)) {
      return 'invalid_current';
    }
  }

  const nextHash = hashPassword(newPassword);
  await db
    .update(users)
    .set({
      passwordHash: nextHash,
      updatedAt: new Date(),
    })
    .where(eq(users.uid, uid));

  return 'ok';
}

