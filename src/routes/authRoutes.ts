import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { hospitals, users } from '../db/schema.ts';
import {
  authenticateLocalUser,
  claimBootstrapAdminPassword,
  getActiveAdminByEmail,
  hasConfiguredAdminPassword,
  hasUnclaimedAdminAccount,
  hasUserLocalPassword,
  registerLocalUser,
  setUserLocalPassword,
} from '../db/users.ts';
import { revokeSessionToken, signSessionToken } from '../lib/sessionAuth.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { appendAuditLog, getClientIp, sanitizeText, uniqueCode } from './helpers.ts';

export const authRouter = Router();

const authRateLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 12,
  keyPrefix: 'auth',
  message: 'Too many authentication attempts. Please wait a minute before retrying.',
});

function getConfiguredAdminPasscode(): string | null {
  const raw = process.env.ADMIN_ACCESS_PASSCODE?.trim();
  if (!raw || raw.length < 8) return null;
  return raw;
}

function constantTimePasscodeMatch(input: string, expected: string): boolean {
  const inputDigest = crypto.createHash('sha256').update(input, 'utf8').digest();
  const expectedDigest = crypto
    .createHash('sha256')
    .update(expected, 'utf8')
    .digest();
  return crypto.timingSafeEqual(inputDigest, expectedDigest);
}

authRouter.get('/bootstrap-status', async (_req: Request, res: Response) => {
  try {
    const passcodeConfigured = Boolean(getConfiguredAdminPasscode());
    const [adminPasswordConfigured, unclaimedAdminExists] = await Promise.all([
      hasConfiguredAdminPassword(),
      hasUnclaimedAdminAccount(),
    ]);
    res.json({
      passcodeConfigured,
      adminPasswordConfigured,
      adminClaimAvailable:
        !passcodeConfigured && !adminPasswordConfigured && unclaimedAdminExists,
    });
  } catch (error) {
    console.error('Failed to inspect bootstrap status:', error);
    res.status(500).json({ error: 'Unable to check authentication setup status.' });
  }
});

authRouter.post(
  '/bootstrap-admin',
  authRateLimiter,
  async (req: Request, res: Response) => {
    try {
      if (getConfiguredAdminPasscode()) {
        res.status(403).json({
          error:
            'Admin access is managed via server passcode configuration. Use Admin Passcode Sign-In.',
        });
        return;
      }

      const email = sanitizeText(req.body?.email, 160)?.toLowerCase();
      const password =
        typeof req.body?.password === 'string' ? req.body.password : '';

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'A valid administrator email address is required.' });
        return;
      }
      if (password.length < 8 || password.length > 128) {
        res.status(400).json({
          error: 'Password must be between 8 and 128 characters.',
        });
        return;
      }

      const claimedUser = await claimBootstrapAdminPassword(email, password);
      if (!claimedUser) {
        res.status(403).json({
          error: 'Unable to complete first-run admin setup with those credentials.',
        });
        return;
      }

      const token = signSessionToken({
        uid: claimedUser.uid,
        email: claimedUser.email,
      });

      await appendAuditLog({
        userUid: claimedUser.uid,
        actorRole: claimedUser.role,
        hospitalId: claimedUser.hospitalId,
        action: 'ADMIN_BOOTSTRAP_CLAIMED',
        entityType: 'user',
        entityId: claimedUser.uid,
        ipAddress: getClientIp(req),
        details: { provider: 'local' },
      });

      res.json({ token, profile: claimedUser });
    } catch (error) {
      if (error instanceof Error && error.message === 'ADMIN_ALREADY_CLAIMED') {
        res.status(409).json({
          error: 'Admin password has already been claimed. Please sign in with email and password.',
        });
        return;
      }
      console.error('Admin bootstrap failed:', error);
      res.status(500).json({ error: 'Unable to complete admin setup.' });
    }
  },
);

