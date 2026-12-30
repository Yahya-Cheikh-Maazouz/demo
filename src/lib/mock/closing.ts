// Lessons closed on the tablet, seen from the school: the check of their fingerprint, their
// corrections (a new version linked to the previous one, never an edit of the signed one) and the
// teaching authorisations the closings refer to. Rights are checked by src/lib/api/closings.ts.

import { createHash } from "node:crypto";
import { readSeal, signatureText, type SealVerdict } from "@/lib/closing-seal";
import { formatDate, formatDuration, formatTime } from "@/lib/format";
import { FIELD_DURATIONS, closingFingerprintText } from "@/lib/pedagogy";
import { countsHours } from "@/lib/planning-motifs";
import type { ActionResult, ClosingCorrection, Lesson, User } from "@/lib/types";
import { authorizationOf, officeContext, type ProofRecord } from "./instructor-office";
import { fullName, logAudit, withHourBalanceChange } from "./store";
import { cleanText, normalizeDate } from "./validators";

const HOUR_MS = 3_600_000;
const REASON_MAX = 300;
const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

const correctionText = (lessonId: string, c: Omit<ClosingCorrection, "fingerprint">) =>
  JSON.stringify(["seance-correction-1", lessonId, c.version, c.at, c.by, c.reason, Math.round(c.durationHours * 60), c.previous]);

function verdictOf(lesson: Lesson, proof: ProofRecord | undefined): SealVerdict {
  if (!proof?.fingerprint || !proof.studentSignature || !proof.instructorSignature) return "indisponible";
  const { studentSignature, instructorSignature } = proof;
  const seal = readSeal(proof.sealed);
  if (proof.sealed) {
    const same =
      seal &&
      seal.lessonId === lesson.id &&
      seal.studentId === lesson.studentId &&
      seal.start === lesson.start &&
      seal.instructor.id === lesson.instructor?.id &&
      seal.durationMinutes === Math.round(proof.durationHours * 60) &&
      seal.agreements[0].sha256 === sha256(signatureText(studentSignature)) &&
      seal.agreements[1].sha256 === sha256(signatureText(instructorSignature));
    if (!same) return "modifiee";
  }
  // The older closings keep the format they were signed with.
  const text = proof.sealed ?? closingFingerprintText({ ...proof, studentSignature, instructorSignature, lessonId: lesson.id, studentId: lesson.studentId });
  if (sha256(text) !== proof.fingerprint) return "modifiee";
  let previous = proof.fingerprint;
  for (const c of proof.corrections ?? []) {
    if (c.previous !== previous || sha256(correctionText(lesson.id, c)) !== c.fingerprint) return "modifiee";
    previous = c.fingerprint;
  }
  const kept = proof.corrections?.at(-1)?.durationHours ?? proof.durationHours;
  return lesson.status === "effectue" && lesson.durationHours === kept ? "concordante" : "modifiee";
}

/** « Vérifier l'empreinte »: nothing is written, a mismatch never replaces the reference. */
export function readClosingVerdict(slug: string, lessonId: string, now: Date): SealVerdict {
  const { t, state } = officeContext(slug, now);
  const lesson = t.lessons.find((l) => l.id === lessonId);
  return lesson ? verdictOf(lesson, state.proofs.get(lessonId)) : "indisponible";
}

