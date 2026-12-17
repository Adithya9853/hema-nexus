import { eq } from 'drizzle-orm';
import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { db } from '../db/index.ts';
import { hospitals } from '../db/schema.ts';
import { verifyFirebaseIdToken } from '../lib/firebase-admin.ts';
import { verifySessionToken } from '../lib/sessionAuth.ts';
import {
  getOrCreateUser,
  getUserByUid,
  type PublicDbUser,
} from '../db/users.ts';

export interface AuthRequest extends Request {
  user?: {
    uid: string;
    email?: string;
    name?: string;
    picture?: string;
    provider: 'firebase' | 'local';
    firebaseToken?: DecodedIdToken;
  };
  dbUser?: PublicDbUser;
  authToken?: string;
}

async function isLinkedHospitalSuspended(
  dbUser: PublicDbUser,
): Promise<boolean> {
  if (!dbUser.hospitalId || dbUser.role === 'admin') return false;
  const rows = await db
    .select({ accountStatus: hospitals.accountStatus })
    .from(hospitals)
    .where(eq(hospitals.id, dbUser.hospitalId))
    .limit(1);
  return rows[0]?.accountStatus === 'suspended';
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token is missing.' });
    return;
  }

  let tokenVerified = false;
  try {
    if (token.startsWith('hnloc.')) {
      const claims = verifySessionToken(token);
      if (!claims) {
        res
          .status(401)
          .json({ error: 'Session expired or invalid. Please sign in again.' });
        return;
      }
      tokenVerified = true;
      const dbUser = await getUserByUid(claims.uid);
      if (!dbUser) {
        res.status(401).json({ error: 'Account no longer exists.' });
        return;
      }
      if (dbUser.accountStatus === 'suspended') {
        res.status(403).json({
          error: 'Account suspended. Contact a Hema Nexus administrator.',
        });
        return;
      }
      if (await isLinkedHospitalSuspended(dbUser)) {
        res.status(403).json({
          error:
            'Associated hospital or clinic account is suspended. Contact an administrator.',
        });
        return;
      }
      req.user = {
        uid: dbUser.uid,
        email: dbUser.email,
        name: dbUser.fullName ?? undefined,
        provider: 'local',
      };
      req.dbUser = dbUser;
      req.authToken = token;
      next();
      return;
    }

    const decodedToken = await verifyFirebaseIdToken(token);
    tokenVerified = true;
    const dbUser = await getOrCreateUser(
      decodedToken.uid,
      decodedToken.email || '',
      decodedToken.name || null,
      decodedToken.picture || null,
    );
    if (dbUser.accountStatus === 'suspended') {
      res.status(403).json({
        error: 'Account suspended. Contact a Hema Nexus administrator.',
      });
      return;
    }
    if (await isLinkedHospitalSuspended(dbUser)) {
      res.status(403).json({
        error:
          'Associated hospital or clinic account is suspended. Contact an administrator.',
      });
      return;
    }
    req.user = {
      uid: decodedToken.uid,
      email: decodedToken.email,
      name: decodedToken.name,
      picture: decodedToken.picture,
      provider: 'firebase',
      firebaseToken: decodedToken,
    };
    req.dbUser = dbUser;
    req.authToken = token;
    next();
  } catch (error) {
    console.error(
      tokenVerified ? 'Authentication data store unavailable:' : 'Error verifying authentication token:',
      error,
    );
    res.status(tokenVerified ? 503 : 401).json({
      error: tokenVerified
        ? 'Authentication service is temporarily unavailable. Please try again.'
        : 'Session expired or invalid. Please sign in again.',
    });
  }
};

export const requireRoles =
  (...allowedRoles: string[]) =>
  (req: AuthRequest, res: Response, next: NextFunction) => {
    const role = req.dbUser?.role;
    if (!role || !allowedRoles.includes(role)) {
      res.status(403).json({
        error: 'Insufficient permissions for this action.',
      });
      return;
    }
    next();
  };

export const requireAdmin = requireRoles('admin');

export const requireAnyStaff = requireRoles(
  'admin',
  'hospital_admin',
  'doctor',
  'nurse',
  'lab_technician',
  'hospital_operator',
  'clinician',
  'medical_centre_admin',
  'diagnostic_operator',
);

export const requireHospitalStaffOrAdmin = requireAnyStaff;

export const requireFacilityAdmin = requireRoles(
  'admin',
  'hospital_admin',
  'medical_centre_admin',
);

export const requireClinicalReviewer = requireRoles(
  'admin',
  'hospital_admin',
  'doctor',
  'clinician',
  'medical_centre_admin',
  'hospital_operator',
);
