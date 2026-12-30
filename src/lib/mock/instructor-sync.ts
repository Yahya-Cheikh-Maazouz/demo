// Mock of the backend's sync endpoint for the instructor's tablet (« Terrain », offline-first),
// client feedback of 23 Nov 2026 (M10–M12). Pages go through src/lib/api/moniteur.ts, never this
// file. What a real server does, simulated here:
//
// - Snapshot (« synchronisation matinale »): the instructor's lessons from J-1 to J+7 with what the
//   tablet needs of their students (never a balance amount), a version stamp, and `now`.
// - Batch of operations from the tablet's queue, applied in order, idempotent by `operationId`
//   (the processed ids are kept per school): a resent operation gets status "duplicate" and the
//   first answer. Per-operation results: "applied", "duplicate", "conflict" (CONFLICT_REVIEW or
//   SCHEDULE_UPDATED_BY_OFFICE) or "rejected" (invalid, not the instructor's), plus the consolidated
//   state of what the batch touched.
// - Conflict rules (client's PDF, « Règles de résolution des conflits »): the tablet has the final
//   say on how a lesson went, except when the office already invoiced / locked or closed it
//   (CONFLICT_REVIEW, recorded for the back-office instead of overwriting); a lesson the office
//   moved or cancelled after the tablet's snapshot gives SCHEDULE_UPDATED_BY_OFFICE (the tablet asks
//   the instructor to confirm and resends with the new version). Never overwritten silently.
// - The back-office resolves a recorded conflict: keep the office's version, or accept the tablet's
//   (the operation is applied then), logged in the audit journal.
// - « Planifier la prochaine leçon » / « + RDV » (online only): the instructor's free slots for one
//   of their active students over 15 days (the staff slot finder's rules) and the booking.

import { authorizationIssue, readSeal, signatureText } from "@/lib/closing-seal";
import { countsHours, instructorLabel } from "@/lib/planning-motifs";
import { createHash } from "node:crypto";
import { dayKey, formatDate, formatDateLong, formatHours, formatTime } from "@/lib/format";
import { addDays, parisDateTime, parisMinutes, weekdayOf } from "@/lib/paris-time";
import {
  FIELD_CANCEL_COMMENT_MAX,
  FIELD_CANCEL_REASONS,
  FIELD_DURATIONS,
  REMC_COMPETENCES,
  closingFingerprintText,
  isAbsenceReason,
  isFieldCancelReason,
  isRemcLevel,
  remcLevelLabel,
} from "@/lib/pedagogy";
import type {
  ActionResult,
  FieldCancelReason,
  FieldConflictCode,
  FieldLesson,
  FieldLessonStatus,
  FieldOperation,
  FieldOperationResult,
  FieldOperationType,
  FieldSignature,
  FieldSigner,
  FieldSnapshot,
  FieldStudent,
  FieldSyncClientState,
  FieldSyncResult,
  InstructorBookingInput,
  Lesson,
  NextLessonSlots,
  Permission,
  RemcCode,
  RemcLevel,
  SyncConflict,
  SyncConflictDecision,
} from "@/lib/types";
import { parseGrid } from "@/lib/school-grid";
import { readEvaluationStatus, readInstructorStudentEvaluation, writeValidateEvaluation } from "./evaluation";
import {
  NOT_ACTIVE_STUDENT,
  activeStudentOf,
  addMockExam,
  mockExamsOf,
  addObservation,
  addSchema,
  affiStatusOf,
  authorizationOf,
  balanceLightOf,
  conflictView,
  fieldHoursOf,
  fileIncompleteOf,
  hashText,
  instructorOf,
  instructorProfileOf,
  kindLabelOf,
  lessonVersionOf,
  markServed,
  normalizeMockExam,
  normalizeObservation,
  normalizeSchema,
  officeContext,
  proofOf,
  studentFiliere,
  syncStatusOf,
  touchSync,
  wasServed,
  type ConflictRecord,
  type OfficeState,
} from "./instructor-office";
import { fileReferenceOf } from "./contracts";
import { checkSignature, emargementOf, instructorContactOf, instructorLessonView } from "./instructor-space";
import { recordTabletSkills, sealLesson } from "./lesson-file";
import { remcCodeOf, remcSkillLabel } from "./remc";
import { fullName, logAudit, nextId, readFreeSlots, withHourBalanceChange, writeCreateLesson, type StudentRecord, type TenantState } from "./store";
import { livretRecordOf, readRemcGrid, writeRemcChanges } from "./student-space";
import { cleanText } from "./validators";

const HOUR_MS = 3_600_000;

/** Operations per batch: the tablet sends the rest in the next one. */
export const MAX_BATCH_OPERATIONS = 100;
/** The tablet's window: J-1 to J+7. */
const WINDOW = { before: 1, after: 7 };
/** « Planifier la prochaine leçon »: today and the next 14 days. */
const NEXT_LESSON_DAYS = 15;
// Every FieldOperationType (the Record makes TypeScript refuse a missing one).
const OPERATION_TYPES = Object.keys({
  LESSON_CHECKIN: true,
  REMC_SKILL_UPDATE: true,
  SCHEMA_SAVE: true,
  LESSON_COMPLETE_AND_SIGN: true,
  LESSON_CANCEL_FIELD: true,
  OBSERVATION_SAVE: true,
  MOCK_EXAM_SAVE: true,
  EVALUATION_PRACTICAL_VALIDATE: true,
  SCHEDULE_CONFLICT_WITHDRAW: true,
} satisfies Record<FieldOperationType, true>) as FieldOperationType[];
const OPERATION_ID = /^[\w-]{8,80}$/;
const FINGERPRINT = /^[0-9a-f]{64}$/i;
const SIGNATURE_STROKES_MAX = 60;
const SIGNATURE_POINTS_MAX = 600;
const REMC_CHANGES_MAX = 60;