/** Corrects the duration of a closed lesson. `seen`: the last fingerprint on the screen. */
export function writeCorrectClosing(slug: string, actor: User, lessonId: string, input: { durationHours: number; reason: string; seen: string }, now: Date): ActionResult<{ message: string }> {
  const { t, state } = officeContext(slug, now);
  const lesson = t.lessons.find((l) => l.id === lessonId);
  const proof = state.proofs.get(lessonId);
  if (!lesson || lesson.status !== "effectue" || !proof?.fingerprint) return { ok: false, code: "introuvable", error: "Cette séance n'a pas de clôture signée à corriger." };
  const previous = proof.corrections?.at(-1)?.fingerprint ?? proof.fingerprint;
  if (input.seen !== previous) return { ok: false, code: "modifie", error: "Cette séance a été corrigée entre-temps : actualisez la page." };
  if (state.locks.has(lessonId)) return { ok: false, code: "verrouillee", error: "Cette séance est facturée ou verrouillée : elle ne se corrige plus ici." };
  if (!FIELD_DURATIONS.includes(input.durationHours)) return { ok: false, code: "invalide", error: "Choisissez 1 h, 1 h 30 ou 2 h.", fieldErrors: { durationHours: "Choisissez 1 h, 1 h 30 ou 2 h." } };
  if (input.durationHours === lesson.durationHours) return { ok: false, code: "invalide", error: "Cette durée est déjà celle de la séance.", fieldErrors: { durationHours: "Cette durée est déjà celle de la séance." } };
  const reason = cleanText(input.reason, REASON_MAX);
  if (!reason) return { ok: false, code: "invalide", error: `Indiquez le motif de la correction (${REASON_MAX} caractères au plus).`, fieldErrors: { reason: "Indiquez le motif de la correction." } };

  const at = now.toISOString();
  const by = fullName(actor);
  const before = lesson.durationHours;
  const draft = { version: (proof.corrections?.length ?? 0) + 2, at, by, reason, durationHours: input.durationHours, previous };
  withHourBalanceChange(t, lesson.studentId, now, () => {
    lesson.durationHours = input.durationHours;
    lesson.end = new Date(Date.parse(lesson.start) + input.durationHours * HOUR_MS).toISOString();
  });
  (proof.corrections ??= []).push({ ...draft, fingerprint: sha256(correctionText(lessonId, draft)) });
  const change = `${formatDuration(before)} → ${formatDuration(input.durationHours)}`;
  if (countsHours(lesson)) (lesson.regularizations ??= []).push({ at, by, hours: before - input.durationHours, reason: `Durée corrigée (${change}) : ${reason}` });
  (lesson.history ??= []).push({ at, by, action: "correction", detail: `Durée de la séance corrigée : ${change}. Motif : ${reason}` });
  const student = t.students.get(lesson.studentId)?.profile;
  logAudit(t, by, "planning", `Séance clôturée corrigée · ${student ? `${fullName(student)} · ` : ""}${formatDate(lesson.start)} à ${formatTime(lesson.start)} · ${change}`, now);
  return { ok: true, data: { message: `Correction enregistrée : ${change}. La version signée est conservée.` } };
}

// ---------------------------------------------------------------------------
// Teaching authorisations

export type TeachingAuthorization = { instructorId: string; name: string; number: string | null; validUntil: string | null; updatedAt: string | null; updatedBy: string | null };

export function readTeachingAuthorizations(slug: string, now: Date): TeachingAuthorization[] {
  const { t, state } = officeContext(slug, now);
  return t.staff.instructors.map((i) => {
    const typed = state.authorizations?.get(i.id);
    return { instructorId: i.id, name: fullName(i), ...authorizationOf(state, i.id), updatedAt: typed?.at ?? null, updatedBy: typed?.by ?? null };
  });
}

/** Closings already signed keep the authorisation of their day. */
export function writeTeachingAuthorization(slug: string, actor: User, instructorId: string, input: { number: string; validUntil: string }, now: Date): ActionResult {
  const { t, state } = officeContext(slug, now);
  const instructor = t.staff.instructors.find((i) => i.id === instructorId);
  if (!instructor) return { ok: false, code: "introuvable", error: "Ce moniteur est introuvable." };
  const number = input.number.trim() ? cleanText(input.number, 40) : "";
  if (number === null) return { ok: false, code: "invalide", error: "40 caractères au plus.", fieldErrors: { number: "40 caractères au plus." } };
  const validUntil = input.validUntil ? normalizeDate(input.validUntil) : null;
  if (input.validUntil && !validUntil) return { ok: false, code: "invalide", error: "Date invalide.", fieldErrors: { validUntil: "Date invalide." } };
  (state.authorizations ??= new Map()).set(instructorId, { number, validUntil, at: now.toISOString(), by: fullName(actor) });
  logAudit(t, fullName(actor), "equipe", `Autorisation d'enseigner de ${fullName(instructor)} ${number ? "mise à jour" : "retirée"}`, now);
  return { ok: true };
}
