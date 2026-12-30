// The frozen version of a lesson closed on the tablet: what was read again, who signed, when, under
// which teaching authorisation. The exact text is kept with its SHA-256, so it can be checked later.
//
// A local demonstration fingerprint: it shows a change, it proves neither identity nor time.

import { formatDate } from "@/lib/format";
import { sha256Hex } from "@/lib/offline/crypto";
import type { FieldSignature, FieldSigner } from "@/lib/types";

export const SEAL_FORMAT = "seance-2";

/** What both signers read again. Another value here: their signatures no longer apply. */
export type SealContent = {
  /** The student's file number (the registration). */
  fileReference: string | null;
  studentId: string;
  studentName: string;
  lessonId: string;
  lessonVersion: string;
  kind: string;
  start: string;
  durationMinutes: number;
  /** Who it was first given to, when somebody else gave the lesson. */
  plannedInstructor: { id: string; name: string } | null;
  instructor: { id: string; name: string };
  authorization: { number: string; validUntil: string | null };
  remarks: string[];
  signer: FieldSigner;
  signerName: string;
};

/** `sha256`: of the drawing, which stays out of the text. */
export type SealAgreement = { role: FieldSigner | "moniteur"; name: string; at: string; sha256: string };

export type ClosingSeal = SealContent & { format: typeof SEAL_FORMAT; school: string; state: "effectuee"; drivingEnd: string; agreements: [SealAgreement, SealAgreement]; closedAt: string };

/** The hashed text: fixed key order, durations in minutes, instants in UTC, `null` for what is absent. */
export function sealText(school: string, content: SealContent, agreements: [SealAgreement, SealAgreement], closedAt: string): string {
  const person = (p: { id: string; name: string }) => ({ id: p.id, name: p.name });
  const agreement = (a: SealAgreement) => ({ role: a.role, name: a.name, at: a.at, sha256: a.sha256 });
  const seal: ClosingSeal = {
    format: SEAL_FORMAT,
    school,
    fileReference: content.fileReference,
    studentId: content.studentId,
    studentName: content.studentName,
    lessonId: content.lessonId,
    lessonVersion: content.lessonVersion,
    kind: content.kind,
    state: "effectuee",
    start: content.start,
    drivingEnd: new Date(Date.parse(content.start) + content.durationMinutes * 60_000).toISOString(),
    durationMinutes: content.durationMinutes,
    plannedInstructor: content.plannedInstructor && person(content.plannedInstructor),
    instructor: person(content.instructor),
    authorization: { number: content.authorization.number, validUntil: content.authorization.validUntil },
    remarks: [...content.remarks],
    signer: content.signer,
    signerName: content.signerName,
    agreements: [agreement(agreements[0]), agreement(agreements[1])],
    closedAt,
  };
  return JSON.stringify(seal);
}

export function readSeal(text: string | undefined): ClosingSeal | null {
  if (!text) return null;
  try {
    const seal = JSON.parse(text) as Partial<ClosingSeal> | null;
    return seal?.format === SEAL_FORMAT && seal.instructor && seal.authorization && Array.isArray(seal.agreements) && seal.agreements.length === 2 && Array.isArray(seal.remarks) ? (seal as ClosingSeal) : null;
  } catch {
    return null;
  }
}

export const signatureText = (signature: FieldSignature) => JSON.stringify(signature);

/** Why this authorisation does not cover a lesson of that day ("YYYY-MM-DD"); null when it does. */
export function authorizationIssue(authorization: { number: string | null; validUntil: string | null }, day: string): string | null {
  if (!authorization.number) return "Autorisation d'enseigner non renseignée.";
  if (authorization.validUntil && authorization.validUntil < day) return `Autorisation d'enseigner expirée le ${formatDate(authorization.validUntil)} : elle ne couvre pas cette séance.`;
  return null;
}

export type SealVerdict = "concordante" | "modifiee" | "indisponible";
export const SEAL_VERDICTS: Record<SealVerdict, string> = {
  concordante: "Empreinte concordante",
  modifiee: "Données modifiées",
  indisponible: "Vérification indisponible",
};

/** Hashes the kept text again and compares it with the screen's lesson. Never replaces the reference. */
export async function checkSeal(
  proof: { sealed?: string; fingerprint: string },
  shown: { lessonId: string; studentId: string; start: string; durationHours: number },
): Promise<SealVerdict> {
  if (!proof.sealed || !proof.fingerprint) return "indisponible";
  let actual: string;
  try {
    actual = await sha256Hex(proof.sealed);
  } catch {
    return "indisponible";
  }
  const seal = readSeal(proof.sealed);
  const same = seal && seal.lessonId === shown.lessonId && seal.studentId === shown.studentId && seal.start === shown.start && seal.durationMinutes === Math.round(shown.durationHours * 60);
  return actual === proof.fingerprint && same ? "concordante" : "modifiee";
}
