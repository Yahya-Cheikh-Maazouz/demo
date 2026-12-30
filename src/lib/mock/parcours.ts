// Mock of the backend for the training profiles (B / AAC / CS) and the AAC / CS track: the
// student's "Mon parcours", the staff's training fields and accompagnateurs, the instructor's AFFI
// and rendez-vous préalable. Pages go through src/lib/api/*, never this file. Rights and the
// subscription state are checked by the API files; this file checks the data like the API will.
//
// Rules (client's PDF): the AFFI needs the code (ETG), C1–C4 validated ("acquis" in the livret)
// the minimum hours (20 h with 15 h on open roads in BM, 13 h in BA) and a favourable end-of-training
// review. It is checked again here whatever the screen showed. Nothing generates it by itself. The log book (carnet de bord) opens with the AFFI: TrainingTrack.carnetUnlocked.

import { authorizationIssue } from "@/lib/closing-seal";
import { dayKey, formatDate, formatDuration, formatHours } from "@/lib/format";
import { parisDateTime } from "@/lib/paris-time";
import { countsHours } from "@/lib/planning-motifs";
import { EXAM_BLOCKED, examBlockersOf } from "@/lib/student-dossier";
import type {
  AccompagnateurInput,
  ActionResult,
  AffiReadiness,
  AffiRecord,
  AffiRequirement,
  AffiSubject,
  CarnetAccess,
  ExamResult,
  InstructorTraining,
  Lesson,
  LessonKindChoice,
  ParcoursLesson,
  ParcoursLessonKind,
  RdvPrealableBlock,
  RdvPrealableRecord,
  StudentParcours,
  TrainingInput,
  TrainingReview,
  TrainingStepId,
  TrainingTrack,
  User,
} from "@/lib/types";
import { fileReferenceOf } from "./contracts";
import { authorizationOf, officeContext } from "./instructor-office";
import { checkSignature } from "./instructor-space";
import { readSchoolIdentity } from "./school-identity";
import {
  GEARBOXES,
  MINIMUM_AGE,
  RDV_PREALABLE_HOURS,
  TRAINING_PROFILES,
  affiRevision,
  beforeAffi,
  ensureTrack,
  hasTrainingRule,
  initialTrainingLessons,
  lessonKindOf,
  licenceLabel,
  nextAccompagnateurId,
  openAffi,
  phaseOf,
  trackOf,
  trainingHours,
  welcomeGuardianAsAccompagnateur,
} from "./parcours-seed";
import { ageAt, fullName, logAudit, studentContext, tenantState, type StudentRecord, type TenantState } from "./store";
import { examResultsOf } from "./exam-results";
import { readLivretFor } from "./student-space";
import { cleanText, normalizeDate, normalizePhone } from "./validators";

/** Relationships offered for an accompagnateur. */
export const RELATIONSHIPS = [
  "Mère",
  "Père",
  "Représentant légal",
  "Tuteur ou tutrice",
  "Grand-parent",
  "Frère ou sœur",
  "Conjoint ou conjointe",
  "Autre proche",
];
const MAX_ACCOMPAGNATEURS = 5;

type Failure = { ok: false; code: string; error: string; fieldErrors?: Record<string, string> };

const NOT_FOUND_STUDENT: Failure = { ok: false, code: "introuvable", error: "Élève introuvable." };
const NOT_FOUND_LESSON: Failure = { ok: false, code: "introuvable", error: "Cette leçon est introuvable dans votre planning." };

// ---------------------------------------------------------------------------
// Views

function readiness(t: TenantState, s: StudentRecord, now: Date): AffiReadiness {
  const livret = readLivretFor(t.slug, s.profile.id, now);
  const competences = (livret?.competences ?? []).map(({ code, label, progress, status }) => ({ code, label, progress, status }));
  const hours = trainingHours(t, s);
  const { codeObtainedAt, reviews } = trackOf(s);
  const last = reviews?.at(-1);
  const review = last ? { id: last.id, at: last.at, instructor: last.instructor, favorable: last.favorable } : null;
  const missing: AffiRequirement[] = [];
  if (!hasTrainingRule(s)) missing.push("filiere");
  if (!codeObtainedAt) missing.push("code");
  if (competences.length < 4 || competences.some((c) => c.status !== "acquis")) missing.push("competences");
  if (hours.done < hours.required) missing.push("heures");
  if (hours.requiredOpenRoad !== null && (hours.openRoad ?? 0) < hours.requiredOpenRoad) missing.push("voies_ouvertes");
  if (!review?.favorable) missing.push("bilan");
  return { ready: missing.length === 0, missing, codeObtainedAt, competences, hours, review };
}

