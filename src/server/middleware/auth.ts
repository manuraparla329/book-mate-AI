import type {NextFunction, Request, Response} from 'express';
import {resolveSession} from '../services/authService.ts';
import type {PublicStudent} from '../types.ts';

export interface AuthenticatedRequest extends Request {
  student?: PublicStudent;
  token?: string;
}

function extractBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return undefined;
  return header.slice(7).trim() || undefined;
}

export function optionalAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): void {
  const token = extractBearerToken(req);
  const student = resolveSession(token);
  if (student) {
    req.student = student;
    req.token = token;
  }
  next();
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  const token = extractBearerToken(req);
  const student = resolveSession(token);
  if (!student) {
    res.status(401).json({
      error: 'Authentication required. Please sign in with your Student ID and password.',
      code: 'UNAUTHORIZED',
    });
    return;
  }
  req.student = student;
  req.token = token;
  next();
}