authRouter.post(
  '/admin-passcode',
  authRateLimiter,
  async (req: Request, res: Response) => {
    try {
      const configuredPasscode = getConfiguredAdminPasscode();
      if (!configuredPasscode) {
        res.status(404).json({
          error: 'Admin passcode sign-in is not configured on this server.',
        });
        return;
      }

      const email = sanitizeText(req.body?.email, 160)?.toLowerCase();
      const passcode =
        typeof req.body?.passcode === 'string' ? req.body.passcode : '';

      if (!email || !passcode) {
        res.status(400).json({ error: 'Admin email and passcode are required.' });
        return;
      }

      const adminUser = await getActiveAdminByEmail(email);
      if (!adminUser || !constantTimePasscodeMatch(passcode, configuredPasscode)) {
        res.status(401).json({ error: 'Invalid admin email or passcode.' });
        return;
      }

      const token = signSessionToken({
        uid: adminUser.uid,
        email: adminUser.email,
      });

      await appendAuditLog({
        userUid: adminUser.uid,
        actorRole: adminUser.role,
        hospitalId: adminUser.hospitalId,
        action: 'ADMIN_PASSCODE_LOGIN',
        entityType: 'user',
        entityId: adminUser.uid,
        ipAddress: getClientIp(req),
        details: { provider: 'local_passcode' },
      });

      res.json({ token, profile: adminUser });
    } catch (error) {
      console.error('Admin passcode login failed:', error);
      res.status(500).json({ error: 'Unable to verify admin passcode.' });
    }
  },
);

authRouter.post('/register', authRateLimiter, async (req: Request, res: Response) => {
  try {
    if (req.body?.role === 'admin') {
      res.status(403).json({
        error: 'Administrator accounts cannot be created via public registration.',
      });
      return;
    }

    const email = sanitizeText(req.body?.email, 160)?.toLowerCase();
    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';
    const fullName = sanitizeText(req.body?.fullName, 120);
    const phone = sanitizeText(req.body?.phone, 40);
    const requestedRole =
      req.body?.role === 'hospital_operator' || req.body?.role === 'clinician'
        ? req.body.role
        : 'consumer';
    const hospitalName = sanitizeText(req.body?.hospitalName, 140);

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'A valid email address is required.' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({
        error: 'Password must be between 8 and 128 characters.',
      });
      return;
    }

    const { user, linkedHospitalId } = await db.transaction(async (tx) => {
      const createdUser = await registerLocalUser(
        {
          email,
          password,
          fullName,
          phone,
          role: requestedRole,
          hospitalId: null,
        },
        tx,
      );

      let hospitalId: number | null = null;
      if (
        (requestedRole === 'hospital_operator' || requestedRole === 'clinician') &&
        hospitalName
      ) {
        const [createdHospital] = await tx
          .insert(hospitals)
          .values({
            hospitalCode: uniqueCode('HN-HOSP'),
            name: hospitalName,
            contactEmail: email,
            contactPhone: phone,
            accountStatus: 'active',
            ownerUid: createdUser.uid,
          })
          .returning();
        hospitalId = createdHospital.id;

        await tx
          .update(users)
          .set({ hospitalId, updatedAt: new Date() })
          .where(eq(users.uid, createdUser.uid));
        createdUser.hospitalId = hospitalId;
      }

      return { user: createdUser, linkedHospitalId: hospitalId };
    });

    const token = signSessionToken({ uid: user.uid, email: user.email });

    await appendAuditLog({
      userUid: user.uid,
      actorRole: user.role,
      hospitalId: linkedHospitalId,
      action: 'USER_REGISTERED',
      entityType: 'user',
      entityId: user.uid,
      ipAddress: getClientIp(req),
      details: { role: user.role, provider: 'local', hospitalId: linkedHospitalId },
    });

    res.status(201).json({ token, profile: user });
  } catch (error: any) {
    if (error instanceof Error && error.message === 'EMAIL_EXISTS') {
      res.status(409).json({
        error: 'An account with this email already exists. Please sign in.',
      });
      return;
    }
    console.error('Local registration failed:', error);
    res.status(500).json({ error: 'Unable to register account.' });
  }
});