function trackView(t: TenantState, s: StudentRecord): TrainingTrack {
  const track = trackOf(s);
  return {
    profile: s.profile.training,
    gearbox: s.profile.gearbox,
    phase: phaseOf(s),
    codeObtainedAt: track.codeObtainedAt,
    hours: trainingHours(t, s),
    accompagnateurs: track.accompagnateurs.map((a) => ({ ...a })),
    affi: track.affi,
    affiHistory: track.affiHistory ?? [],
    affiRevision: affiRevision(t, s),
    rdvPrealable: track.rdvPrealable,
    carnetUnlocked: s.profile.training !== "B" && track.affi !== null,
    plannedStepDates: track.plannedStepDates ?? {},
  };
}

/** Done lessons and appointments with the school, oldest first (the "Mes parcours" table). */
function parcoursLessons(t: TenantState, s: StudentRecord): ParcoursLesson[] {
  return t.lessons
    .filter((l) => l.studentId === s.profile.id && l.status === "effectue" && countsHours(l) && l.instructor !== null)
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((l) => ({
      id: l.id,
      kind: lessonKindOf(s, l),
      // Code alone in the classroom is filtered out above.
      instructor: l.instructor!,
      start: l.start,
      end: l.end,
      durationHours: l.durationHours,
    }));
}

/** "le code de la route (ETG) n'est pas obtenu ; C4 n'est pas validée au livret". */
export function missingSentence(r: AffiReadiness): string {
  return r.missing
    .map((key) => {
      switch (key) {
        case "filiere":
          return "la filière ou la boîte de vitesses est à préciser";
        case "bilan":
          return r.review ? `le bilan du ${formatDate(r.review.at)} est défavorable` : "le bilan de fin de formation n'est pas fait";
        case "code":
          return "le code de la route (ETG) n'est pas obtenu";
        case "competences": {
          const codes = r.competences.filter((c) => c.status !== "acquis").map((c) => c.code);
          if (codes.length === 0) return "le livret n'est pas rempli";
          return `${codes.join(", ")} ${codes.length > 1 ? "ne sont pas validées" : "n'est pas validée"} au livret`;
        }
        case "heures":
          return `${formatDuration(r.hours.done)} de conduite sur les ${formatHours(r.hours.required)} obligatoires`;
        case "voies_ouvertes":
          return `${formatDuration(r.hours.openRoad ?? 0)} sur voies ouvertes à la circulation sur les ${formatHours(r.hours.requiredOpenRoad ?? 0)} obligatoires`;
      }
    })
    .join(" ; ");
}

// ---------------------------------------------------------------------------
// Student

export function readTrainingTrack(userId: string, now: Date): TrainingTrack {
  const { t, s } = studentContext(userId, now);
  return trackView(t, s);
}

/** Null for a B student: "Mon parcours" is for AAC and CS only. */
export function readStudentParcours(userId: string, now: Date): StudentParcours | null {
  const { t, s } = studentContext(userId, now);
  if (s.profile.training === "B") return null;
  return {
    now: now.toISOString(),
    firstName: s.profile.firstName,
    track: trackView(t, s),
    readiness: readiness(t, s, now),
    lessons: parcoursLessons(t, s),
  };
}

export function readCarnetAccess(userId: string, now: Date): CarnetAccess {
  const { s } = studentContext(userId, now);
  if (s.profile.training === "B") return { unlocked: false, reason: "profil" };
  return trackOf(s).affi ? { unlocked: true } : { unlocked: false, reason: "affi" };
}

// ---------------------------------------------------------------------------
// Staff (gérant / assistante)

export function readStaffTraining(
  tenantSlug: string,
  studentId: string,
  now: Date,
): { now: string; track: TrainingTrack; readiness: AffiReadiness; reviews: TrainingReview[]; reviewRequest: { at: string; by: string } | null; exams: ExamResult[] } | null {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return null;
  return { now: now.toISOString(), track: trackView(t, s), readiness: readiness(t, s, now), ...reviewsOf(s), exams: examResultsOf(t).filter((r) => r.studentId === studentId) };
}

