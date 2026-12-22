import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { permissions, rolePermissions, roles, users } from '../db/schema.ts';
import type { RoleCode } from '../shared/types.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  appUser?: {
    id: number;
    uid: string;
    email: string;
    fullName: string;
    roleCode: RoleCode;
    roleName: string;
    districtId: number | null;
    permissions: string[];
  };
}

export async function loadAppUserByUid(uid: string) {
  const rows = await db
    .select({
      id: users.id,
      uid: users.uid,
      email: users.email,
      fullName: users.fullName,
      roleId: users.roleId,
      roleCode: roles.code,
      roleName: roles.name,
      districtId: users.districtId,
    })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .where(eq(users.uid, uid))
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  const permRows = await db
    .select({ code: permissions.code })
    .from(rolePermissions)
    .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
    .where(eq(rolePermissions.roleId, row.roleId));

  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    fullName: row.fullName,
    roleCode: row.roleCode as RoleCode,
    roleName: row.roleName,
    districtId: row.districtId,
    permissions: permRows.map((p) => p.code),
  };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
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

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    const appUser = await loadAppUserByUid(decoded.uid);
    if (appUser) {
      req.appUser = appUser;
    }
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Invalid or expired authentication session.' });
  }
};

export function requireRoles(...allowed: RoleCode[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.appUser) {
      res.status(403).json({ error: 'User profile not synchronized. Please refresh and sign in again.' });
      return;
    }
    if (!allowed.includes(req.appUser.roleCode)) {
      res.status(403).json({
        error: `Insufficient permissions. Requires one of: ${allowed.join(', ')}.`,
      });
      return;
    }
    next();
  };
}