type Outcome = {
  status: "applied" | "conflict" | "rejected";
  message: string;
  conflictCode?: FieldConflictCode;
  conflictId?: string;
  lessonId?: string;
  studentId?: string;
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The payload of an operation as received (untrusted JSON): a plain record, else {}. */
function payloadOf(operation: FieldOperation): Record<string, unknown> {
  const payload: unknown = operation.payload;
  return isRecord(payload) ? payload : {};
}

/** An ISO instant naming a real day ("2026-11-24T10:32:05.120Z", offsets allowed), else null. */
function isoOrNull(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

const studentName = (t: TenantState, studentId: string) => {
  const profile = t.students.get(studentId)?.profile;
  return profile ? fullName(profile) : "l'élève";
};

/** « jeudi 26 novembre à 16:00 ». */
const when = (iso: string) => `${formatDateLong(iso).toLowerCase()} à ${formatTime(iso)}`;

// ---------------------------------------------------------------------------
// Views

function fieldStatusOf(state: OfficeState, lesson: Lesson, now: Date): FieldLessonStatus {
  if (lesson.status === "annule") return "annulee";
  if (lesson.status === "effectue") return "cloturee";
  if (lesson.status === "a_confirmer") return "a_confirmer";
  if (lesson.status === "a_replanifier") return "a_replanifier";
  return state.checkins.has(lesson.id) || lesson.start <= now.toISOString() ? "en_cours" : "a_venir";
}

/** « Objectif prioritaire de la séance »: the lesson's goal, else the note of the student's last lesson. */
function goalOf(t: TenantState, s: StudentRecord | undefined, lesson: Lesson, now: Date): FieldLesson["goal"] {
  if (lesson.objective) return { text: lesson.objective, source: "preparation" };
  if (!s) return null;
  const last = t.lessons
    .filter((l) => l.studentId === lesson.studentId && l.status === "effectue" && l.start < lesson.start)
    .sort((a, b) => b.start.localeCompare(a.start))[0];
  if (last?.report?.observations) return { text: last.report.observations, source: "derniere_seance" };
  const observation = livretRecordOf(t, s, now).observations.find((o) => o.text && o.date < lesson.start);
  return observation ? { text: observation.text, source: "derniere_seance" } : null;
}

export function fieldLessonView(t: TenantState, state: OfficeState, lesson: Lesson, now: Date): FieldLesson {
  const s = t.students.get(lesson.studentId);
  const prep = state.preparations.get(lesson.id);
  return {
    ...instructorLessonView(t, lesson),
    version: lessonVersionOf(lesson),
    fieldStatus: fieldStatusOf(state, lesson, now),
    kindLabel: kindLabelOf(s, lesson),
    filiere: s ? studentFiliere(s) : "B",
    goal: goalOf(t, s, lesson, now),
    prepNotes: prep?.notes ?? "",
    plannedInstructor: lesson.initialInstructor && lesson.initialInstructor.id !== lesson.instructor?.id ? { ...lesson.initialInstructor } : null,
    readyForTabletAt: prep?.readyForTabletAt ?? null,
    checkedInAt: state.checkins.get(lesson.id) ?? null,
    proof: proofOf(t, state, lesson),
    locked: state.locks.has(lesson.id),
  };
}

export function fieldStudentView(t: TenantState, state: OfficeState, s: StudentRecord, now: Date): FieldStudent {
  const guardian = s.profile.isMinor ? s.profile.legalGuardian : null;
  return {
    id: s.profile.id,
    fileReference: fileReferenceOf(t, s.profile.id),
    firstName: s.profile.firstName,
    lastName: s.profile.lastName,
    filiere: studentFiliere(s),
    licence: s.profile.licence,
    ...instructorContactOf(s),
    neph: s.profile.neph,
    hours: fieldHoursOf(t, s, now),
    balance: balanceLightOf(t, s, now),
    fileIncomplete: fileIncompleteOf(s),
    remc: readRemcGrid(t, s, now),
    schemas: state.schemas.filter((x) => x.studentId === s.profile.id).map((x) => structuredClone(x)),
    observations: livretRecordOf(t, s, now)
      .observations.slice(0, 10)
      .map((o) => structuredClone(o)),
    mockExams: mockExamsOf(state, s.profile.id).slice(0, 3),
    evaluationStatus: readEvaluationStatus(t.slug, s.profile.id, now),
    affi: affiStatusOf(t, s, now),
    signers: guardian ? ["eleve", "representant_legal"] : ["eleve"],
    legalGuardianName: guardian?.name ?? null,
  };
}

/** The instructor's lessons of the window, in time order. */
function windowLessons(t: TenantState, instructorId: string, now: Date): { from: string; to: string; lessons: Lesson[] } {
  const today = dayKey(now.toISOString());
  const from = addDays(today, -WINDOW.before);
  const to = addDays(today, WINDOW.after);
  const start = parisDateTime(from).getTime();
  const end = parisDateTime(addDays(to, 1)).getTime();
  const lessons = t.lessons
    .filter((l) => l.instructor?.id === instructorId && Date.parse(l.start) >= start && Date.parse(l.start) < end)
    .sort((a, b) => a.start.localeCompare(b.start));
  return { from, to, lessons };
}

/** Changes with any lesson of the window or any student data of it. */
function versionOf(lessons: FieldLesson[], students: FieldStudent[]): string {
  return `s${hashText(
    JSON.stringify([
      lessons.map((l) => [l.id, l.version, l.checkedInAt, l.readyForTabletAt, l.proof?.receivedAt ?? null, l.goal?.text ?? null, l.light]),
      students.map((s) => [s.id, s.remc.updatedAt, s.remc.percent, s.schemas.length, s.observations[0]?.id ?? null, s.mockExams.length, s.hours.done, s.balance.color]),
    ]),
  )}`;
}

function snapshotParts(t: TenantState, state: OfficeState, instructorId: string, now: Date) {
  const window = windowLessons(t, instructorId, now);
  const lessons = window.lessons.map((l) => fieldLessonView(t, state, l, now));
  const studentIds = [...new Set(window.lessons.map((l) => l.studentId))];
  const students = studentIds
    .map((id) => t.students.get(id))
    .filter((s): s is StudentRecord => s !== undefined && !s.profile.archived)
    .map((s) => fieldStudentView(t, state, s, now));
  return { ...window, lessons, students, version: versionOf(lessons, students) };
}

/**
 * « Synchronisation matinale »: the instructor's window (J-1 to J+7). `record`: this read is the
 * tablet's sync (its time and the reported queue are kept for the Bureau's header).
 */
export function readFieldSnapshot(
  tenantSlug: string,
  instructorId: string,
  now: Date,
  options: { record?: boolean; client?: FieldSyncClientState } = {},
): FieldSnapshot {
  const { t, state } = officeContext(tenantSlug, now);
  if (options.record) touchSync(state, instructorId, now, options.client);
  const { from, to, lessons, students, version } = snapshotParts(t, state, instructorId, now);
  markServed(state, instructorId, { lessons: lessons.map((l) => l.id), students: students.map((s) => s.id) });
  return {
    now: now.toISOString(),
    version,
    from,
    to,
    profile: instructorProfileOf(t, instructorId, now),
    lessons,
    students,
    sync: syncStatusOf(state, instructorId),
  };
}

// ---------------------------------------------------------------------------
// Conflicts

function recordConflict(
  t: TenantState,
  state: OfficeState,
  instructorId: string,
  operation: FieldOperation,
  code: FieldConflictCode,
  reason: string,
  tabletSummary: string,
  lessonId: string | null,
  studentId: string | null,
  now: Date,
): string {
  // The instructor resent the same thing: one open conflict per lesson (or student) and operation type.
  const open = state.conflicts.find(
    (c) =>
      c.status === "ouvert" &&
      c.instructorId === instructorId &&
      c.code === code &&
      c.operation.type === operation.type &&
      c.lessonId === lessonId &&
      c.studentId === studentId,
  );
  if (open) {
    open.operation = structuredClone(operation);
    open.reason = reason;
    open.tabletSummary = tabletSummary;
    return open.id;
  }
  const record: ConflictRecord = {
    id: nextId(t, "conflit"),
    code,
    status: "ouvert",
    createdAt: now.toISOString(),
    instructorId,
    studentId,
    lessonId,
    operation: structuredClone(operation),
    tabletSummary,
    reason,
    resolution: null,
  };
  state.conflicts.unshift(record);
  return record.id;
}

/** An operation applied after a SCHEDULE_UPDATED_BY_OFFICE: the open conflict is settled by the instructor. */
function settleRescheduled(state: OfficeState, instructorId: string, lessonId: string, type: FieldOperationType, by: string, now: Date) {
  for (const c of state.conflicts) {
    if (c.status === "ouvert" && c.code === "SCHEDULE_UPDATED_BY_OFFICE" && c.instructorId === instructorId && c.lessonId === lessonId && c.operation.type === type) {
      c.status = "resolu";
      c.resolution = { decision: "repris_par_moniteur", at: now.toISOString(), by };
    }
  }
}

function conflict(
  t: TenantState,
  state: OfficeState,
  instructorId: string,
  operation: FieldOperation,
  code: FieldConflictCode,
  message: string,
  summary: string,
  ids: { lessonId: string | null; studentId: string | null },
  now: Date,
  options: { record?: boolean } = {},
): Outcome {
  const conflictId = options.record === false ? undefined : recordConflict(t, state, instructorId, operation, code, message, summary, ids.lessonId, ids.studentId, now);
  return {
    status: "conflict",
    conflictCode: code,
    conflictId,
    message,
    lessonId: ids.lessonId ?? undefined,
    studentId: ids.studentId ?? undefined,
  };
}

const rejected = (message: string, ids: { lessonId?: string; studentId?: string } = {}): Outcome => ({ status: "rejected", message, ...ids });

// ---------------------------------------------------------------------------
// Payload checks

function checkFieldSignature(value: unknown): FieldSignature | null {
  if (!isRecord(value)) return null;
  if (value.format === "png") {
    return typeof value.dataUrl === "string" && checkSignature(value.dataUrl) === null ? { format: "png", dataUrl: value.dataUrl } : null;
  }
  if (value.format !== "strokes" || !Array.isArray(value.strokes) || value.strokes.length === 0 || value.strokes.length > SIGNATURE_STROKES_MAX) return null;
  // Kept exactly as signed (the fingerprint covers these values): checked, never rounded nor clamped.
  const strokes: Array<Array<[number, number]>> = [];
  let points = 0;
  const inPad = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1;
  for (const stroke of value.strokes) {
    if (!Array.isArray(stroke) || stroke.length === 0) return null;
    const list: Array<[number, number]> = [];
    for (const p of stroke) {
      if (!Array.isArray(p) || p.length !== 2 || !inPad(p[0]) || !inPad(p[1])) return null;
      list.push([p[0], p[1]]);
    }
    points += list.length;
    strokes.push(list);
  }
  // A signature is drawn: at least a few points.
  return points >= 4 && points <= SIGNATURE_POINTS_MAX ? { format: "strokes", strokes } : null;
}

type LessonPayload = { lessonId: string; lessonVersion: string };

function lessonPayload(payload: unknown): LessonPayload | null {
  if (!isRecord(payload) || typeof payload.lessonId !== "string" || typeof payload.lessonVersion !== "string") return null;
  if (!/^[\w:.-]{1,160}$/.test(payload.lessonId) || payload.lessonVersion.length > 40) return null;
  return { lessonId: payload.lessonId, lessonVersion: payload.lessonVersion };
}

/** The lesson of a lesson operation: the instructor's, or a conflict (given to someone else), or rejected. */
function lessonOf(
  t: TenantState,
  state: OfficeState,
  instructorId: string,
  operation: FieldOperation,
  payload: LessonPayload,
  now: Date,
  options: { record: boolean },
): Lesson | Outcome {
  const lesson = t.lessons.find((l) => l.id === payload.lessonId);
  if (!lesson) return rejected("Cette leçon est introuvable : elle a peut-être été supprimée.", { lessonId: payload.lessonId });
  if (lesson.instructor?.id !== instructorId) {
    // Never one of this instructor's lessons: nothing about it is told (date, other instructor), nothing is recorded.
    if (!wasServed(state, instructorId, "lessons", lesson.id)) return rejected(NOT_YOUR_LESSON);
    // The office gave the lesson to another instructor (or made it a code lesson in a room) after the tablet's snapshot.
    return conflict(
      t,
      state,
      instructorId,
      operation,
      "SCHEDULE_UPDATED_BY_OFFICE",
      lesson.instructor
        ? `Le secrétariat a confié la leçon du ${when(lesson.start)} à ${instructorLabel(lesson)} : elle n'est plus dans votre planning.`
        : `Le secrétariat a passé la leçon du ${when(lesson.start)} en cours de code en salle : elle n'est plus dans votre planning.`,
      summaryOf(t, operation),
      { lessonId: lesson.id, studentId: lesson.studentId },
      now,
      { record: options.record },
    );
  }
  return lesson;
}

const NOT_YOUR_LESSON = "Cette leçon est introuvable dans votre planning.";

const isOutcome = (value: Lesson | Outcome): value is Outcome => "status" in value && "message" in value && !("instructor" in value);

/** The office moved the lesson (start, end) since the tablet's snapshot. */
const moved = (lesson: Lesson, payload: LessonPayload) =>
  lesson.status !== "annule" && lesson.status !== "effectue" && lesson.status !== "a_replanifier" && lessonVersionOf(lesson) !== payload.lessonVersion;

/**
 * A lesson « À replanifier » (an unavailability rule took it out of the planning: vehicle in
 * maintenance, instructor away, agency closed) frees its resources until the office re-plans it:
 * nothing is started, closed, signed nor cancelled on it from the field.
 */
const replanMessage = (lesson: Lesson, action: string) =>
  `Le secrétariat a retiré la leçon du ${when(lesson.replan?.previousStart ?? lesson.start)} du planning${lesson.replan ? ` (indisponibilité « ${lesson.replan.reason} »)` : ""} : elle sera replanifiée. ${action}`;

/** What the tablet sent, in French, for the back-office. */
function summaryOf(t: TenantState, operation: FieldOperation): string {
  const p = payloadOf(operation);
  const at = isoOrNull(operation.clientTimestamp);
  const stamp = at ? ` le ${formatDate(at)} à ${formatTime(at)}` : "";
  switch (operation.type) {
    case "LESSON_CHECKIN":
      return `Début de séance${stamp}`;
    case "LESSON_COMPLETE_AND_SIGN": {
      const signer = p.signer === "representant_legal" ? "le représentant légal" : "l'élève";
      const name = typeof p.signerName === "string" ? ` (${p.signerName})` : "";
      const hours = typeof p.durationHours === "number" ? `, ${formatHours(p.durationHours)}` : "";
      return `Clôture signée par ${signer}${name}${hours}${stamp}`;
    }
    case "LESSON_CANCEL_FIELD": {
      const reason = FIELD_CANCEL_REASONS.find((r) => r.id === p.reason)?.label ?? "Annulation";
      const comment = typeof p.comment === "string" && p.comment.trim() ? ` — « ${p.comment.trim()} »` : "";
      return `${reason}${comment}${stamp}`;
    }
    case "REMC_SKILL_UPDATE": {
      const changes = Array.isArray(p.changes) ? p.changes.filter(isRecord) : [];
      const list = changes
        .filter((c) => typeof c.skillId === "string" && isRemcLevel(c.level))
        .map((c) => `${remcSkillLabel(c.skillId as string)} → ${remcLevelLabel(c.level as RemcLevel)}`);
      return `Livret REMC${stamp} : ${list.join(" ; ") || "aucun niveau lisible"}`;
    }
    case "SCHEMA_SAVE":
      return `Schéma « ${typeof p.title === "string" ? p.title : "sans titre"} »${stamp}`;
    case "OBSERVATION_SAVE":
      return `Observation${stamp}`;
    case "MOCK_EXAM_SAVE":
      return `Examen blanc${stamp}`;
    case "EVALUATION_PRACTICAL_VALIDATE": {
      const { hours } = parseGrid(p).decision;
      return `Grille de l'évaluation de départ${stamp}${hours ? ` : ${hours} h retenues` : ""}`;
    }
    case "SCHEDULE_CONFLICT_WITHDRAW":
      return `Saisie retirée de la tablette${stamp}`;
  }
}

/** First field error of a normalization failure, or its message. */
const firstError = (failure: { error: string; fieldErrors?: Record<string, string> }) => Object.values(failure.fieldErrors ?? {})[0] ?? failure.error;

// ---------------------------------------------------------------------------
// Applying the lesson operations (also when the office accepts the tablet's version)

type CompletionPayload = {
  durationHours: number;
  signer: FieldSigner;
  signerName: string;
  studentSignature: FieldSignature;
  instructorSignature: FieldSignature;
  signedAtLocal: string;
  fingerprint: string;
  sealed?: string;
};

const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
/** The frozen text of a closing: names, remarks and two digests, never the drawings. */
const SEALED_MAX = 40_000;

function completionPayload(t: TenantState, instructorId: string, lesson: Lesson | null, payload: unknown): CompletionPayload | string {
  if (!isRecord(payload)) return "Clôture illisible.";
  const durationHours = payload.durationHours;
  if (typeof durationHours !== "number" || !FIELD_DURATIONS.includes(durationHours)) return "Durée effective invalide : 1 h, 1 h 30 ou 2 h.";
  const signer = payload.signer;
  if (signer !== "eleve" && signer !== "representant_legal") return "Indiquez qui signe pour l'élève.";
  const profile = lesson ? t.students.get(lesson.studentId)?.profile : undefined;
  if (signer === "representant_legal" && !(profile?.isMinor && profile.legalGuardian)) {
    return "Seul l'élève signe : le représentant légal ne signe que pour un élève mineur.";
  }
  // The name as signed (the fingerprint covers it): a well-formed one only, kept as is.
  const signerName = typeof payload.signerName === "string" && cleanText(payload.signerName, 120) === payload.signerName ? payload.signerName : null;
  if (!signerName) return "Nom du signataire manquant.";
  const studentSignature = checkFieldSignature(payload.studentSignature);
  if (!studentSignature) return "La signature de l'élève n'a pas pu être lue : faites-le signer à nouveau.";
  const instructorSignature = checkFieldSignature(payload.instructorSignature);
  if (!instructorSignature) return "Votre signature n'a pas pu être lue : signez à nouveau.";
  const signedAtLocal = typeof payload.signedAtLocal === "string" && isoOrNull(payload.signedAtLocal) ? payload.signedAtLocal : null;
  if (!signedAtLocal) return "Horodatage local manquant.";
  if (typeof payload.fingerprint !== "string" || !FINGERPRINT.test(payload.fingerprint)) return "Empreinte SHA-256 invalide.";
  const fingerprint = payload.fingerprint.toLowerCase();
  // The server computes the fingerprint again over what it received (contract for the backend): a
  // proof stored at the office always matches its fingerprint.
  if (lesson) {
    const altered = "Empreinte SHA-256 invalide : la séance signée a été modifiée après la signature. Faites signer à nouveau.";
    if (payload.sealed === undefined) {
      // Closed before the frozen version existed, and still queued on the device.
      const text = closingFingerprintText({ lessonId: lesson.id, studentId: lesson.studentId, durationHours, signer, signerName, signedAtLocal, studentSignature, instructorSignature });
      if (sha256(text) !== fingerprint) return altered;
    } else {
      const sealed = typeof payload.sealed === "string" && payload.sealed.length <= SEALED_MAX ? payload.sealed : "";
      const seal = readSeal(sealed);
      if (!seal || sha256(sealed) !== fingerprint) return altered;
      const [student, teacher] = seal.agreements;
      const same =
        seal.lessonId === lesson.id &&
        seal.studentId === lesson.studentId &&
        seal.instructor.id === instructorId &&
        seal.durationMinutes === durationHours * 60 &&
        seal.closedAt === signedAtLocal &&
        student.role === signer &&
        student.name === signerName &&
        student.sha256 === sha256(signatureText(studentSignature)) &&
        teacher.role === "moniteur" &&
        teacher.sha256 === sha256(signatureText(instructorSignature));
      if (!same) return altered;
      if (!seal.authorization.number) return "Autorisation d'enseigner manquante : le gérant la complète dans Réglages, puis la séance se clôture.";
      return { durationHours, signer, signerName, studentSignature, instructorSignature, signedAtLocal, fingerprint, sealed };
    }
  }
  return { durationHours, signer, signerName, studentSignature, instructorSignature, signedAtLocal, fingerprint };
}

/**
 * The lesson becomes « Effectuée » with its real duration, signed on the tablet: the staff planning
 * reads « Effectué · signé » (presence declared by the instructor when the proof reached the
 * office); hours réalisées follow (M3).
 */
function applyCompletion(t: TenantState, state: OfficeState, instructorId: string, lesson: Lesson, p: CompletionPayload, now: Date): void {
  const receivedAt = now.toISOString();
  const instructorName = fullName(instructorOf(t, instructorId));
  withHourBalanceChange(t, lesson.studentId, now, () => {
    lesson.status = "effectue";
    lesson.durationHours = p.durationHours;
    lesson.end = new Date(Date.parse(lesson.start) + p.durationHours * HOUR_MS).toISOString();
    lesson.chargedHours = undefined;
  });
  lesson.noShow = undefined;
  lesson.excused = undefined;
  lesson.cancellation = undefined;
  lesson.presence = { kind: "signee", declaredBy: instructorName, declaredAt: receivedAt };
  (lesson.history ??= []).push({
    at: receivedAt,
    by: instructorName,
    action: "presence",
    detail: `Séance effectuée et signée sur la tablette (${p.signer === "representant_legal" ? "représentant légal" : "élève"} : ${p.signerName}).`,
  });
  state.proofs.set(lesson.id, {
    instructorId,
    signedAtLocal: p.signedAtLocal,
    receivedAt,
    durationHours: p.durationHours,
    signer: p.signer,
    signerName: p.signerName,
    fingerprint: p.fingerprint,
    ...(p.sealed && { sealed: p.sealed }),
    source: "tablette",
    studentSignature: p.studentSignature,
    instructorSignature: p.instructorSignature,
  });
  sealLesson(t, state, lesson, now);
}

/**
 * The reason the hour rules apply to: for a student's cancellation, « dans les délais » or « hors
 * délai » is decided by the lesson's free-cancellation deadline (start − the school's
 * freeCancellationHours, as the staff planning does), never by the label tapped on the tablet.
 */
function effectiveCancelReason(lesson: Lesson, reason: FieldCancelReason, at: string): FieldCancelReason {
  if (reason !== "annulation_plus_48h" && reason !== "annulation_moins_48h") return reason;
  return at >= lesson.freeCancellationUntil ? "annulation_moins_48h" : "annulation_plus_48h";
}

/** Field cancellation with the school's hour rules (FIELD_CANCEL_REASONS, deadline of the lesson). Returns the charged hours. */
function applyCancellation(t: TenantState, instructorId: string, lesson: Lesson, chosen: FieldCancelReason, comment: string, at: string, now: Date): number {
  const reason = effectiveCancelReason(lesson, chosen, at);
  const counted = countsHours(lesson) && (lesson.status === "confirme" || lesson.status === "effectue");
  const rule = FIELD_CANCEL_REASONS.find((r) => r.id === reason)!;
  const charged = counted && (rule.charged === "always" || (rule.charged === "rule" && t.settings.rules.booking.lateCancellationCharged));
  const chargedHours = charged ? lesson.durationHours : 0;
  withHourBalanceChange(t, lesson.studentId, now, () => {
    lesson.status = "annule";
    lesson.presence = undefined;
    lesson.chargedHours = chargedHours || undefined;
  });
  lesson.noShow = reason === "absence_retard" || undefined;
  lesson.excused = reason === "absence_excusee" ? { at, by: fullName(instructorOf(t, instructorId)), ...(comment && { reason: comment }) } : undefined;
  lesson.cancellation = {
    at,
    by: "ecole",
    late: reason === "absence_retard" || reason === "annulation_moins_48h",
    field: { reason, comment, reportedBy: fullName(instructorOf(t, instructorId)), reportedAt: at },
  };
  return chargedHours;
}

/** Hours of the free-cancellation delay of a lesson (« 48 h »). */
const freeDelayHours = (lesson: Lesson) => Math.max(0, Math.round((Date.parse(lesson.start) - Date.parse(lesson.freeCancellationUntil)) / HOUR_MS));

/** The REMC competences worked on a lesson go into its compte-rendu (the student reads it). */
function addWorkedCompetences(lesson: Lesson, codes: RemcCode[], author: string, at: string) {
  if (codes.length === 0) return;
  const kept = (lesson.report?.competences ?? []).filter((c) => !codes.includes(c.code));
  const added = codes.map((code) => ({ code, label: REMC_COMPETENCES.find((c) => c.code === code)?.label ?? code }));
  lesson.report = {
    competences: [...kept, ...added].sort((a, b) => a.code.localeCompare(b.code)),
    observations: lesson.report?.observations ?? "",
    author,
    at,
  };
}

// ---------------------------------------------------------------------------
// Operation handlers

type Context = {
  t: TenantState;
  state: OfficeState;
  instructorId: string;
  author: string;
  operation: FieldOperation;
  at: string;
  now: Date;
  /** The instructor's rights (the API layer's session): "eleves.gerer" validates a starting evaluation. */
  permissions: readonly Permission[];
};

function handleCheckin(c: Context): Outcome {
  const payload = lessonPayload(c.operation.payload);
  if (!payload) return rejected("Début de séance illisible.");
  const found = lessonOf(c.t, c.state, c.instructorId, c.operation, payload, c.now, { record: false });
  if (isOutcome(found)) return found;
  const lesson = found;
  const ids = { lessonId: lesson.id, studentId: lesson.studentId };
  if (lesson.status === "a_confirmer") return rejected("Cette demande n'est pas encore confirmée.", ids);
  if (lesson.status === "annule") {
    return conflict(c.t, c.state, c.instructorId, c.operation, "SCHEDULE_UPDATED_BY_OFFICE", "Cette leçon a été annulée par le secrétariat.", "", ids, c.now, { record: false });
  }
  if (lesson.status === "a_replanifier") {
    return conflict(
      c.t,
      c.state,
      c.instructorId,
      c.operation,
      "SCHEDULE_UPDATED_BY_OFFICE",
      replanMessage(lesson, "Ne démarrez pas cette séance."),
      "",
      ids,
      c.now,
      { record: false },
    );
  }
  if (moved(lesson, payload)) {
    return conflict(
      c.t,
      c.state,
      c.instructorId,
      c.operation,
      "SCHEDULE_UPDATED_BY_OFFICE",
      `Le secrétariat a déplacé cette leçon au ${when(lesson.start)} : vérifiez l'horaire avant de démarrer.`,
      "",
      ids,
      c.now,
      { record: false },
    );
  }
  const first = c.state.checkins.get(lesson.id);
  if (first) return { status: "applied", message: `Début de séance déjà enregistré à ${formatTime(first)}.`, ...ids };
  c.state.checkins.set(lesson.id, c.at);
  settleRescheduled(c.state, c.instructorId, lesson.id, "LESSON_CHECKIN", c.author, c.now);
  return { status: "applied", message: `Début de séance enregistré à ${formatTime(c.at)}.`, ...ids };
}

function handleComplete(c: Context): Outcome {
  const payload = lessonPayload(c.operation.payload);
  if (!payload) return rejected("Clôture illisible.");
  const found = lessonOf(c.t, c.state, c.instructorId, c.operation, payload, c.now, { record: true });
  if (isOutcome(found)) return found;
  const lesson = found;
  const ids = { lessonId: lesson.id, studentId: lesson.studentId };
  const checked = completionPayload(c.t, c.instructorId, lesson, c.operation.payload);
  if (typeof checked === "string") return rejected(checked, ids);
  const summary = summaryOf(c.t, c.operation);
  const review = (reason: string) => conflict(c.t, c.state, c.instructorId, c.operation, "CONFLICT_REVIEW", reason, summary, ids, c.now);

  if (lesson.status === "a_confirmer") return rejected("Cette demande n'est pas confirmée : elle ne se clôture pas.", ids);
  if (lesson.status === "effectue") {
    const proof = c.state.proofs.get(lesson.id);
    if (proof?.source === "tablette") return { status: "applied", message: "Séance déjà clôturée et signée depuis la tablette : rien à changer.", ...ids };
    if (emargementOf(c.t, lesson.id)) {
      // Émargement of the former PWA flow: the tablet's proof (both signatures, fingerprint) is added.
      applyProofOnly(c, lesson, checked);
      return { status: "applied", message: "Séance déjà émargée : la preuve de la tablette est ajoutée.", ...ids };
    }
    return review(`La séance avait déjà été clôturée par le secrétariat (${formatHours(lesson.durationHours)}) avant la synchronisation de la tablette.`);
  }
  const lock = c.state.locks.get(lesson.id);
  if (lock) return review(`La leçon est déjà facturée ou verrouillée par le secrétariat (${lock.reason}).`);
  if (lesson.status === "annule") return review("La leçon avait été annulée par le secrétariat : la tablette indique qu'elle a eu lieu.");
  if (lesson.status === "a_replanifier") {
    return conflict(
      c.t,
      c.state,
      c.instructorId,
      c.operation,
      "SCHEDULE_UPDATED_BY_OFFICE",
      replanMessage(lesson, "La clôture et les signatures ne s'y appliquent pas : retirez-les de la tablette."),
      summary,
      ids,
      c.now,
    );
  }
  if (moved(lesson, payload)) {
    return conflict(
      c.t,
      c.state,
      c.instructorId,
      c.operation,
      "SCHEDULE_UPDATED_BY_OFFICE",
      `Le secrétariat a déplacé cette leçon au ${when(lesson.start)} après votre dernière synchronisation : confirmez la clôture sur la tablette.`,
      summary,
      ids,
      c.now,
    );
  }
  if (lesson.start > c.now.toISOString()) return rejected("La séance n'a pas encore commencé : elle se clôture à la fin.", ids);
  const signed = readSeal(checked.sealed)?.authorization;
  if (signed) {
    // Signed with an authorisation that is no longer the one on file, or did not cover that day: the office decides.
    const onFile = authorizationOf(c.state, c.instructorId);
    const issue = signed.number !== onFile.number ? "L'autorisation d'enseigner signée n'est plus celle du dossier du moniteur." : authorizationIssue(onFile, dayKey(lesson.start));
    if (issue) return review(issue);
  }
  applyCompletion(c.t, c.state, c.instructorId, lesson, checked, c.now);
  settleRescheduled(c.state, c.instructorId, lesson.id, "LESSON_COMPLETE_AND_SIGN", c.author, c.now);
  const firstName = c.t.students.get(lesson.studentId)?.profile.firstName ?? "l'élève";
  return {
    status: "applied",
    // Only a lesson that consumes the driving package counts in the « heures réalisées » (fieldHoursOf).
    message: countsHours(lesson)
      ? `Séance clôturée et signée : ${formatHours(checked.durationHours)} ${checked.durationHours > 1 ? "ajoutées" : "ajoutée"} aux heures réalisées de ${firstName}.`
      : "Séance clôturée et signée.",
    ...ids,
  };
}

function applyProofOnly(c: Context, lesson: Lesson, p: CompletionPayload) {
  c.state.proofs.set(lesson.id, {
    instructorId: c.instructorId,
    signedAtLocal: p.signedAtLocal,
    receivedAt: c.now.toISOString(),
    // The signed values, exactly (the fingerprint covers them), even when the émargement said otherwise.
    durationHours: p.durationHours,
    signer: p.signer,
    signerName: p.signerName,
    fingerprint: p.fingerprint,
    ...(p.sealed && { sealed: p.sealed }),
    source: "tablette",
    studentSignature: p.studentSignature,
    instructorSignature: p.instructorSignature,
  });
  sealLesson(c.t, c.state, lesson, c.now);
}

function cancelPayload(payload: unknown): { reason: FieldCancelReason; comment: string } | string {
  if (!isRecord(payload) || !isFieldCancelReason(payload.reason)) return "Choisissez le motif de l'annulation.";
  const comment = typeof payload.comment === "string" ? payload.comment.replace(/\s+/g, " ").trim() : "";
  if (comment.length > FIELD_CANCEL_COMMENT_MAX) return "Le commentaire fait 500 caractères au plus.";
  return { reason: payload.reason, comment };
}

/** « 1 h décomptée », « 2 h décomptées ». */
const counted = (hours: number) => `${formatHours(hours)} ${hours > 1 ? "décomptées" : "décomptée"}`;

function cancellationMessage(reason: FieldCancelReason, chargedHours: number, studentLabel: string): string {
  if (reason === "absence_retard") {
    return `Absence de ${studentLabel} enregistrée${chargedHours > 0 ? ` : ${counted(chargedHours)}` : ""}. Le secrétariat est prévenu.`;
  }
  if (reason === "absence_excusee") return `Absence excusée de ${studentLabel} enregistrée : rien n'est décompté. Le secrétariat est prévenu.`;
  if (reason === "annulation_moins_48h") {
    return `Annulation tardive enregistrée : ${chargedHours > 0 ? counted(chargedHours) : "rien n'est décompté"}. Le créneau est libéré.`;
  }
  return "Annulation enregistrée sans frais : le créneau est libéré et le secrétariat est prévenu.";
}

function handleCancel(c: Context): Outcome {
  const payload = lessonPayload(c.operation.payload);
  if (!payload) return rejected("Annulation illisible.");
  const found = lessonOf(c.t, c.state, c.instructorId, c.operation, payload, c.now, { record: true });
  if (isOutcome(found)) return found;
  const lesson = found;
  const ids = { lessonId: lesson.id, studentId: lesson.studentId };
  const checked = cancelPayload(c.operation.payload);
  if (typeof checked === "string") return rejected(checked, ids);
  const summary = summaryOf(c.t, c.operation);
  const review = (reason: string) => conflict(c.t, c.state, c.instructorId, c.operation, "CONFLICT_REVIEW", reason, summary, ids, c.now);

  if (lesson.status === "a_confirmer") return rejected("Une demande d'élève se refuse dans « Demandes » : elle ne s'annule pas ici.", ids);
  if (lesson.status === "a_replanifier") {
    return conflict(
      c.t,
      c.state,
      c.instructorId,
      c.operation,
      "SCHEDULE_UPDATED_BY_OFFICE",
      replanMessage(lesson, "L'annulation est à voir avec le secrétariat : retirez-la de la tablette."),
      summary,
      ids,
      c.now,
    );
  }
  if (lesson.status === "effectue") return review("La séance est déjà clôturée : la tablette signale une annulation ou une absence.");
  if (lesson.status === "annule") {
    if (lesson.cancellation?.field?.reportedBy === c.author) return { status: "applied", message: "Annulation déjà signalée.", ...ids };
    return review("La leçon avait déjà été annulée par le secrétariat : le motif de la tablette n'a pas été appliqué.");
  }
  const lock = c.state.locks.get(lesson.id);
  if (lock) return review(`La leçon est déjà facturée ou verrouillée par le secrétariat (${lock.reason}).`);
  if (moved(lesson, payload)) {
    return conflict(
      c.t,
      c.state,
      c.instructorId,
      c.operation,
      "SCHEDULE_UPDATED_BY_OFFICE",
      `Le secrétariat a déplacé cette leçon au ${when(lesson.start)} : confirmez l'annulation sur la tablette.`,
      summary,
      ids,
      c.now,
    );
  }
  if (isAbsenceReason(checked.reason) && lesson.start > c.now.toISOString()) {
    return rejected("La séance n'a pas commencé : une absence se signale à l'heure du rendez-vous.", ids);
  }
  const charged = applyCancellation(c.t, c.instructorId, lesson, checked.reason, checked.comment, c.at, c.now);
  settleRescheduled(c.state, c.instructorId, lesson.id, "LESSON_CANCEL_FIELD", c.author, c.now);
  const applied = lesson.cancellation?.field?.reason ?? checked.reason;
  const label = FIELD_CANCEL_REASONS.find((r) => r.id === applied)!.label;
  logAudit(
    c.t,
    c.author,
    "planning",
    `Annulation terrain (${label}) : leçon de ${studentName(c.t, lesson.studentId)} du ${when(lesson.start)}${charged > 0 ? `, ${counted(charged)}` : ", sans frais"}`,
    c.now,
  );
  const profile = c.t.students.get(lesson.studentId)?.profile;
  const delay = `${freeDelayHours(lesson)} h`;
  const reclassified =
    applied === checked.reason
      ? ""
      : applied === "annulation_moins_48h"
        ? `Signalée après le délai d'annulation gratuite (${delay} avant la leçon) : c'est une annulation tardive. `
        : `Signalée avant le délai d'annulation gratuite (${delay} avant la leçon) : c'est une annulation dans les délais. `;
  return { status: "applied", message: `${reclassified}${cancellationMessage(applied, charged, profile?.firstName ?? "l'élève")}`, ...ids };
}

/**
 * The active student of a student operation. A student the tablet had in its copy but who left the
 * instructor's list since (archived, no lesson any more) gives a CONFLICT_REVIEW: what was written
 * in the car is kept for the office to apply or drop, never lost. Anyone else: rejected.
 */
function studentOf(c: Context, payload: unknown): StudentRecord | Outcome {
  const studentId = isRecord(payload) && typeof payload.studentId === "string" ? payload.studentId : "";
  const s = studentId ? activeStudentOf(c.t, c.instructorId, studentId, c.now) : null;
  if (s) return s;
  const known = studentId ? c.t.students.get(studentId) : undefined;
  if (known && wasServed(c.state, c.instructorId, "students", studentId)) {
    const why = known.profile.archived ? "a été archivé" : "ne fait plus partie de vos élèves actifs";
    return conflict(
      c.t,
      c.state,
      c.instructorId,
      c.operation,
      "CONFLICT_REVIEW",
      `${fullName(known.profile)} ${why} depuis votre saisie : le secrétariat décide de l'enregistrer ou non. Rien n'est perdu.`,
      summaryOf(c.t, c.operation),
      { lessonId: null, studentId },
      c.now,
    );
  }
  return rejected(NOT_ACTIVE_STUDENT.error, studentId ? { studentId } : {});
}

const isStudent = (value: StudentRecord | Outcome): value is StudentRecord => "profile" in value;

function handleRemc(c: Context): Outcome {
  const payload: unknown = c.operation.payload;
  const found = studentOf(c, payload);
  if (!isStudent(found)) return found;
  const s = found;
  const ids = { studentId: s.profile.id };
  if (!isRecord(payload) || !Array.isArray(payload.changes) || payload.changes.length === 0 || payload.changes.length > REMC_CHANGES_MAX) {
    return rejected("Mise à jour du livret illisible.", ids);
  }
  const changes: Array<{ skillId: string; level: RemcLevel; baseline: RemcLevel }> = [];
  for (const raw of payload.changes) {
    if (!isRecord(raw) || typeof raw.skillId !== "string" || !isRemcLevel(raw.level) || !isRemcLevel(raw.baseline)) {
      return rejected("Un niveau du livret est illisible.", ids);
    }
    changes.push({ skillId: raw.skillId, level: raw.level, baseline: raw.baseline });
  }
  const lessonId = typeof payload.lessonId === "string" ? payload.lessonId : null;
  const lesson = lessonId ? c.t.lessons.find((l) => l.id === lessonId && l.instructor?.id === c.instructorId && l.studentId === s.profile.id) : undefined;
  if (lessonId && !lesson) return rejected("Cette leçon est introuvable dans votre planning.", ids);
  const result = writeRemcChanges(c.t, s, c.author, changes, c.at, c.now);
  if (result.unknown.length === changes.length) return rejected("Ces compétences ne font pas partie de la grille de l'élève.", ids);
  const codes = [...new Set(result.applied.map((a) => remcCodeOf(a.skillId)).filter((code): code is RemcCode => code !== null))];
  if (lesson && lesson.status !== "annule") {
    recordTabletSkills(c.state, lesson, result.applied);
    addWorkedCompetences(lesson, codes, c.author, c.at);
  }
  const withLesson = { ...ids, lessonId: lesson?.id };
  if (result.skipped.length > 0) {
    const details = result.skipped
      .map((x) => `${remcSkillLabel(x.skillId)} : ${remcLevelLabel(x.current)} au bureau, ${remcLevelLabel(x.wanted)} sur la tablette`)
      .join(" ; ");
    const applied = result.applied.length > 0 ? `${result.applied.length} niveau${result.applied.length > 1 ? "x" : ""} enregistré${result.applied.length > 1 ? "s" : ""}. ` : "";
    // The office decides on the levels that were not applied only (accepting re-applies them).
    const pending = { ...c.operation, payload: { ...payload, changes: changes.filter((ch) => result.skipped.some((x) => x.skillId === ch.skillId)) } } as FieldOperation;
    return conflict(
      c.t,
      c.state,
      c.instructorId,
      pending,
      "CONFLICT_REVIEW",
      `${applied}Niveaux modifiés entre-temps par quelqu'un d'autre, non remplacés : ${details}. Le secrétariat tranchera.`,
      summaryOf(c.t, pending),
      { lessonId: lesson?.id ?? null, studentId: s.profile.id },
      c.now,
    );
  }
  const grid = readRemcGrid(c.t, s, c.now);
  const percents = codes.map((code) => `${code} ${grid.competences.find((x) => x.code === code)?.percent ?? 0} %`).join(", ");
  return {
    status: "applied",
    message:
      result.applied.length === 0
        ? "Livret déjà à jour."
        : `Livret de ${s.profile.firstName} mis à jour (${percents} · global ${grid.percent} %).`,
    ...withLesson,
  };
}

function handleSchema(c: Context): Outcome {
  const normalized = normalizeSchema(c.operation.payload);
  if (!normalized.ok) return rejected(firstError(normalized));
  const found = studentOf(c, normalized.value);
  if (!isStudent(found)) return found;
  const raw = payloadOf(c.operation).schemaId;
  const clientId = typeof raw === "string" ? raw : undefined;
  const result = addSchema(c.t, c.state, c.instructorId, found, normalized.value, "tablette", c.at, clientId);
  if (!result.ok) return rejected(result.error, { studentId: found.profile.id });
  return {
    status: "applied",
    message: `Schéma « ${result.data.schema.title} » enregistré dans le dossier de ${found.profile.firstName}.`,
    studentId: found.profile.id,
    lessonId: result.data.schema.lessonId ?? undefined,
  };
}

function handleObservation(c: Context): Outcome {
  const normalized = normalizeObservation(c.operation.payload);
  if (!normalized.ok) return rejected(firstError(normalized));
  const found = studentOf(c, normalized.value);
  if (!isStudent(found)) return found;
  const raw = payloadOf(c.operation).observationId;
  const clientId = typeof raw === "string" ? raw : undefined;
  const result = addObservation(c.t, c.instructorId, found, normalized.value, "tablette", c.at, c.now, clientId);
  if (!result.ok) return rejected(result.error, { studentId: found.profile.id });
  return {
    status: "applied",
    message: `Observations enregistrées pour ${found.profile.firstName}${normalized.value.visibleToStudent ? " (visibles par l'élève)" : ""}.`,
    studentId: found.profile.id,
    lessonId: result.data.observation.lessonId ?? undefined,
  };
}

function handleMockExam(c: Context): Outcome {
  const normalized = normalizeMockExam(c.operation.payload);
  if (!normalized.ok) return rejected(firstError(normalized));
  const found = studentOf(c, normalized.value);
  if (!isStudent(found)) return found;
  const raw = payloadOf(c.operation).mockExamId;
  const clientId = typeof raw === "string" ? raw : undefined;
  const result = addMockExam(c.t, c.state, c.instructorId, found, normalized.value, "tablette", c.at, clientId);
  if (!result.ok) return rejected(result.error, { studentId: found.profile.id });
  const e = result.data.mockExam;
  logAudit(
    c.t,
    c.author,
    "eleves",
    `Examen blanc publié pour ${fullName(found.profile)} : ${String(e.total).replace(".", ",")} / ${e.max} · ${e.favorable ? "favorable" : "défavorable"}`,
    c.now,
  );
  return {
    status: "applied",
    message: `Bilan d'examen blanc publié : ${String(e.total).replace(".", ",")} / ${e.max}, ${e.favorable ? "favorable" : "défavorable"}.`,
    studentId: found.profile.id,
    lessonId: e.lessonId ?? undefined,
  };
}

/**
 * « Valider et fixer N h au dossier » made on the tablet, offline maybe (M13): the same rules as the
 * staff validation (writeValidateEvaluation), in the instructor's name, for the student of one of
 * their lessons, with "eleves.gerer". A sheet validated or reset at the office since the scores were
 * entered (other `signedAt`) gives a CONFLICT_REVIEW: the scores are kept for the office, never lost.
 */
function handleEvaluation(c: Context): Outcome {
  const p = payloadOf(c.operation);
  const lessonId = typeof p.lessonId === "string" ? p.lessonId : "";
  const lesson = lessonId ? c.t.lessons.find((l) => l.id === lessonId && l.instructor?.id === c.instructorId) : undefined;
  if (!lesson || lesson.studentId !== p.studentId) return rejected(NOT_YOUR_LESSON, lessonId ? { lessonId } : {});
  const ids = { lessonId: lesson.id, studentId: lesson.studentId };
  if (!c.permissions.includes("eleves.gerer")) {
    return rejected("Votre compte ne valide pas les évaluations de départ : l'accueil ou le gérant le fera avec vos notes.", ids);
  }
  const current = readInstructorStudentEvaluation(c.t.slug, lesson.studentId, ["eleves.gerer"], c.now);
  const summary = summaryOf(c.t, c.operation);
  const review = (reason: string) => conflict(c.t, c.state, c.instructorId, c.operation, "CONFLICT_REVIEW", reason, summary, ids, c.now);
  if (!current || current.signedAt !== p.signedAt) {
    return review("La fiche d'évaluation a été réinitialisée ou signée à nouveau depuis vos notes : le secrétariat les relit avant toute décision.");
  }
  if (current.status === "validee") {
    const v = current.validation;
    return review(`La fiche était déjà validée au bureau${v ? ` (${formatHours(v.finalHours)} par ${v.validatedBy})` : ""} : vos notes n'ont pas remplacé cette validation.`);
  }
  const result = writeValidateEvaluation(c.t.slug, lesson.studentId, parseGrid(p), c.author, c.now);
  if (!result.ok) return result.code === "etat" ? review(result.error) : rejected(Object.values(result.fieldErrors ?? {})[0] ?? result.error, ids);
  const firstName = c.t.students.get(lesson.studentId)?.profile.firstName ?? "l'élève";
  return { status: "applied", message: `Évaluation de départ validée : ${formatHours(result.data.validation.finalHours)} fixées au dossier de ${firstName}.`, ...ids };
}

/**
 * « Retirer » on the tablet after a SCHEDULE_UPDATED_BY_OFFICE: the instructor drops the entry, the
 * office's record of it closes (« Retiré par le moniteur »). Nothing to withdraw: applied anyway.
 */
function handleWithdraw(c: Context): Outcome {
  const p = payloadOf(c.operation);
  const target = typeof p.withdrawnOperationId === "string" ? p.withdrawnOperationId : "";
  const record = c.state.conflicts.find(
    (x) => x.status === "ouvert" && x.code === "SCHEDULE_UPDATED_BY_OFFICE" && x.instructorId === c.instructorId && x.operation.operationId === target,
  );
  if (!record) return { status: "applied", message: "Saisie retirée de la tablette." };
  record.status = "resolu";
  record.resolution = { decision: "retire_par_moniteur", at: c.now.toISOString(), by: c.author };
  return { status: "applied", message: "Saisie retirée : le secrétariat en est informé.", lessonId: record.lessonId ?? undefined, studentId: record.studentId ?? undefined };
}

const HANDLERS: Record<FieldOperationType, (c: Context) => Outcome> = {
  LESSON_CHECKIN: handleCheckin,
  REMC_SKILL_UPDATE: handleRemc,
  SCHEMA_SAVE: handleSchema,
  LESSON_COMPLETE_AND_SIGN: handleComplete,
  LESSON_CANCEL_FIELD: handleCancel,
  OBSERVATION_SAVE: handleObservation,
  MOCK_EXAM_SAVE: handleMockExam,
  EVALUATION_PRACTICAL_VALIDATE: handleEvaluation,
  SCHEDULE_CONFLICT_WITHDRAW: handleWithdraw,
};

function processOperation(
  t: TenantState,
  state: OfficeState,
  instructorId: string,
  raw: unknown,
  now: Date,
  permissions: readonly Permission[],
): FieldOperationResult {
  const rawId = isRecord(raw) && typeof raw.operationId === "string" ? raw.operationId : "";
  if (!OPERATION_ID.test(rawId)) {
    return { operationId: rawId.slice(0, 80), type: null, status: "rejected", message: "Opération illisible : identifiant manquant ou invalide." };
  }
  const operationId = rawId;
  const done = state.processed.get(operationId);
  if (done) {
    if (done.instructorId !== instructorId) {
      return { operationId, type: null, status: "rejected", message: "Cet identifiant d'opération est déjà utilisé." };
    }
    return {
      operationId,
      type: done.type,
      status: "duplicate",
      originalStatus: done.status,
      conflictCode: done.conflictCode,
      conflictId: done.conflictId,
      message: `Déjà reçue le ${formatDate(done.at)} à ${formatTime(done.at)} : ${done.message}`,
      lessonId: done.lessonId,
      studentId: done.studentId,
    };
  }
  const record = isRecord(raw) ? raw : {};
  const type = OPERATION_TYPES.find((x) => x === record.type) ?? null;
  const clientTimestamp = isoOrNull(record.clientTimestamp);
  let outcome: Outcome;
  if (!type) outcome = rejected("Type d'opération inconnu.");
  else if (!clientTimestamp) outcome = rejected("Horodatage de la tablette manquant.");
  else {
    // A tablet clock ahead of the server never dates a record in the future.
    const at = clientTimestamp > now.toISOString() ? now.toISOString() : clientTimestamp;
    const operation = { operationId, clientTimestamp, type, payload: record.payload } as FieldOperation;
    const author = fullName(instructorOf(t, instructorId));
    outcome = HANDLERS[type]({ t, state, instructorId, author, operation, at, now, permissions });
  }
  state.processed.set(operationId, {
    instructorId,
    type,
    status: outcome.status,
    conflictCode: outcome.conflictCode,
    conflictId: outcome.conflictId,
    message: outcome.message,
    lessonId: outcome.lessonId,
    studentId: outcome.studentId,
    at: now.toISOString(),
  });
  return { operationId, type, ...outcome };
}

/**
 * Applies a batch of the tablet's operations, in order. Code "invalide" when `operations` is not
 * a list, "trop_volumineux" above MAX_BATCH_OPERATIONS (nothing is applied then). The answer holds
 * a result per operation and the consolidated state of the lessons and students touched.
 */
export function writeFieldOperations(
  tenantSlug: string,
  instructorId: string,
  operations: unknown,
  client: FieldSyncClientState,
  now: Date,
  permissions: readonly Permission[] = [],
): ActionResult<FieldSyncResult> {
  const { t, state } = officeContext(tenantSlug, now);
  if (!Array.isArray(operations)) return { ok: false, code: "invalide", error: "Envoi illisible : la file d'attente n'a pas pu être lue." };
  if (operations.length > MAX_BATCH_OPERATIONS) {
    return { ok: false, code: "trop_volumineux", error: `${MAX_BATCH_OPERATIONS} opérations au plus par envoi : la tablette enverra la suite ensuite.` };
  }
  const results = operations.map((raw) => processOperation(t, state, instructorId, raw, now, permissions));
  touchSync(state, instructorId, now, client);
  const lessonIds = new Set(results.flatMap((r) => (r.lessonId ? [r.lessonId] : [])));
  const studentIds = new Set(results.flatMap((r) => (r.studentId ? [r.studentId] : [])));
  for (const id of lessonIds) {
    const lesson = t.lessons.find((l) => l.id === id);
    if (lesson) studentIds.add(lesson.studentId);
  }
  const lessons = t.lessons.filter((l) => lessonIds.has(l.id) && l.instructor?.id === instructorId).map((l) => fieldLessonView(t, state, l, now));
  const students = [...studentIds]
    .map((id) => activeStudentOf(t, instructorId, id, now))
    .filter((s): s is StudentRecord => s !== null)
    .map((s) => fieldStudentView(t, state, s, now));
  markServed(state, instructorId, { lessons: lessons.map((l) => l.id), students: students.map((s) => s.id) });
  return {
    ok: true,
    data: {
      now: now.toISOString(),
      results,
      lessons,
      students,
      version: snapshotParts(t, state, instructorId, now).version,
      sync: syncStatusOf(state, instructorId),
    },
  };
}

// ---------------------------------------------------------------------------
// Back-office: resolving a conflict

/**
 * « Garder la version du bureau » (the tablet's data is dropped) or « Accepter la version de la
 * tablette » (the operation is applied over the office's state: real duration and proof, field
 * cancellation and its hour rule, REMC levels). Logged in the audit journal. Codes "introuvable",
 * "deja_traitee", "invalide".
 */
export function writeResolveSyncConflict(
  tenantSlug: string,
  actorName: string,
  conflictId: string,
  decision: SyncConflictDecision,
  now: Date,
): ActionResult<{ conflict: SyncConflict }> {
  const { t, state } = officeContext(tenantSlug, now);
  const record = state.conflicts.find((c) => c.id === conflictId);
  if (!record) return { ok: false, code: "introuvable", error: "Ce conflit est introuvable." };
  if (record.status !== "ouvert") return { ok: false, code: "deja_traitee", error: "Ce conflit a déjà été traité." };
  if (decision !== "garder_bureau" && decision !== "accepter_tablette") return { ok: false, code: "invalide", error: "Décision inconnue." };
  if (record.code === "SCHEDULE_UPDATED_BY_OFFICE") {
    // The instructor confirms on the moved lesson or removes the entry from the tablet: deciding here
    // too would let a later confirmation silently overwrite the office's choice.
    return { ok: false, code: "invalide", error: "Cette leçon attend la confirmation du moniteur sur sa tablette : rien n'est à trancher au bureau." };
  }
  const instructorName = fullName(instructorOf(t, record.instructorId));
  if (decision === "accepter_tablette") {
    const applied = applyAccepted(t, state, record, now);
    if (applied) return applied;
  }
  record.status = "resolu";
  record.resolution = { decision, at: now.toISOString(), by: actorName };
  const lesson = record.lessonId ? t.lessons.find((l) => l.id === record.lessonId) : undefined;
  const about = lesson ? ` (leçon de ${studentName(t, lesson.studentId)} du ${when(lesson.start)})` : record.studentId ? ` (${studentName(t, record.studentId)})` : "";
  logAudit(
    t,
    actorName,
    "planning",
    `Conflit de synchronisation de la tablette de ${instructorName}${about} : ${decision === "accepter_tablette" ? "version de la tablette appliquée" : "version du bureau conservée"} — ${record.tabletSummary}`,
    now,
  );
  return { ok: true, data: { conflict: conflictView(t, record) } };
}

/** Applies the tablet's operation of an accepted conflict; an error when it cannot be. */
function applyAccepted(t: TenantState, state: OfficeState, record: ConflictRecord, now: Date): { ok: false; code: string; error: string } | null {
  const operation = record.operation;
  const lesson = record.lessonId ? t.lessons.find((l) => l.id === record.lessonId) : undefined;
  const at = isoOrNull(operation.clientTimestamp) ?? now.toISOString();
  const atNow = at > now.toISOString() ? now.toISOString() : at;
  // The lesson must still be this instructor's (the office may have given it to someone else since).
  const notTheirs =
    lesson && lesson.instructor?.id !== record.instructorId
      ? { ok: false as const, code: "invalide", error: `La leçon a été confiée à ${instructorLabel(lesson)} depuis : la saisie de la tablette ne peut plus s'y appliquer.` }
      : null;
  const s = record.studentId ? t.students.get(record.studentId) : undefined;
  const author = fullName(instructorOf(t, record.instructorId));
  // Taken out of the planning by an unavailability rule since: re-planned first, then decided.
  const toReplan =
    lesson?.status === "a_replanifier"
      ? { ok: false as const, code: "invalide", error: "La leçon est « À replanifier » depuis : replanifiez-la (ou annulez-la) depuis le planning avant de trancher." }
      : null;
  switch (operation.type) {
    case "LESSON_COMPLETE_AND_SIGN": {
      if (!lesson) return { ok: false, code: "introuvable", error: "La leçon de ce conflit n'existe plus." };
      if (notTheirs) return notTheirs;
      if (toReplan) return toReplan;
      if (lesson.start > now.toISOString()) return { ok: false, code: "invalide", error: "La leçon n'a pas encore commencé : elle ne peut pas être clôturée." };
      const checked = completionPayload(t, record.instructorId, lesson, operation.payload);
      if (typeof checked === "string") return { ok: false, code: "invalide", error: checked };
      applyCompletion(t, state, record.instructorId, lesson, checked, now);
      state.locks.delete(lesson.id);
      return null;
    }
    case "LESSON_CANCEL_FIELD": {
      if (!lesson) return { ok: false, code: "introuvable", error: "La leçon de ce conflit n'existe plus." };
      if (notTheirs) return notTheirs;
      if (toReplan) return toReplan;
      const checked = cancelPayload(operation.payload);
      if (typeof checked === "string") return { ok: false, code: "invalide", error: checked };
      if (isAbsenceReason(checked.reason) && lesson.start > atNow) return { ok: false, code: "invalide", error: "Une absence ne peut pas être enregistrée avant l'heure de la leçon." };
      state.proofs.delete(lesson.id);
      applyCancellation(t, record.instructorId, lesson, checked.reason, checked.comment, atNow, now);
      return null;
    }
    case "LESSON_CHECKIN": {
      if (notTheirs) return notTheirs;
      if (lesson && !state.checkins.has(lesson.id)) state.checkins.set(lesson.id, at);
      return null;
    }
    case "SCHEMA_SAVE": {
      if (!s) return { ok: false, code: "introuvable", error: "L'élève de ce conflit est introuvable." };
      const normalized = normalizeSchema(operation.payload);
      if (!normalized.ok) return { ok: false, code: "invalide", error: firstError(normalized) };
      const raw = payloadOf(operation).schemaId;
      const result = addSchema(t, state, record.instructorId, s, normalized.value, "tablette", atNow, typeof raw === "string" ? raw : undefined);
      return result.ok ? null : { ok: false, code: "invalide", error: result.error };
    }
    case "OBSERVATION_SAVE": {
      if (!s) return { ok: false, code: "introuvable", error: "L'élève de ce conflit est introuvable." };
      const normalized = normalizeObservation(operation.payload);
      if (!normalized.ok) return { ok: false, code: "invalide", error: firstError(normalized) };
      const raw = payloadOf(operation).observationId;
      const result = addObservation(t, record.instructorId, s, normalized.value, "tablette", atNow, now, typeof raw === "string" ? raw : undefined);
      return result.ok ? null : { ok: false, code: "invalide", error: result.error };
    }
    case "MOCK_EXAM_SAVE": {
      if (!s) return { ok: false, code: "introuvable", error: "L'élève de ce conflit est introuvable." };
      const normalized = normalizeMockExam(operation.payload);
      if (!normalized.ok) return { ok: false, code: "invalide", error: firstError(normalized) };
      const raw = payloadOf(operation).mockExamId;
      const result = addMockExam(t, state, record.instructorId, s, normalized.value, "tablette", atNow, typeof raw === "string" ? raw : undefined);
      if (!result.ok) return { ok: false, code: "invalide", error: result.error };
      logAudit(t, author, "eleves", `Examen blanc publié pour ${fullName(s.profile)} (accepté par le secrétariat)`, now);
      return null;
    }
    case "EVALUATION_PRACTICAL_VALIDATE": {
      if (!s) return { ok: false, code: "introuvable", error: "L'élève de ce conflit est introuvable." };
      const p = payloadOf(operation);
      const result = writeValidateEvaluation(t.slug, s.profile.id, parseGrid(p), author, now);
      return result.ok ? null : { ok: false, code: result.code === "etat" ? "invalide" : result.code, error: Object.values(result.fieldErrors ?? {})[0] ?? result.error };
    }
    case "REMC_SKILL_UPDATE": {
      const payload = payloadOf(operation);
      const changes = (Array.isArray(payload.changes) ? payload.changes : []).filter(
        (c): c is { skillId: string; level: RemcLevel; baseline: RemcLevel } => isRecord(c) && typeof c.skillId === "string" && isRemcLevel(c.level) && isRemcLevel(c.baseline),
      );
      if (!s) return { ok: false, code: "introuvable", error: "L'élève de ce conflit est introuvable." };
      writeRemcChanges(t, s, author, changes, at, now, { force: true });
      return null;
    }
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// « Planifier la prochaine leçon » and « + RDV » (online only)

const OPENING = { weekday: { from: 8, to: 20 }, saturday: { from: 8, to: 13 } };

/**
 * Free slots of the instructor for one of their active students, today and the next 14 days, with
 * the staff slot finder's rules (opening hours, leaves, lessons, code sessions, a free vehicle with
 * the student's gearbox, the student's own lessons). Null when not an active student.
 */
export function readNextLessonSlots(
  tenantSlug: string,
  instructorId: string,
  studentId: string,
  durationHours: number,
  now: Date,
): NextLessonSlots | null {
  const { t } = officeContext(tenantSlug, now);
  const s = activeStudentOf(t, instructorId, studentId, now);
  if (!s) return null;
  const duration = FIELD_DURATIONS.includes(durationHours) ? durationHours : 1;
  const today = dayKey(now.toISOString());
  const to = addDays(today, NEXT_LESSON_DAYS - 1);
  const result = readFreeSlots(
    tenantSlug,
    { instructorId, from: today, to, durationHours: duration, vehicle: "tous", moment: null, studentId: s.profile.id },
    now,
  );
  return {
    now: now.toISOString(),
    student: { id: s.profile.id, firstName: s.profile.firstName, lastName: s.profile.lastName },
    durationHours: duration,
    from: result.query.from,
    to: result.query.to,
    slots: result.slots.filter((slot) => slot.instructor.id === instructorId).map(({ start, end, vehicle }) => ({ start, end, vehicle })),
    truncated: result.truncated,
  };
}

/**
 * Books a driving lesson with the instructor for one of their active students, with the
 * planning's conflict rules (never forced). The lesson is confirmed, or waits for a payment when
 * the balance does not cover it (the instructor only sees the red light). `meetingPoint` (optional,
 * 120 characters) replaces the usual meeting point. Codes "introuvable", "invalide" (fieldErrors
 * start, durationHours, meetingPoint), "ferme", "conflit" (one reason per line), "date_passee", and
 * writeCreateLesson's codes.
 */
export function writeInstructorBooking(
  tenantSlug: string,
  instructorId: string,
  input: InstructorBookingInput,
  now: Date,
): ActionResult<{ lesson: FieldLesson; pendingPayment: boolean }> {
  const { t, state } = officeContext(tenantSlug, now);
  const s = typeof input?.studentId === "string" ? activeStudentOf(t, instructorId, input.studentId, now) : null;
  if (!s) return NOT_ACTIVE_STUDENT;
  const fieldErrors: Record<string, string> = {};
  const start = isoOrNull(input?.start);
  if (!start) fieldErrors.start = "Choisissez un créneau.";
  const duration = input?.durationHours;
  if (typeof duration !== "number" || !FIELD_DURATIONS.includes(duration)) fieldErrors.durationHours = "Durée : 1 h, 1 h 30 ou 2 h.";
  // « Lieu de rendez-vous » of the tablet's « + RDV »; the usual meeting point when empty.
  const meetingPoint = typeof input?.meetingPoint === "string" ? input.meetingPoint.replace(/\s+/g, " ").trim() : "";
  if (meetingPoint.length > 120) fieldErrors.meetingPoint = "Lieu de rendez-vous : 120 caractères au plus.";
  if (!start || typeof duration !== "number" || Object.keys(fieldErrors).length > 0) {
    return { ok: false, code: "invalide", error: "Vérifiez les champs signalés.", fieldErrors };
  }
  const day = dayKey(start);
  const weekday = weekdayOf(day);
  const opening = weekday === 0 ? null : weekday === 6 ? OPENING.saturday : OPENING.weekday;
  const from = parisMinutes(start);
  if (!opening || from < opening.from * 60 || from + duration * 60 > opening.to * 60) {
    return { ok: false, code: "ferme", error: "L'auto-école est fermée à cette heure-là : choisissez un autre créneau." };
  }
  const created = writeCreateLesson(
    tenantSlug,
    { studentId: s.profile.id, type: "conduite", instructorId, vehicleId: "auto", start, durationHours: duration },
    now,
  );
  if (!created.ok) return created;
  if (meetingPoint) created.data.lesson.meetingPoint = meetingPoint;
  markServed(state, instructorId, { lessons: [created.data.lesson.id], students: [s.profile.id] });
  return { ok: true, data: { lesson: fieldLessonView(t, state, created.data.lesson, now), pendingPayment: created.data.pendingPayment } };
}
