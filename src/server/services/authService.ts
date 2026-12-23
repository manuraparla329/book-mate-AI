import crypto from 'crypto';
import {libraryStore, toPublicStudent, verifyPassword} from '../data/store.ts';
import type {PublicStudent} from '../types.ts';

interface SessionEntry {
  student_id: string;
  created_at: number;
  expires_at: number;
}

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const sessions = new Map<string, SessionEntry>();

export function authenticateStudent(
  studentId: string,
  password: string,
): {token: string; student: PublicStudent} | null {
  if (!studentId || !password) return null;
  const record = libraryStore.getStudentById(studentId);
  if (!record) return null;

  const valid = verifyPassword(password, record.password_hash, record.password_salt);
  if (!valid) return null;

  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  sessions.set(token, {
    student_id: record.student_id,
    created_at: now,
    expires_at: now + SESSION_TTL_MS,
  });

  return {
    token,
    student: toPublicStudent(record),
  };
}

export function resolveSession(token: string | undefined): PublicStudent | null {
  if (!token) return null;
  const entry = sessions.get(token);
  if (!entry) return null;
  if (Date.now() > entry.expires_at) {
    sessions.delete(token);
    return null;
  }
  const student = libraryStore.getPublicStudentById(entry.student_id);
  if (!student) {
    sessions.delete(token);
    return null;
  }
  return student;
}

export function revokeSession(token: string | undefined): void {
  if (token) {
    sessions.delete(token);
  }
}

export function createTestSessionForStudent(studentId: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  sessions.set(token, {
    student_id: studentId.trim().toUpperCase(),
    created_at: now,
    expires_at: now + SESSION_TTL_MS,
  });
  return token;
}