authRouter.post('/login', authRateLimiter, async (req: Request, res: Response) => {
  try {
    const email = sanitizeText(req.body?.email, 160)?.toLowerCase();
    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const configuredPasscode = getConfiguredAdminPasscode();
    const maybeAdmin = configuredPasscode ? await getActiveAdminByEmail(email) : null;
    const user =
      configuredPasscode && maybeAdmin
        ? constantTimePasscodeMatch(password, configuredPasscode)
          ? maybeAdmin
          : null
        : await authenticateLocalUser(email, password);

    if (!user) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (user.accountStatus === 'suspended') {
      res.status(403).json({
        error: 'This account has been suspended by an administrator.',
      });
      return;
    }

    if (user.hospitalId && user.role !== 'admin') {
      const [hosp] = await db
        .select({ accountStatus: hospitals.accountStatus })
        .from(hospitals)
        .where(eq(hospitals.id, user.hospitalId))
        .limit(1);
      if (hosp?.accountStatus === 'suspended') {
        res.status(403).json({
          error: 'Associated hospital or clinic account has been suspended.',
        });
        return;
      }
    }

    const token = signSessionToken({ uid: user.uid, email: user.email });

    await appendAuditLog({
      userUid: user.uid,
      actorRole: user.role,
      hospitalId: user.hospitalId,
      action: 'USER_LOGIN',
      entityType: 'user',
      entityId: user.uid,
      ipAddress: getClientIp(req),
      details: { provider: 'local' },
    });

    res.json({ token, profile: user });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Sign-in failed.' });
  }
});

authRouter.get(
  '/password-status',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const hasLocalPassword = await hasUserLocalPassword(req.user!.uid);
      res.json({ hasLocalPassword });
    } catch (error) {
      console.error('Failed to check password status:', error);
      res.status(500).json({ error: 'Unable to check password status.' });
    }
  },
);

authRouter.post(
  '/password',
  requireAuth,
  authRateLimiter,
  async (req: AuthRequest, res: Response) => {
    try {
      const currentPassword =
        typeof req.body?.currentPassword === 'string'
          ? req.body.currentPassword
          : undefined;
      const newPassword =
        typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

      if (newPassword.length < 8 || newPassword.length > 128) {
        res.status(400).json({
          error: 'New password must be between 8 and 128 characters.',
        });
        return;
      }

      const outcome = await setUserLocalPassword(
        req.user!.uid,
        newPassword,
        currentPassword,
      );

      if (outcome === 'not_found') {
        res.status(404).json({ error: 'Account record not found.' });
        return;
      }
      if (outcome === 'invalid_current') {
        res.status(401).json({ error: 'Current password is incorrect.' });
        return;
      }

      await appendAuditLog({
        userUid: req.user!.uid,
        actorRole: req.dbUser!.role,
        hospitalId: req.dbUser!.hospitalId,
        action: 'USER_PASSWORD_UPDATED',
        entityType: 'user',
        entityId: req.user!.uid,
        ipAddress: getClientIp(req),
        details: { provider: req.user!.provider },
      });

      res.json({ ok: true, hasLocalPassword: true });
    } catch (error) {
      console.error('Failed to update local password:', error);
      res.status(500).json({ error: 'Unable to update local password.' });
    }
  },
);

authRouter.post('/logout', requireAuth, async (req: AuthRequest, res: Response) => {
  const revoked =
    req.user?.provider === 'local' && req.authToken
      ? revokeSessionToken(req.authToken)
      : false;

  await appendAuditLog({
    userUid: req.user!.uid,
    actorRole: req.dbUser!.role,
    hospitalId: req.dbUser!.hospitalId,
    action: 'USER_LOGOUT',
    entityType: 'user',
    entityId: req.user!.uid,
    ipAddress: getClientIp(req),
    details: { provider: req.user!.provider, sessionRevoked: revoked },
  });
  res.json({ ok: true });
});