/** Latest first. For the staff and the instructor: the student only gets the decision (AffiReadiness.review). */
const reviewsOf = (s: StudentRecord) => ({ reviews: [...(trackOf(s).reviews ?? [])].reverse(), reviewRequest: trackOf(s).reviewRequest ?? null });

/** « Demander un bilan »: at any time, whatever the hours. Shown to the instructors on the student's lessons. */
export function writeRequestReview(tenantSlug: string, actor: User, studentId: string, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return NOT_FOUND_STUDENT;
  if (s.profile.archived) return { ok: false, code: "archive", error: "Le dossier est archivé." };
  if (s.profile.training === "B") return { ok: false, code: "profil", error: "Ce bilan concerne la conduite accompagnée ou supervisée." };
  const track = ensureTrack(s);
  if (track.affi && !affiRevision(t, s)) return { ok: false, code: "deja_validee", error: "L'AFFI est déjà générée." };
  if (track.reviewRequest) return { ok: false, code: "deja", error: `Un bilan est déjà demandé depuis le ${formatDate(track.reviewRequest.at)}.` };
  track.reviewRequest = { at: now.toISOString(), by: fullName(actor) };
  logAudit(t, fullName(actor), "eleves", `Bilan de fin de formation de ${fullName(s.profile)} demandé`, now);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// The attestation as a document: the kept version, never today's file

const subjectOf = (t: TenantState, s: StudentRecord, now: Date): AffiSubject => {
  const { legalName, address } = readSchoolIdentity(t.slug, now);
  return {
    studentName: fullName(s.profile),
    fileReference: fileReferenceOf(t, s.profile.id),
    training: licenceLabel(s.profile.training, s.profile.gearbox),
    school: { name: legalName, address: `${address.line1}, ${address.postalCode} ${address.city}` },
  };
};

export type AffiDocument = { affi: AffiRecord; subject: AffiSubject };

function affiDocument(t: TenantState, s: StudentRecord, version: number | null, now: Date): AffiDocument | null {
  const { affi: current, affiHistory = [] } = trackOf(s);
  const affi = version === null ? current : [...affiHistory, current].find((a) => a && (a.version ?? 1) === version);
  return affi ? { affi, subject: affi.subject ?? subjectOf(t, s, now) } : null;
}

export function readStudentAffi(userId: string, version: number | null, now: Date): AffiDocument | null {
  const { t, s } = studentContext(userId, now);
  return affiDocument(t, s, version, now);
}

export function readStaffAffi(tenantSlug: string, studentId: string, version: number | null, now: Date): AffiDocument | null {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  return s ? affiDocument(t, s, version, now) : null;
}

/** From one of the instructor's own lessons. */
export function readInstructorAffi(tenantSlug: string, instructorId: string, lessonId: string, version: number | null, now: Date): AffiDocument | null {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(ownLesson(t, instructorId, lessonId)?.studentId ?? "");
  return s ? affiDocument(t, s, version, now) : null;
}

const PROFILE_NAMES = { B: "formation traditionnelle (B)", AAC: "conduite accompagnée (AAC)", CS: "conduite supervisée (CS)" } as const;
const PLANNABLE_STEPS: TrainingStepId[] = ["evaluation_initiale", "code", "conduite", "rdv_pedagogique", "livret_remc", "examen_code", "affi", "rdv_prealable"];

/** Saves or removes a target date for a milestone in the staff-side student livret. */
export function writeTrainingStepDate(
  tenantSlug: string,
  actor: User,
  studentId: string,
  stepId: TrainingStepId,
  targetDate: string | null,
  now: Date,
): ActionResult<{ changed: boolean }> {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return NOT_FOUND_STUDENT;
  if (s.profile.archived) return { ok: false, code: "archive", error: "Le dossier est archivé : ses étapes ne peuvent plus être planifiées." };
  if (!PLANNABLE_STEPS.includes(stepId) || (s.profile.training === "B" && (stepId === "affi" || stepId === "rdv_prealable"))) {
    return { ok: false, code: "etape", error: "Cette étape ne peut pas être planifiée pour ce parcours." };
  }

  let normalizedDate: string | null = null;
  if (targetDate !== null) {
    normalizedDate = normalizeDate(targetDate);
    if (!normalizedDate || normalizedDate !== targetDate) {
      return { ok: false, code: "date", error: "Choisissez une date valide dans le calendrier." };
    }
    if (normalizedDate < dayKey(now.toISOString())) {
      return { ok: false, code: "date_passee", error: "La date cible doit être aujourd’hui ou dans le futur." };
    }
    const blockers = stepId === "examen_code" ? examBlockersOf(s) : [];
    if (blockers.length > 0) return EXAM_BLOCKED(blockers);
  }

  const track = ensureTrack(s);
  const currentDate = track.plannedStepDates?.[stepId] ?? null;
  if (currentDate === normalizedDate) return { ok: true, data: { changed: false } };
  track.plannedStepDates ??= {};
  if (normalizedDate) track.plannedStepDates[stepId] = normalizedDate;
  else delete track.plannedStepDates[stepId];
  logAudit(
    t,
    fullName(actor),
    "eleves",
    `Étape « ${stepId} » de ${fullName(s.profile)} ${normalizedDate ? `planifiée au ${formatDate(parisDateTime(normalizedDate, 12).toISOString())}` : "retirée du planning"}`,
    now,
  );
  return { ok: true, data: { changed: true } };
}

/**
 * Profile, gearbox and code (ETG) of a student. Codes: "introuvable", "invalide" (fieldErrors
 * profile, gearbox, codeObtainedAt). AAC from 15, CS from 18; the code date is a real past date.
 * Switching a minor with a legal guardian to AAC / CS makes the guardian the first accompagnateur.
 */
export function writeTraining(
  tenantSlug: string,
  actor: User,
  studentId: string,
  input: TrainingInput,
  now: Date,
): ActionResult<{ track: TrainingTrack; changed: boolean }> {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return NOT_FOUND_STUDENT;

  const fieldErrors: Record<string, string> = {};
  const age = ageAt(s.profile.birthDate, now);
  if (!TRAINING_PROFILES.includes(input.profile)) fieldErrors.profile = "Choisissez le profil de formation : B, AAC ou CS.";
  else if (age < MINIMUM_AGE[input.profile]) {
    fieldErrors.profile =
      input.profile === "CS"
        ? `La conduite supervisée est ouverte dès ${MINIMUM_AGE.CS} ans : ${s.profile.firstName} a ${age} ans. Choisissez la conduite accompagnée (AAC).`
        : `La conduite accompagnée commence à ${MINIMUM_AGE.AAC} ans : ${s.profile.firstName} a ${age} ans.`;
  }
  if (!GEARBOXES.includes(input.gearbox)) fieldErrors.gearbox = "Choisissez la boîte de vitesses : manuelle ou automatique.";

  let codeDay: string | null = null;
  if (input.codeObtainedAt !== null) {
    codeDay = normalizeDate(String(input.codeObtainedAt));
    const today = dayKey(now.toISOString());
    if (!codeDay) fieldErrors.codeObtainedAt = "Indiquez la date d'obtention du code, au format JJ/MM/AAAA.";
    else if (codeDay > today) fieldErrors.codeObtainedAt = "La date d'obtention du code ne peut pas être dans le futur.";
    else if (codeDay <= s.profile.birthDate.slice(0, 10)) fieldErrors.codeObtainedAt = "Cette date est avant la naissance de l'élève : vérifiez l'année.";
  }
  if (Object.keys(fieldErrors).length > 0) {
    const count = Object.keys(fieldErrors).length;
    return { ok: false, code: "invalide", error: count > 1 ? `${count} champs sont à corriger.` : "Un champ est à corriger.", fieldErrors };
  }

  const track = ensureTrack(s);
  const before = { profile: s.profile.training, gearbox: s.profile.gearbox, code: track.codeObtainedAt ? dayKey(track.codeObtainedAt) : null };
  const changes: string[] = [];
  if (before.profile !== input.profile) changes.push(`profil ${PROFILE_NAMES[before.profile]} → ${PROFILE_NAMES[input.profile]}`);
  if (before.gearbox !== input.gearbox) changes.push(`boîte ${before.gearbox} → ${input.gearbox}`);
  if (before.code !== codeDay) changes.push(codeDay ? `code (ETG) obtenu le ${formatDate(parisDateTime(codeDay, 12).toISOString())}` : "code (ETG) non obtenu");

  s.profile = { ...s.profile, training: input.profile, gearbox: input.gearbox, licence: licenceLabel(input.profile, input.gearbox) };
  if (before.code !== codeDay) track.codeObtainedAt = codeDay ? parisDateTime(codeDay, 12).toISOString() : null;
  const welcomed = welcomeGuardianAsAccompagnateur(s);
  if (welcomed) changes.push("représentant légal ajouté aux accompagnateurs");
  if (changes.length > 0) logAudit(t, fullName(actor), "eleves", `Formation de ${fullName(s.profile)} : ${changes.join(", ")}`, now);
  return { ok: true, data: { track: trackView(t, s), changed: changes.length > 0 } };
}

/** Codes: "introuvable", "profil" (B student), "limite" (5 at most), "invalide" (fieldErrors name, relationship, phone), "doublon". */
export function writeAddAccompagnateur(
  tenantSlug: string,
  actor: User,
  studentId: string,
  input: AccompagnateurInput,
  now: Date,
): ActionResult<{ track: TrainingTrack }> {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return NOT_FOUND_STUDENT;
  if (s.profile.training === "B") {
    return { ok: false, code: "profil", error: "Les accompagnateurs concernent la conduite accompagnée (AAC) ou supervisée (CS)." };
  }
  const list = trackOf(s).accompagnateurs;
  if (list.length >= MAX_ACCOMPAGNATEURS) {
    return { ok: false, code: "limite", error: `${MAX_ACCOMPAGNATEURS} accompagnateurs au plus : retirez-en un d'abord.` };
  }
  const fieldErrors: Record<string, string> = {};
  const name = cleanText(String(input.name ?? ""), 80);
  if (!name || name.length < 2) fieldErrors.name = String(input.name ?? "").trim() ? "Entre 2 et 80 caractères." : "Indiquez le prénom et le nom.";
  if (!RELATIONSHIPS.includes(input.relationship)) fieldErrors.relationship = "Choisissez le lien avec l'élève.";
  const phone = normalizePhone(String(input.phone ?? ""));
  if (!phone) {
    fieldErrors.phone = String(input.phone ?? "").trim()
      ? "Numéro invalide : 10 chiffres commençant par 0, ou +33."
      : "Indiquez le numéro de téléphone.";
  }
  if (Object.keys(fieldErrors).length > 0 || !name || !phone) {
    const count = Object.keys(fieldErrors).length;
    return { ok: false, code: "invalide", error: count > 1 ? `${count} champs sont à corriger.` : "Un champ est à corriger.", fieldErrors };
  }
  if (list.some((a) => a.name.toLowerCase() === name.toLowerCase())) {
    return { ok: false, code: "doublon", error: `${name} est déjà accompagnateur.`, fieldErrors: { name: `${name} est déjà dans la liste.` } };
  }
  ensureTrack(s).accompagnateurs.push({ id: nextAccompagnateurId(s), name, relationship: input.relationship, phone });
  logAudit(t, fullName(actor), "eleves", `Fiche de ${fullName(s.profile)} modifiée : accompagnateur ajouté`, now);
  return { ok: true, data: { track: trackView(t, s) } };
}

/** Codes: "introuvable". The rendez-vous préalable keeps the name it was recorded with. */
export function writeRemoveAccompagnateur(
  tenantSlug: string,
  actor: User,
  studentId: string,
  accompagnateurId: string,
  now: Date,
): ActionResult<{ track: TrainingTrack }> {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return NOT_FOUND_STUDENT;
  const track = ensureTrack(s);
  const index = track.accompagnateurs.findIndex((a) => a.id === accompagnateurId);
  if (index < 0) return { ok: false, code: "introuvable", error: "Cet accompagnateur n'est plus dans la liste." };
  track.accompagnateurs.splice(index, 1);
  logAudit(t, fullName(actor), "eleves", `Fiche de ${fullName(s.profile)} modifiée : accompagnateur retiré`, now);
  return { ok: true, data: { track: trackView(t, s) } };
}

// ---------------------------------------------------------------------------
// Instructor (PWA moniteur)

function ownLesson(t: TenantState, instructorId: string, lessonId: string): Lesson | null {
  return t.lessons.find((l) => l.id === lessonId && l.instructor?.id === instructorId) ?? null;
}

const isLiveDriving = (l: Lesson) =>
  l.type === "conduite" && (l.status === "confirme" || l.status === "attente_paiement" || l.status === "effectue");

function rdvBlock(s: StudentRecord, lesson: Lesson, now: Date): RdvPrealableBlock | null {
  const track = trackOf(s);
  if (track.rdvPrealable) return "deja";
  if (!track.affi) return "affi";
  if (!isLiveDriving(lesson)) return "lecon";
  if (lesson.durationHours < RDV_PREALABLE_HOURS) return "duree";
  if (dayKey(lesson.start) > dayKey(now.toISOString())) return "a_venir";
  return null;
}

/** The AAC / CS track of the student of one of the instructor's lessons; null for a B student or another instructor's lesson. */
export function readInstructorTraining(tenantSlug: string, instructorId: string, lessonId: string, now: Date): InstructorTraining | null {
  const t = tenantState(tenantSlug, now);
  const lesson = ownLesson(t, instructorId, lessonId);
  const s = lesson ? t.students.get(lesson.studentId) : undefined;
  if (!lesson || !s || s.profile.training === "B") return null;
  const track = trackOf(s);
  return {
    now: now.toISOString(),
    lessonId: lesson.id,
    student: { id: s.profile.id, firstName: s.profile.firstName, lastName: s.profile.lastName },
    profile: s.profile.training,
    gearbox: s.profile.gearbox,
    phase: phaseOf(s),
    readiness: readiness(t, s, now),
    affi: track.affi,
    affiRevision: affiRevision(t, s),
    ...reviewsOf(s),
    authorizationIssue: instructorIssue(tenantSlug, instructorId, now),
    subject: subjectOf(t, s, now),
    rdvPrealable: track.rdvPrealable,
    accompagnateurs: track.accompagnateurs.map(({ id, name, relationship }) => ({ id, name, relationship })),
    rdvPrealableBlock: rdvBlock(s, lesson, now),
    lessonDurationHours: lesson.durationHours,
    lessonKind: lessonKindOf(s, lesson),
    lessonAfterAffi: !beforeAffi(lesson, track.affi),
    lessonKindChoices: kindChoices(s, lesson),
  };
}

const LESSON_KIND_CHOICES: LessonKindChoice[] = ["conduite", "conduite_accompagnateur", "rdv_pedagogique"];

/** Why a kind cannot be recorded on this lesson, or null. */
function kindBlock(s: StudentRecord, lesson: Lesson, kind: LessonKindChoice): "lecon" | "rdv_prealable" | "affi" | null {
  if (!isLiveDriving(lesson)) return "lecon";
  const track = trackOf(s);
  if (track.lessonKinds[lesson.id] === "rdv_prealable") return "rdv_prealable";
  if (kind === "rdv_pedagogique" && (!track.affi || beforeAffi(lesson, track.affi))) return "affi";
  return null;
}

function kindChoices(s: StudentRecord, lesson: Lesson): LessonKindChoice[] {
  return LESSON_KIND_CHOICES.filter((kind) => kindBlock(s, lesson, kind) === null);
}

const KIND_BLOCK_ERRORS = {
  lecon: "La nature se choisit sur une leçon de conduite confirmée ou effectuée.",
  rdv_prealable: "Cette leçon est le rendez-vous préalable de l'élève : sa nature ne change plus.",
  affi: "Le rendez-vous pédagogique a lieu pendant la conduite accompagnée ou supervisée : sur une leçon après le jour de l'AFFI.",
} as const;

const KIND_NAMES: Record<LessonKindChoice, string> = {
  conduite: "leçon de conduite",
  conduite_accompagnateur: "leçon de conduite avec accompagnateur",
  rdv_pedagogique: "rendez-vous pédagogique",
};

/**
 * The instructor records the nature of a driving lesson of an AAC / CS student, as the student's
 * "Mes parcours / Mes trajets" table shows it: with an accompagnateur, a rendez-vous pédagogique
 * (after the AFFI), or a plain lesson. A sub-kind of "conduite": balance, quota and planning are
 * unchanged. Codes: "introuvable", "profil", "invalide", "lecon", "rdv_prealable", "affi".
 */
export function writeLessonKind(
  tenantSlug: string,
  instructorId: string,
  author: string,
  lessonId: string,
  kind: LessonKindChoice,
  now: Date,
): ActionResult<{ kind: ParcoursLessonKind; studentName: string; changed: boolean }> {
  const t = tenantState(tenantSlug, now);
  const lesson = ownLesson(t, instructorId, lessonId);
  const s = lesson ? t.students.get(lesson.studentId) : undefined;
  if (!lesson || !s) return NOT_FOUND_LESSON;
  if (s.profile.training === "B") {
    return { ok: false, code: "profil", error: "La nature de la leçon concerne la conduite accompagnée ou supervisée." };
  }
  if (!LESSON_KIND_CHOICES.includes(kind)) {
    return { ok: false, code: "invalide", error: "Choisissez la nature de la leçon.", fieldErrors: { kind: "Choisissez la nature de la leçon." } };
  }
  const block = kindBlock(s, lesson, kind);
  if (block) return { ok: false, code: block, error: KIND_BLOCK_ERRORS[block] };
  const track = ensureTrack(s);
  const before = track.lessonKinds[lesson.id] ?? "conduite";
  if (kind === "conduite") delete track.lessonKinds[lesson.id];
  else track.lessonKinds[lesson.id] = kind;
  const changed = before !== kind;
  if (changed) logAudit(t, author, "eleves", `Leçon de ${fullName(s.profile)} du ${formatDate(lesson.start)} : ${KIND_NAMES[kind]}`, now);
  return { ok: true, data: { kind: lessonKindOf(s, lesson), studentName: fullName(s.profile), changed } };
}

const instructorIssue = (slug: string, instructorId: string, now: Date) =>
  authorizationIssue(authorizationOf(officeContext(slug, now).state, instructorId), dayKey(now.toISOString()));

/** What the review and the AFFI both need: an AAC / CS student, a usable lesson, an instructor allowed to teach, no AFFI that still stands. */
function affiContext(t: TenantState, instructorId: string, lessonId: string, now: Date): { ok: true; lesson: Lesson; s: StudentRecord } | Failure {
  const lesson = ownLesson(t, instructorId, lessonId);
  const s = lesson ? t.students.get(lesson.studentId) : undefined;
  if (!lesson || !s) return NOT_FOUND_LESSON;
  if (s.profile.training === "B") {
    return { ok: false, code: "profil", error: `${fullName(s.profile)} suit une formation traditionnelle (B) : l'AFFI concerne la conduite accompagnée ou supervisée.` };
  }
  if (lesson.status === "a_confirmer" || lesson.status === "annule") {
    return { ok: false, code: "lecon", error: "Le bilan et l'AFFI se font depuis une leçon confirmée ou effectuée de l'élève." };
  }
  const issue = instructorIssue(t.slug, instructorId, now);
  if (issue) return { ok: false, code: "autorisation", error: `${issue} L'auto-école la renseigne dans Réglages, Conformité.` };
  const affi = openAffi(t, s);
  if (affi) {
    return {
      ok: false,
      code: "deja_validee",
      error: `L'AFFI de ${fullName(s.profile)} a déjà été générée le ${formatDate(affi.validatedAt)} par ${fullName(affi.instructor)}.`,
    };
  }
  return { ok: true, lesson, s };
}

const REVIEW_MAX = 1000;

/** « Bilan de fin de formation », favourable or not, before or after the minimum hours. Codes: those of affiContext, "invalide". */
export function writeTrainingReview(
  tenantSlug: string,
  instructorId: string,
  author: string,
  lessonId: string,
  input: { favorable: boolean | null; comment: string },
  now: Date,
): ActionResult<{ review: TrainingReview; studentName: string }> {
  const t = tenantState(tenantSlug, now);
  const found = affiContext(t, instructorId, lessonId, now);
  if (!found.ok) return found;
  const { s, lesson } = found;
  if (typeof input.favorable !== "boolean") return { ok: false, code: "invalide", error: "Choisissez votre avis.", fieldErrors: { avis: "Choisissez votre avis." } };
  const comment = input.comment.trim() ? cleanText(input.comment, REVIEW_MAX) : "";
  if (comment === null) return { ok: false, code: "invalide", error: `${REVIEW_MAX} caractères au plus.`, fieldErrors: { comment: `${REVIEW_MAX} caractères au plus.` } };
  const track = ensureTrack(s);
  const reviews = (track.reviews ??= []);
  const review: TrainingReview = { id: `bilan-${s.profile.id}-${reviews.length + 1}`, at: now.toISOString(), instructor: lesson.instructor!, favorable: input.favorable, comment };
  reviews.push(review);
  track.reviewRequest = null;
  logAudit(t, author, "eleves", `Bilan de fin de formation de ${fullName(s.profile)} : ${input.favorable ? "favorable" : "défavorable"}`, now);
  return { ok: true, data: { review, studentName: fullName(s.profile) } };
}

/**
 * The instructor generates and signs the AFFI from a lesson of the student. Checked here whatever
 * the screen showed (`readiness`). The log book opens at once. When a counted lesson was corrected
 * since, a new version is made and the previous one is kept. Codes: those of affiContext,
 * "signature_invalide", "signature_trop_lourde", "prerequis" (the error lists what is missing).
 */
export function writeValidateAffi(
  tenantSlug: string,
  instructorId: string,
  author: string,
  lessonId: string,
  signatureDataUrl: string,
  now: Date,
): ActionResult<{ affi: AffiRecord; studentName: string }> {
  const t = tenantState(tenantSlug, now);
  const found = affiContext(t, instructorId, lessonId, now);
  if (!found.ok) return found;
  const { s, lesson } = found;
  const track = ensureTrack(s);
  const invalid = checkSignature(signatureDataUrl);
  if (invalid) return invalid;
  const current = readiness(t, s, now);
  if (!current.ready) {
    return { ok: false, code: "prerequis", error: `L'AFFI ne peut pas être générée : ${missingSentence(current)}.` };
  }
  const { ready: _ready, missing: _missing, ...prerequisites } = current;
  void _ready;
  void _missing;
  const lessons = initialTrainingLessons(t, s, null).map((l) => ({ id: l.id, start: l.start, hours: l.durationHours }));
  const previous = track.affi;
  if (previous) (track.affiHistory ??= []).push(previous);
  track.affi = {
    validatedAt: now.toISOString(),
    instructor: lesson.instructor!,
    prerequisites,
    signatureDataUrl,
    version: previous ? (previous.version ?? 1) + 1 : 1,
    lessons,
    subject: subjectOf(t, s, now),
  };
  logAudit(t, author, "eleves", `AFFI de ${fullName(s.profile)} générée${previous ? ` : version ${track.affi.version}, la précédente est conservée` : " : carnet de bord ouvert"}`, now);
  return { ok: true, data: { affi: track.affi, studentName: fullName(s.profile) } };
}

/**
 * The 2-hour rendez-vous préalable with an accompagnateur, recorded as done on the lesson it took
 * place in (that day or later). Codes: "introuvable", "profil", "deja", "affi", "lecon", "duree",
 * "a_venir", "invalide" (fieldErrors accompagnateur).
 */
export function writeRecordRdvPrealable(
  tenantSlug: string,
  instructorId: string,
  author: string,
  lessonId: string,
  accompagnateur: string,
  now: Date,
): ActionResult<{ rdvPrealable: RdvPrealableRecord; studentName: string }> {
  const t = tenantState(tenantSlug, now);
  const lesson = ownLesson(t, instructorId, lessonId);
  const s = lesson ? t.students.get(lesson.studentId) : undefined;
  if (!lesson || !s) return NOT_FOUND_LESSON;
  if (s.profile.training === "B") {
    return { ok: false, code: "profil", error: "Le rendez-vous préalable concerne la conduite accompagnée ou supervisée." };
  }
  const block = rdvBlock(s, lesson, now);
  if (block) return { ok: false, code: block, error: RDV_BLOCK_ERRORS[block] };
  const name = cleanText(String(accompagnateur ?? ""), 80);
  if (!name || name.length < 2) {
    return {
      ok: false,
      code: "invalide",
      error: "Indiquez l'accompagnateur présent.",
      fieldErrors: { accompagnateur: "Choisissez l'accompagnateur présent, ou écrivez son prénom et son nom." },
    };
  }
  const track = ensureTrack(s);
  track.rdvPrealable = {
    date: lesson.start,
    durationHours: lesson.durationHours,
    instructor: lesson.instructor!,
    accompagnateur: name,
    lessonId: lesson.id,
    recordedAt: now.toISOString(),
  };
  track.lessonKinds[lesson.id] = "rdv_prealable";
  logAudit(t, author, "eleves", `Rendez-vous préalable de ${fullName(s.profile)} enregistré`, now);
  return { ok: true, data: { rdvPrealable: track.rdvPrealable, studentName: fullName(s.profile) } };
}

const RDV_BLOCK_ERRORS: Record<RdvPrealableBlock, string> = {
  deja: "Le rendez-vous préalable de cet élève est déjà enregistré.",
  affi: "Le rendez-vous préalable a lieu après l'AFFI : validez d'abord l'attestation de fin de formation initiale.",
  lecon: "Le rendez-vous préalable s'enregistre sur une leçon de conduite confirmée ou effectuée.",
  duree: `Le rendez-vous préalable dure ${RDV_PREALABLE_HOURS} heures : enregistrez-le sur une leçon de ${RDV_PREALABLE_HOURS} h.`,
  a_venir: "Le rendez-vous préalable s'enregistre le jour du rendez-vous, une fois effectué.",
};
