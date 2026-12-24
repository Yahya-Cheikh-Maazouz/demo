// Personal links to transferred lessons. A link never signs anyone in: its owner opens it with their
// own account, and the server checks the person, the validity and that the lessons are still theirs.

import { randomBytes } from "node:crypto";
import type { Lesson } from "@/lib/types";
import type { AccessState } from "@/lib/lesson-transfer";
import type { TenantState } from "./store";

/** Days after the last lesson: the time to write and sign its report. */
const ACCESS_DAYS = 7;

export type LessonAccess = { token: string; transferId: string; role: "moniteur" | "eleve"; personId: string; from: string; lessonIds: string[]; expiresAt: string; revokedAt: string | null };

const accessOf = (t: TenantState): LessonAccess[] => (t.lessonAccess ??= []);

export function grantAccess(t: TenantState, grant: Pick<LessonAccess, "transferId" | "role" | "personId" | "from">, lessons: Lesson[]): LessonAccess {
  const last = Math.max(...lessons.map((l) => Date.parse(l.end)));
  const access: LessonAccess = { ...grant, token: randomBytes(24).toString("base64url"), lessonIds: lessons.map((l) => l.id), expiresAt: new Date(last + ACCESS_DAYS * 86_400_000).toISOString(), revokedAt: null };
  accessOf(t).push(access);
  return access;
}

/** The lesson changes hands: the links given for it to that role no longer open it. */
export function withdrawAccess(t: TenantState, lessonId: string, role: LessonAccess["role"], now: Date): void {
  for (const access of accessOf(t)) {
    if (access.role !== role || access.revokedAt || !access.lessonIds.includes(lessonId)) continue;
    access.lessonIds = access.lessonIds.filter((id) => id !== lessonId);
    if (access.lessonIds.length === 0) access.revokedAt = now.toISOString();
  }
}

/** Lessons the link still opens: assigned to its owner today, whatever was true when it was sent. */
export function lessonsOfAccess(t: TenantState, access: LessonAccess): Lesson[] {
  return t.lessons
    .filter((l) => access.lessonIds.includes(l.id) && l.status !== "annule" && (access.role === "eleve" ? l.studentId : l.instructor?.id) === access.personId)
    .sort((a, b) => a.start.localeCompare(b.start));
}

export function accessState(t: TenantState, access: LessonAccess, now: Date): AccessState {
  if (access.revokedAt || lessonsOfAccess(t, access).length === 0) return "retire";
  return access.expiresAt <= now.toISOString() ? "expire" : "valide";
}

/** Null for an unknown link and for somebody else's: the answer does not tell them apart. */
export function findAccess(t: TenantState, token: string, role: LessonAccess["role"], personId: string): LessonAccess | null {
  return accessOf(t).find((a) => a.token === token && a.role === role && a.personId === personId) ?? null;
}

export const accessesOfTransfer = (t: TenantState, transferId: string) => accessOf(t).filter((a) => a.transferId === transferId);
export const accessPath = (a: Pick<LessonAccess, "role" | "token">) => `/${a.role}/acces/${a.token}`;
