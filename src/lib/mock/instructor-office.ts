// Mock of the backend for the instructor's « Bureau » (PC) and the pedagogical records shared with
// the tablet (« Terrain »), client feedback of 23 Nov 2026 (decisions M2–M8, M14, M15). Pages go
// through src/lib/api (moniteur.ts, gestion.ts, eleve.ts), never this file.
//
// - Active assigned students (M2): not archived, and the instructor is their referent or has a
//   lesson with them from 30 days ago to 30 days ahead. Never a balance amount: a light and a word.
// - Lesson preparation (M5): the session goal (the lesson's `objective`, also the student's
//   consigne), private notes, « Prête pour la tablette ».
// - Schemas, mock exams (31 points + E), observations (in the livret record, student-space.ts),
//   requests to the secretariat (M8) and their decision by the staff.
// - The state of the tablet sync (instructor-sync.ts writes it: processed operations, proofs,
//   check-ins, conflicts) lives here too, so one seed covers everything.
//
// State lives per school state (WeakMap keyed by the TenantState), seeded on first access with the
// demo of M15 (dupont: Sophie Laurent, and a lighter set for Karim Benali).

import { createHash } from "node:crypto";
import { dayKey, formatDate, formatDateLong, formatDuration, formatHours, formatTime, formatTimeRange } from "@/lib/format";
import { countsHours, instructorLabel, motifsOf, orderMotifs, isDriving } from "@/lib/planning-motifs";
import { addDays, mondayOf, parisDateTime, parisMinutes, weekdayOf } from "@/lib/paris-time";
import {
  MOCK_EXAM_GRID,
  MOCK_EXAM_MAX,
  MOCK_EXAM_REPORT_MAX,
  OBSERVATION_LIMITS,
  SCHEMA_LIMITS,
  filiereOf,
  isAbsenceReason,
  isMockExamScore,
  isSchemaTemplateId,
  isSchemaTool,
  mockExamFavorable,
  mockExamTotal,
} from "@/lib/pedagogy";
import type {
  ActionResult,
  FieldCancellationNotice,
  AssignedStudent,
  AssignedStudentDetail,
  FieldConflictCode,
  FieldHours,
  FieldLessonProof,
  FieldObservation,
  FieldOperation,
  FieldOperationStatus,
  FieldOperationType,
  FieldSchema,
  FieldSignature,
  FieldSource,
  Filiere,
  Instructor,
  InstructorOffice,
  InstructorOfficeWeek,
  InstructorProfile,
  InstructorSecretariat,
  Leave,
  LeaveConflict,
  Lesson,
  LessonPreparationDetail,
  LessonPreparationInput,
  LessonType,
  MockExam,
  MockExamAppointment,
  MockExamCriterionId,
  MockExamInput,
  ObservationInput,
  OfficeLesson,
  OfficeLessonStatus,
  OfficeWeekFilter,
  PedagogicalAlert,
  Permission,
  SchemaInput,
  SchemaStroke,
  SchemaTemplateId,
  SecretariatDecisionInput,
  SecretariatDecisionResult,
  SecretariatRequest,
  SecretariatRequestInput,
  StaffFieldRecord,
  StudentAffiStatus,
  StudentBalanceLight,
  StudentFieldFollowUp,
  StudentMockExams,
  SyncConflict,
  SyncConflictDecision,
  TabletSyncStatus,
} from "@/lib/types";
import { sealText, signatureText } from "@/lib/closing-seal";
import { fileReferenceOf } from "./contracts";
import { USERS } from "./data";
import { readEvaluatedHours, readEvaluationStatus } from "./evaluation";
import { emargementOf, instructorContactOf } from "./instructor-space";
import { heldFromStudent, type LessonFileRecord } from "./lesson-file";
import { readStaffTraining } from "./parcours";
import { lessonKindOf } from "./parcours-seed";
import { remcSummaryOf } from "./remc";
import {
  computeBalance,
  findUserById,
  fullName,
  logAudit,
  nextId,
  tenantState,
  writeCreateLesson,
  type StudentRecord,
  type TenantState,
} from "./store";
import { instructorUnavailable } from "./unavailability";
import { livretRecordOf, readRemcGrid, writeObservation } from "./student-space";
import { cleanText, isValidTime, normalizeDate } from "./validators";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** A student is an active student of the instructor with a lesson with them in this window, both ways (M2). */
const ACTIVE_WINDOW_DAYS = 30;
/** « Examen pratique dans N jours »: exams of the next 14 days. */
const EXAM_ALERT_DAYS = 14;
/** « AFFI proche »: the code obtained and at most this many hours of driving missing. */
const AFFI_SOON_HOURS = 4;

const OBJECTIVE_MAX = 300;
const NOTES_MAX = 2000;
const REQUEST_OBJECT_MAX = 120;
const REQUEST_DETAILS_MAX = 1000;
const DECISION_COMMENT_MAX = 500;
/** A slot proposed for a student lasts 1 to 3 h; an unavailability up to the whole working day. */
const REQUEST_SLOT_HOURS = { min: 1, max: 3 };
const REQUEST_HOURS = { from: 6, to: 22 };
const REQUEST_MAX_DAYS_AHEAD = 180;

type Failure = { ok: false; code: string; error: string; fieldErrors?: Record<string, string> };

const NOT_FOUND_LESSON: Failure = { ok: false, code: "introuvable", error: "Cette leçon est introuvable dans votre planning." };
export const NOT_ACTIVE_STUDENT: Failure = {
  ok: false,
  code: "introuvable",
  error: "Cet élève ne fait pas partie de vos élèves actifs : voyez avec le secrétariat.",
};

// ---------------------------------------------------------------------------
// State

type PreparationRecord = { notes: string; readyForTabletAt: string | null; updatedAt: string | null };

type RequestRecord = Omit<SecretariatRequest, "instructor" | "student"> & { instructorId: string };

/** One device of an instructor (tablet, phone, office PC): each keeps its own sync time and queue. */
type SyncRecord = {
  instructorId: string;
  /** The device's id (a UUID kept in its local database), else its label. */
  deviceKey: string;
  lastSyncAt: string | null;
  device: string | null;
  reportedPending: number;
  reportedAt: string | null;
};

/** A closed lesson's proof, with the signatures (kept for the back-office, never sent to the tablet again). */
export type ProofRecord = FieldLessonProof & {
  instructorId: string;
  studentSignature: FieldSignature | null;
  instructorSignature: FieldSignature | null;
};

/** What the server answered to an operation, kept to answer a duplicate the same way (idempotence). */
export type ProcessedOperation = {
  instructorId: string;
  type: FieldOperationType | null;
  status: Exclude<FieldOperationStatus, "duplicate">;
  conflictCode?: FieldConflictCode;
  conflictId?: string;
  message: string;
  lessonId?: string;
  studentId?: string;
  at: string;
};

export type ConflictRecord = {
  id: string;
  code: FieldConflictCode;
  status: "ouvert" | "resolu";
  createdAt: string;
  instructorId: string;
  studentId: string | null;
  lessonId: string | null;
  /** The operation as the tablet sent it (re-applied when the office accepts the tablet's version). */
  operation: FieldOperation;
  tabletSummary: string;
  reason: string;
  resolution: { decision: SyncConflictDecision | "repris_par_moniteur" | "retire_par_moniteur"; at: string; by: string } | null;
};

export type OfficeState = {
  preparations: Map<string, PreparationRecord>;
  /** Newest first. */
  schemas: FieldSchema[];
  /** Newest first. */
  mockExams: MockExam[];
  requests: RequestRecord[];
  /** By `${instructorId}|${deviceKey}`: one record per device, so the office PC never hides the tablet. */
  sync: Map<string, SyncRecord>;
  /**
   * Lessons and students the server sent to each instructor's devices (snapshots, sync answers,
   * bookings), by instructor id: an operation on a lesson that was never theirs is refused without
   * telling who has it now; a student who left their list since the snapshot gives a CONFLICT_REVIEW.
   */
  served: Map<string, { lessons: Set<string>; students: Set<string> }>;
  /** By lesson id. */
  proofs: Map<string, ProofRecord>;
  /** LESSON_CHECKIN, by lesson id: the tablet's time. */
  checkins: Map<string, string>;
  /** Lessons invoiced / locked by the office, by lesson id. */
  locks: Map<string, { at: string; by: string; reason: string }>;
  /** Processed operation ids of the school (idempotence). */
  processed: Map<string, ProcessedOperation>;
  /** Newest first. */
  conflicts: ConflictRecord[];
  /** Field cancellations the secretariat marked handled, by lesson id. */
  handledCancellations: Map<string, { at: string; by: string }>;
  /** Teaching authorisations typed by the school, by instructor id: they replace the demo ones. */
  authorizations?: Map<string, { number: string; validUntil: string | null; at: string; by: string }>;
  /** By lesson id (lesson-file.ts); absent on the states saved before it. */
  lessonFiles?: Map<string, LessonFileRecord>;
};

type OfficeGlobals = { __aeInstructorOfficeV1?: WeakMap<TenantState, OfficeState> };
const g = globalThis as unknown as OfficeGlobals;
const states = (g.__aeInstructorOfficeV1 ??= new WeakMap<TenantState, OfficeState>());

/** The school's office state, seeded on first access. */
export function officeState(t: TenantState, now: Date): OfficeState {
  let state = states.get(t);
  if (!state) {
    state = {
      preparations: new Map(),
      schemas: [],
      mockExams: [],
      requests: [],
      sync: new Map(),
      served: new Map(),
      proofs: new Map(),
      checkins: new Map(),
      locks: new Map(),
      processed: new Map(),
      conflicts: [],
      handledCancellations: new Map(),
    };
    states.set(t, state);
    seedOffice(t, state, now);
  }
  return state;
}

/** The school's state and its office state. */
export function officeContext(tenantSlug: string, now: Date): { t: TenantState; state: OfficeState } {
  const t = tenantState(tenantSlug, now);
  return { t, state: officeState(t, now) };
}

// ---------------------------------------------------------------------------
// Shared helpers (also used by instructor-sync.ts)

const isActiveLesson = (l: Lesson) => l.status === "a_confirmer" || l.status === "confirme" || l.status === "attente_paiement";
const isConfirmed = (l: Lesson) => l.status === "confirme" || l.status === "attente_paiement";

function overlaps(l: { start: string; end: string }, start: number, end: number): boolean {
  return Date.parse(l.start) < end && Date.parse(l.end) > start;
}

/** Small stable hash (FNV-1a), base 36. */
function fnv(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

export function hashText(text: string): string {
  return fnv(text).toString(36);
}

/**
 * Version of a lesson's schedule as the tablet knows it: start, end, instructor and whether it is
 * cancelled, done or taken out of the planning (« À replanifier »). A payment state change
 * ("attente_paiement" ↔ "confirme") does not change it.
 */
export function lessonVersionOf(lesson: Lesson): string {
  const state =
    lesson.status === "annule" || lesson.status === "effectue" || lesson.status === "a_replanifier" ? lesson.status : "actif";
  return `v${hashText(`${lesson.start}|${lesson.end}|${lesson.instructor?.id}|${state}`)}`;
}

export function instructorOf(t: TenantState, instructorId: string): Instructor {
  return t.staff.instructors.find((i) => i.id === instructorId) ?? { id: instructorId, firstName: "Moniteur", lastName: "" };
}

export function studentFiliere(s: StudentRecord): Filiere {
  return filiereOf(s.profile.training, s.profile.gearbox);
}

/** « Heures réalisées / évaluées » (M3): the done lessons that consume the driving package (Conduite, Examen blanc, with or without Code). */
export function fieldHoursOf(t: TenantState, s: StudentRecord, now: Date): FieldHours {
  const done = t.lessons
    .filter((l) => l.studentId === s.profile.id && l.status === "effectue" && countsHours(l))
    .reduce((sum, l) => sum + l.durationHours, 0);
  const evaluated = readEvaluatedHours(t.slug, s.profile.id, now);
  return { done, evaluated: evaluated?.hours ?? null, evaluatedSource: evaluated?.source ?? null };
}

/** A light and a word, never an amount (M2). */
export function balanceLightOf(t: TenantState, s: StudentRecord, now: Date): StudentBalanceLight {
  const state = computeBalance(t, s.profile.id, now).state;
  if (state === "ok") return { color: "vert", label: "Solde OK" };
  if (state === "low") return { color: "orange", label: "Solde bas" };
  if (state === "undetermined") return { color: "orange", label: "Formule à déterminer" };
  return { color: "rouge", label: "Heures à régler" };
}

/** « Dossier incomplet »: a required document of the student's file is missing or refused (never which one). */
export function fileIncompleteOf(s: StudentRecord): boolean {
  return s.requiredDocuments.some((d) => d.status === "manquant" || d.status === "refuse");
}

/** The instructor's active students (M2), by last name. */
export function activeStudentsOf(t: TenantState, instructorId: string, now: Date): StudentRecord[] {
  const from = now.getTime() - ACTIVE_WINDOW_DAYS * DAY_MS;
  const to = now.getTime() + ACTIVE_WINDOW_DAYS * DAY_MS;
  const withLesson = new Set(
    t.lessons
      .filter((l) => l.instructor?.id === instructorId && l.status !== "annule" && Date.parse(l.start) >= from && Date.parse(l.start) <= to)
      .map((l) => l.studentId),
  );
  return [...t.students.values()]
    .filter((s) => !s.profile.archived && (s.profile.referentInstructor.id === instructorId || withLesson.has(s.profile.id)))
    .sort((a, b) => a.profile.lastName.localeCompare(b.profile.lastName, "fr") || a.profile.firstName.localeCompare(b.profile.firstName, "fr"));
}

/** The student when they are one of the instructor's active students, else null. */
export function activeStudentOf(t: TenantState, instructorId: string, studentId: string, now: Date): StudentRecord | null {
  const s = t.students.get(studentId);
  if (!s) return null;
  return activeStudentsOf(t, instructorId, now).includes(s) ? s : null;
}

/**
 * « Leçon de conduite », « Examen blanc », « Rendez-vous préalable AAC », « Évaluation »… From the
 * principal motif (a driving motif first, Code never ahead of another: planning-motifs orderMotifs),
 * « + code » when a driving lesson also covers the code. It names the session the student signs for.
 */
export function kindLabelOf(s: StudentRecord | undefined, lesson: Lesson): string {
  const motifs = orderMotifs(motifsOf(lesson));
  const principal = motifs[0];
  const withCode = motifs.length > 1 && motifs.includes("code") ? " + code" : "";
  switch (principal) {
    case "code":
      return "Leçon de code";
    case "examen":
      return "Examen pratique";
    case "examen_blanc":
      return `Examen blanc${withCode}`;
    case "evaluation":
      return "Évaluation";
    case "rdv_pedagogique":
      return "Rendez-vous pédagogique";
    case "administration":
      return "Rendez-vous administratif";
    case "conduite":
      break;
  }
  return `${drivingKindLabel(s, lesson)}${withCode}`;
}

function drivingKindLabel(s: StudentRecord | undefined, lesson: Lesson): string {
  if (s && s.profile.training !== "B") {
    switch (lessonKindOf(s, lesson)) {
      case "rdv_prealable":
        return `Rendez-vous préalable ${s.profile.training}`;
      case "rdv_pedagogique":
        return "Rendez-vous pédagogique";
      case "conduite_accompagnateur":
        return "Leçon avec accompagnateur";
      case "conduite_supplementaire":
        return "Leçon de conduite supplémentaire";
      default:
        break;
    }
  }
  return s?.profile.gearbox === "automatique" ? "Leçon de conduite (boîte auto)" : "Leçon de conduite";
}

const dayDiff = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/** « prête » / « prêt ». */
const readyWord = (s: StudentRecord) => (s.profile.gender === "Femme" ? "prête" : "prêt");

/** AFFI status and alert of an AAC / CS student. */
function affiOf(t: TenantState, s: StudentRecord, now: Date): { status: StudentAffiStatus; alert: PedagogicalAlert | null } {
  if (s.profile.training === "B") return { status: { state: "non_concerne", label: "Non concerné (formation B)" }, alert: null };
  const training = readStaffTraining(t.slug, s.profile.id, now);
  if (!training) return { status: { state: "en_formation", label: "En formation initiale" }, alert: null };
  const { track, readiness, reviewRequest } = training;
  const name = fullName(s.profile);
  const alert = (kind: PedagogicalAlert["kind"], label: string, tone: PedagogicalAlert["tone"]): PedagogicalAlert => ({
    kind,
    studentId: s.profile.id,
    studentName: name,
    label,
    date: null,
    tone,
  });
  if (track.affiRevision) return { status: { state: "proche", label: "AFFI à réviser : une séance comptée a été corrigée" }, alert: alert("affi_a_signer", "AFFI à réviser", "warning") };
  if (track.affi) {
    const label = `AFFI validée le ${formatDate(track.affi.validatedAt)}${track.rdvPrealable ? "" : " · RDV préalable à faire"}`;
    return {
      status: { state: "validee", label },
      alert: track.rdvPrealable ? pedagogicalMeetingAlert(t, s, now, alert) : alert("rdv_prealable", `RDV préalable ${s.profile.training} à planifier`, "info"),
    };
  }
  if (readiness.ready) {
    return { status: { state: "prete", label: `${readyWord(s) === "prête" ? "Prête" : "Prêt"} : AFFI à signer` }, alert: alert("affi_a_signer", "AFFI à signer", "warning") };
  }
  const hoursMissing = Math.max(0, readiness.hours.required - readiness.hours.done);
  const openRoadMissing =
    readiness.hours.requiredOpenRoad === null ? 0 : Math.max(0, readiness.hours.requiredOpenRoad - (readiness.hours.openRoad ?? 0));
  const close = readiness.codeObtainedAt !== null && hoursMissing <= AFFI_SOON_HOURS;
  if (!close) {
    return {
      status: {
        state: "en_formation",
        label: `En formation initiale (${formatDuration(readiness.hours.done)} / ${formatHours(readiness.hours.required)})${readiness.codeObtainedAt ? "" : " · code à obtenir"}`,
      },
      alert: reviewRequest ? alert("affi_proche", "Bilan de fin de formation demandé", "info") : null,
    };
  }
  const parts: string[] = [];
  if (hoursMissing > 0) parts.push(formatDuration(hoursMissing));
  if (openRoadMissing > hoursMissing) parts.push(`${formatDuration(openRoadMissing)} sur voies ouvertes`);
  const codes = readiness.competences.filter((c) => c.status !== "acquis").map((c) => c.code);
  if (codes.length > 0) parts.push(`${codes.join(", ")} à valider`);
  if (readiness.missing.includes("filiere")) parts.push("filière à préciser");
  if (readiness.missing.includes("bilan")) parts.push(reviewRequest ? "bilan demandé" : "bilan à faire");
  const missing = parts.join(" + ");
  return {
    status: { state: "proche", label: `Presque ${readyWord(s)} (manque ${missing})` },
    alert: alert("affi_proche", `AFFI proche : ${missing}`, "warning"),
  };
}

/**
 * Accompanied phase (AAC / CS, after the RDV préalable): the pedagogical meetings (« rendez-vous
 * pédagogiques ») of the regulation, « Bilan 1 000 km » then, for AAC, « Bilan 3 000 km »: to plan,
 * or planned (with its date), until done.
 */
function pedagogicalMeetingAlert(
  t: TenantState,
  s: StudentRecord,
  now: Date,
  alert: (kind: PedagogicalAlert["kind"], label: string, tone: PedagogicalAlert["tone"]) => PedagogicalAlert,
): PedagogicalAlert | null {
  const meetings = t.lessons.filter((l) => l.studentId === s.profile.id && l.status !== "annule" && lessonKindOf(s, l) === "rdv_pedagogique");
  const done = meetings.filter((l) => l.status === "effectue").length;
  // No-break spaces: « 1 000 km » never splits over two lines.
  const steps = s.profile.training === "AAC" ? ["Bilan 1\u00a0000\u00a0km", "Bilan 3\u00a0000\u00a0km"] : ["Bilan 1\u00a0000\u00a0km"];
  if (done >= steps.length) return null;
  const step = steps[done];
  const planned = meetings
    .filter((l) => l.status !== "effectue" && l.end > now.toISOString())
    .sort((a, b) => a.start.localeCompare(b.start))[0];
  if (!planned) return alert("rdv_pedagogique", `${step} à planifier`, "info");
  return { ...alert("rdv_pedagogique", `Retour ${step.charAt(0).toLowerCase()}${step.slice(1)} le ${formatDate(planned.start)}`, "info"), date: planned.start };
}

/** AFFI status of a student (instructor-sync.ts). */
export function affiStatusOf(t: TenantState, s: StudentRecord, now: Date): StudentAffiStatus {
  return affiOf(t, s, now).status;
}

function examAlertOf(t: TenantState, s: StudentRecord, now: Date): PedagogicalAlert | null {
  const nowIso = now.toISOString();
  const limit = now.getTime() + EXAM_ALERT_DAYS * DAY_MS;
  const exam = t.lessons
    .filter((l) => l.studentId === s.profile.id && l.type === "examen" && isActiveLesson(l) && l.end > nowIso && Date.parse(l.start) <= limit)
    .sort((a, b) => a.start.localeCompare(b.start))[0];
  if (!exam) return null;
  const days = dayDiff(dayKey(nowIso), dayKey(exam.start));
  const label = days <= 0 ? "Examen pratique aujourd'hui" : days === 1 ? "Examen pratique demain" : `Examen pratique dans ${days} jours`;
  return { kind: "examen_proche", studentId: s.profile.id, studentName: fullName(s.profile), label, date: exam.start, tone: "warning" };
}

/** « À consolider : priorités à droite »: the sub-competency « À consolider » rated last. */
function consolidateAlertOf(t: TenantState, s: StudentRecord, now: Date): PedagogicalAlert | null {
  const skills = readRemcGrid(t, s, now)
    .competences.flatMap((c) => c.skills)
    .map((skill, index) => ({ skill, index }))
    .filter(({ skill }) => skill.level === 2);
  if (skills.length === 0) return null;
  // Rated last; on a tie, the most advanced one of the grid (the frontier of the training).
  const latest = [...skills].sort((a, b) => (b.skill.updatedAt ?? "").localeCompare(a.skill.updatedAt ?? "") || b.index - a.index)[0].skill;
  return {
    kind: "a_consolider",
    studentId: s.profile.id,
    studentName: fullName(s.profile),
    label: `À consolider : ${latest.label}`,
    date: null,
    tone: "info",
  };
}

/** Every alert of a student, the most important first. */
function alertsOf(t: TenantState, s: StudentRecord, now: Date, affi: PedagogicalAlert | null): PedagogicalAlert[] {
  return [examAlertOf(t, s, now), affi, consolidateAlertOf(t, s, now)].filter((a): a is PedagogicalAlert => a !== null);
}

function lessonLink(lesson: Lesson | undefined): { id: string; start: string; end: string } | null {
  return lesson ? { id: lesson.id, start: lesson.start, end: lesson.end } : null;
}

/** A student as the instructor's Bureau shows them (never a balance amount). */
export function assignedStudentView(t: TenantState, state: OfficeState, instructorId: string, s: StudentRecord, now: Date): AssignedStudent {
  const nowIso = now.toISOString();
  const mine = t.lessons
    .filter((l) => l.studentId === s.profile.id && l.instructor?.id === instructorId)
    .sort((a, b) => a.start.localeCompare(b.start));
  const { status: affi, alert: affiAlert } = affiOf(t, s, now);
  const alerts = alertsOf(t, s, now, affiAlert);
  return {
    id: s.profile.id,
    firstName: s.profile.firstName,
    lastName: s.profile.lastName,
    filiere: studentFiliere(s),
    licence: s.profile.licence,
    ...instructorContactOf(s),
    neph: s.profile.neph,
    referent: s.profile.referentInstructor.id === instructorId,
    hours: fieldHoursOf(t, s, now),
    balance: balanceLightOf(t, s, now),
    fileIncomplete: fileIncompleteOf(s),
    remc: remcSummaryOf(readRemcGrid(t, s, now)),
    affi,
    alert: alerts[0] ?? null,
    nextLesson: lessonLink(mine.find((l) => isActiveLesson(l) && l.end > nowIso)),
    lastLesson: lessonLink([...mine].reverse().find((l) => l.status === "effectue")),
    schemasCount: state.schemas.filter((x) => x.studentId === s.profile.id).length,
  };
}

/** Schemas, observations and mock exams of a student, newest first. */
function studentRecords(t: TenantState, state: OfficeState, s: StudentRecord, now: Date) {
  return {
    schemas: state.schemas.filter((x) => x.studentId === s.profile.id).map((x) => structuredClone(x)),
    observations: livretRecordOf(t, s, now).observations.map((o) => structuredClone(o)),
    mockExams: mockExamsOf(state, s.profile.id),
  };
}

/** A student's mock exams with their number, newest first. The ones older than the numbers follow their dates. */
export function mockExamsOf(state: OfficeState, studentId: string): Array<MockExam & { number: number }> {
  let rank = 0;
  return state.mockExams
    .filter((x) => x.studentId === studentId)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((x) => ({ ...structuredClone(x), number: x.number ?? ++rank }))
    .sort((a, b) => b.date.localeCompare(a.date) || b.number - a.number);
}

/** Before a new exam or a corrected date could change the order: writes the numbers the screens already show. */
function keepMockExamNumbers(state: OfficeState, studentId: string): number {
  const numbers = new Map(mockExamsOf(state, studentId).map((x) => [x.id, x.number]));
  for (const x of state.mockExams) x.number = numbers.get(x.id) ?? x.number;
  return Math.max(0, ...numbers.values());
}

/** Booked mock exams still to come, and the cancelled ones: apart from the exams taken. */
function mockExamAppointmentsOf(t: TenantState, studentId: string, now: Date): MockExamAppointment[] {
  return t.lessons
    .filter((l) => l.studentId === studentId && motifsOf(l).includes("examen_blanc") && (l.status === "annule" || (l.status !== "effectue" && l.start > now.toISOString())))
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((l) => ({ lessonId: l.id, start: l.start, cancelled: l.status === "annule" }));
}

/** Signed on the tablet, or émargement of the former PWA flow. */
export function proofOf(t: TenantState, state: OfficeState, lesson: Lesson): FieldLessonProof | null {
  const proof = state.proofs.get(lesson.id);
  if (proof) {
    const { signedAtLocal, receivedAt, durationHours, signer, signerName, fingerprint, source, sealed, corrections } = proof;
    return { signedAtLocal, receivedAt, durationHours, signer, signerName, fingerprint, source, ...(sealed && { sealed }), ...(corrections && { corrections: structuredClone(corrections) }) };
  }
  const emargement = lesson.status === "effectue" ? emargementOf(t, lesson.id) : null;
  if (!emargement) return null;
  const profile = t.students.get(lesson.studentId)?.profile;
  return {
    signedAtLocal: emargement.signedAt,
    receivedAt: emargement.signedAt,
    durationHours: lesson.durationHours,
    signer: "eleve",
    signerName: profile ? fullName(profile) : "Élève",
    fingerprint: "",
    source: "emargement",
  };
}

function officeStatusOf(state: OfficeState, lesson: Lesson, now: Date): OfficeLessonStatus {
  if (lesson.status === "annule") return "annulee";
  if (lesson.status === "effectue") return "cloturee";
  if (lesson.status === "a_confirmer") return "a_confirmer";
  // Taken out of the planning by an unavailability rule: nothing to prepare nor to close until re-planned.
  if (lesson.status === "a_replanifier") return "a_replanifier";
  if (lesson.start <= now.toISOString()) return "a_cloturer";
  return state.preparations.get(lesson.id)?.readyForTabletAt ? "prete" : "a_preparer";
}

function officeLessonView(t: TenantState, state: OfficeState, lesson: Lesson, now: Date): OfficeLesson {
  const s = t.students.get(lesson.studentId);
  return {
    id: lesson.id,
    type: lesson.type,
    status: lesson.status,
    officeStatus: officeStatusOf(state, lesson, now),
    start: lesson.start,
    end: lesson.end,
    durationHours: lesson.durationHours,
    meetingPoint: lesson.meetingPoint,
    vehicle: lesson.vehicle,
    kindLabel: kindLabelOf(s, lesson),
    student: {
      id: lesson.studentId,
      firstName: s?.profile.firstName ?? "Élève",
      lastName: s?.profile.lastName ?? "",
      filiere: s ? studentFiliere(s) : "B",
    },
    objective: lesson.objective ?? null,
    readyForTabletAt: state.preparations.get(lesson.id)?.readyForTabletAt ?? null,
    closedAt: proofOf(t, state, lesson)?.signedAtLocal ?? null,
  };
}

function ownLesson(t: TenantState, instructorId: string, lessonId: string): Lesson | null {
  return t.lessons.find((l) => l.id === lessonId && l.instructor?.id === instructorId) ?? null;
}

// ---------------------------------------------------------------------------
// Instructor profile and tablet sync status

/** Tracks taught, usual vehicle and teaching authorization of the demo instructors. */
const INSTRUCTOR_PROFILES: Record<string, { licenceTypes: Filiere[]; vehicleId: string; teachingAuthorization: string }> = {
  "i-sophie": { licenceTypes: ["B", "B78", "AAC", "CS"], vehicleId: "v-clio", teachingAuthorization: "E 15 075 0123 4" },
  "i-karim": { licenceTypes: ["B", "B78"], vehicleId: "v-208-paris", teachingAuthorization: "E 18 093 0457 1" },
  "i-lucas": { licenceTypes: ["B", "AAC"], vehicleId: "v-208", teachingAuthorization: "E 16 069 0284 2" },
  "i-amina": { licenceTypes: ["B", "B78", "CS"], vehicleId: "v-polo", teachingAuthorization: "E 19 069 0611 5" },
};

const FILIERE_ORDER: Filiere[] = ["B", "B78", "AAC", "CS"];

/** The authorisation on file: the one the school typed, else the demo one, else none. */
export function authorizationOf(state: OfficeState, instructorId: string): { number: string | null; validUntil: string | null } {
  const typed = state.authorizations?.get(instructorId);
  if (typed) return { number: typed.number || null, validUntil: typed.validUntil };
  return { number: Object.hasOwn(INSTRUCTOR_PROFILES, instructorId) ? INSTRUCTOR_PROFILES[instructorId].teachingAuthorization : null, validUntil: null };
}

export function instructorProfileOf(t: TenantState, instructorId: string, now: Date): InstructorProfile {
  const instructor = instructorOf(t, instructorId);
  const { number: teachingAuthorization, validUntil: authorizationValidUntil } = authorizationOf(officeState(t, now), instructorId);
  const fixture = Object.hasOwn(INSTRUCTOR_PROFILES, instructorId) ? INSTRUCTOR_PROFILES[instructorId] : null;
  if (fixture) {
    return {
      instructor,
      licenceTypes: [...fixture.licenceTypes],
      vehicle: t.staff.vehicles.find((v) => v.id === fixture.vehicleId) ?? null,
      teachingAuthorization,
      authorizationValidUntil,
    };
  }
  // An instructor created later: the tracks of their students, the vehicle they use most.
  const tracks = new Set(activeStudentsOf(t, instructorId, now).map(studentFiliere));
  const uses = new Map<string, number>();
  for (const l of t.lessons) if (l.instructor?.id === instructorId && l.vehicle) uses.set(l.vehicle.id, (uses.get(l.vehicle.id) ?? 0) + 1);
  const vehicleId = [...uses.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  return {
    instructor,
    licenceTypes: tracks.size > 0 ? FILIERE_ORDER.filter((f) => tracks.has(f)) : ["B"],
    vehicle: t.staff.vehicles.find((v) => v.id === vehicleId) ?? null,
    teachingAuthorization,
    authorizationValidUntil,
  };
}

/** The label the engine reports for a desktop browser (src/lib/offline/describe.ts deviceLabel). */
const OFFICE_DEVICE = "Ordinateur";

/**
 * The instructor's field device as the Bureau shows it (M4): among the tablets and phones (never the
 * office PC, which also runs the Terrain pages), the one with operations still queued, else the one
 * synced last.
 */
export function syncStatusOf(state: OfficeState, instructorId: string): TabletSyncStatus {
  const devices = [...state.sync.values()].filter((r) => r.instructorId === instructorId && r.device !== OFFICE_DEVICE && r.lastSyncAt);
  const latest = (list: SyncRecord[]) => [...list].sort((a, b) => (b.lastSyncAt ?? "").localeCompare(a.lastSyncAt ?? ""))[0];
  const record = latest(devices.filter((r) => r.reportedPending > 0)) ?? latest(devices);
  return {
    lastSyncAt: record?.lastSyncAt ?? null,
    device: record?.device ?? null,
    reportedPending: record?.reportedPending ?? 0,
    reportedAt: record?.reportedAt ?? null,
    // The secretariat's to decide only (a lesson moved by the office waits for the instructor's tablet).
    openConflicts: state.conflicts.filter((c) => c.instructorId === instructorId && c.status === "ouvert" && c.code === "CONFLICT_REVIEW").length,
  };
}

const DEVICE_ID = /^[\w-]{8,80}$/;

/** A sync (snapshot or batch) reached the server from one device: its time, and what it reported. */
export function touchSync(
  state: OfficeState,
  instructorId: string,
  now: Date,
  client: { pendingCount?: number; device?: string; deviceId?: string } = {},
): void {
  const label = typeof client.device === "string" ? cleanText(client.device, 60) : null;
  const deviceKey = typeof client.deviceId === "string" && DEVICE_ID.test(client.deviceId) ? client.deviceId : (label ?? "appareil");
  const key = `${instructorId}|${deviceKey}`;
  const record = state.sync.get(key) ?? { instructorId, deviceKey, lastSyncAt: null, device: null, reportedPending: 0, reportedAt: null };
  record.lastSyncAt = now.toISOString();
  if (label) record.device = label;
  if (typeof client.pendingCount === "number" && Number.isInteger(client.pendingCount) && client.pendingCount >= 0) {
    record.reportedPending = Math.min(client.pendingCount, 10_000);
    record.reportedAt = now.toISOString();
  }
  state.sync.set(key, record);
}

/** Remembers what the server sent to the instructor's devices (see OfficeState.served). */
export function markServed(state: OfficeState, instructorId: string, ids: { lessons?: Iterable<string>; students?: Iterable<string> }): void {
  const served = state.served.get(instructorId) ?? { lessons: new Set<string>(), students: new Set<string>() };
  for (const id of ids.lessons ?? []) served.lessons.add(id);
  for (const id of ids.students ?? []) served.students.add(id);
  state.served.set(instructorId, served);
}

/** The lesson or student was sent to this instructor's devices at some point. */
export function wasServed(state: OfficeState, instructorId: string, kind: "lessons" | "students", id: string): boolean {
  return state.served.get(instructorId)?.[kind].has(id) ?? false;
}

// ---------------------------------------------------------------------------
// Reads: Bureau

/** Header of the Bureau: identity, tablet, KPIs and alerts (M4). */
export function readInstructorOffice(tenantSlug: string, instructorId: string, now: Date): InstructorOffice {
  const { t, state } = officeContext(tenantSlug, now);
  const monday = mondayOf(dayKey(now.toISOString()));
  const from = parisDateTime(monday).getTime();
  const to = parisDateTime(addDays(monday, 7)).getTime();
  const week = t.lessons.filter((l) => l.instructor?.id === instructorId && Date.parse(l.start) >= from && Date.parse(l.start) < to);
  const hours = (list: Lesson[]) => list.reduce((sum, l) => sum + l.durationHours, 0);
  const students = activeStudentsOf(t, instructorId, now);
  const alerts: PedagogicalAlert[] = [];
  let affiSoon = 0;
  let examSoon = 0;
  for (const s of students) {
    const exam = examAlertOf(t, s, now);
    const { status, alert } = affiOf(t, s, now);
    if (exam) {
      examSoon++;
      alerts.push(exam);
    }
    if (status.state === "proche" || status.state === "prete") {
      affiSoon++;
      if (alert) alerts.push(alert);
    }
  }
  alerts.sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999") || a.studentName.localeCompare(b.studentName, "fr"));
  return {
    now: now.toISOString(),
    profile: instructorProfileOf(t, instructorId, now),
    tablet: syncStatusOf(state, instructorId),
    kpis: {
      weekStart: monday,
      doneHours: hours(week.filter((l) => l.status === "effectue")),
      plannedHours: hours(week.filter((l) => l.status === "effectue" || isConfirmed(l))),
      activeStudents: students.length,
      sessionsToPrepare: week.filter((l) => officeStatusOf(state, l, now) === "a_preparer").length,
      affiSoon,
      examSoon,
    },
    alerts,
    pendingRequests: state.requests.filter((r) => r.instructorId === instructorId && r.status === "en_attente").length,
  };
}

const FILTERS: OfficeWeekFilter[] = ["toutes", "a_preparer", "cloturees"];

const matchesFilter = (lesson: OfficeLesson, filter: OfficeWeekFilter) =>
  filter === "toutes" || (filter === "a_preparer" ? lesson.officeStatus === "a_preparer" : lesson.officeStatus === "cloturee");

/** « Mon planning & préparation »: Monday to Saturday of the week of `weekStart` (any day of it; invalid: this week). */
export function readOfficeWeek(
  tenantSlug: string,
  instructorId: string,
  weekStart: string | null,
  filter: OfficeWeekFilter,
  now: Date,
): InstructorOfficeWeek {
  const { t, state } = officeContext(tenantSlug, now);
  const today = dayKey(now.toISOString());
  const asked = weekStart && /^\d{4}-\d{2}-\d{2}$/.test(weekStart) && addDays(weekStart, 0) === weekStart ? weekStart : null;
  const monday = mondayOf(asked ?? today);
  const applied = FILTERS.includes(filter) ? filter : "toutes";
  const from = parisDateTime(monday).getTime();
  const to = parisDateTime(addDays(monday, 6)).getTime();
  const lessons = t.lessons
    .filter((l) => l.instructor?.id === instructorId && Date.parse(l.start) >= from && Date.parse(l.start) < to)
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((l) => officeLessonView(t, state, l, now));
  return {
    now: now.toISOString(),
    weekStart: monday,
    prevWeekStart: addDays(monday, -7),
    nextWeekStart: addDays(monday, 7),
    isCurrentWeek: monday === mondayOf(today),
    filter: applied,
    counts: {
      toutes: lessons.length,
      a_preparer: lessons.filter((l) => matchesFilter(l, "a_preparer")).length,
      cloturees: lessons.filter((l) => matchesFilter(l, "cloturees")).length,
    },
    days: Array.from({ length: 6 }, (_, i) => {
      const date = addDays(monday, i);
      return { date, lessons: lessons.filter((l) => dayKey(l.start) === date && matchesFilter(l, applied)) };
    }),
  };
}

/** Side panel of a lesson: student, last schema, preparation. Null when the lesson is not the instructor's. */
export function readLessonPreparation(tenantSlug: string, instructorId: string, lessonId: string, now: Date): LessonPreparationDetail | null {
  const { t, state } = officeContext(tenantSlug, now);
  const lesson = ownLesson(t, instructorId, lessonId);
  const s = lesson ? t.students.get(lesson.studentId) : undefined;
  if (!lesson || !s) return null;
  const prep = state.preparations.get(lesson.id);
  return {
    now: now.toISOString(),
    lesson: officeLessonView(t, state, lesson, now),
    student: assignedStudentView(t, state, instructorId, s, now),
    lastSchema: structuredClone(state.schemas.find((x) => x.studentId === s.profile.id) ?? null),
    preparation: {
      objective: lesson.objective ?? "",
      notes: prep?.notes ?? "",
      readyForTabletAt: prep?.readyForTabletAt ?? null,
      updatedAt: prep?.updatedAt ?? null,
    },
    editable: lesson.status !== "annule" && lesson.status !== "effectue" && lesson.status !== "a_replanifier",
  };
}

const normalizeSearch = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

/** « Mes élèves affectés »: active students, filtered by name or filière (`query`, case and accents ignored). */
export function readAssignedStudents(tenantSlug: string, instructorId: string, query: string, now: Date): AssignedStudent[] {
  const { t, state } = officeContext(tenantSlug, now);
  const q = normalizeSearch(query.slice(0, 80));
  return activeStudentsOf(t, instructorId, now)
    .map((s) => assignedStudentView(t, state, instructorId, s, now))
    .filter((s) => !q || normalizeSearch(`${s.firstName} ${s.lastName} ${s.lastName} ${s.firstName} ${s.filiere} ${s.licence}`).includes(q));
}

/** One active student with the whole pedagogical record; null when not an active student of the instructor. */
export function readAssignedStudent(tenantSlug: string, instructorId: string, studentId: string, now: Date): AssignedStudentDetail | null {
  const { t, state } = officeContext(tenantSlug, now);
  const s = activeStudentOf(t, instructorId, studentId, now);
  if (!s) return null;
  const base = assignedStudentView(t, state, instructorId, s, now);
  const { alert } = affiOf(t, s, now);
  return {
    ...base,
    now: now.toISOString(),
    remcGrid: readRemcGrid(t, s, now),
    ...studentRecords(t, state, s, now),
    alerts: alertsOf(t, s, now, alert),
    evaluationStatus: readEvaluationStatus(t.slug, s.profile.id, now),
  };
}

/** « Examens blancs archivés » of one active student; null when not an active student. */
export function readStudentMockExams(tenantSlug: string, instructorId: string, studentId: string, now: Date): StudentMockExams | null {
  const { t, state } = officeContext(tenantSlug, now);
  const s = activeStudentOf(t, instructorId, studentId, now);
  if (!s) return null;
  return {
    now: now.toISOString(),
    student: { id: s.profile.id, firstName: s.profile.firstName, lastName: s.profile.lastName, filiere: studentFiliere(s) },
    exams: mockExamsOf(state, s.profile.id),
    appointments: mockExamAppointmentsOf(t, s.profile.id, now),
  };
}

// ---------------------------------------------------------------------------
// Reads: secretariat requests

function requestView(t: TenantState, r: RequestRecord): SecretariatRequest {
  const { instructorId, ...rest } = r;
  const profile = r.studentId ? t.students.get(r.studentId)?.profile : undefined;
  return {
    ...structuredClone(rest),
    instructor: instructorOf(t, instructorId),
    student: profile ? { id: profile.id, firstName: profile.firstName, lastName: profile.lastName } : null,
  };
}

/** Pending first (oldest first), then the decided ones (latest decision first). */
function sortRequests(a: RequestRecord, b: RequestRecord): number {
  const pa = a.status === "en_attente" ? 0 : 1;
  const pb = b.status === "en_attente" ? 0 : 1;
  if (pa !== pb) return pa - pb;
  return pa === 0 ? a.createdAt.localeCompare(b.createdAt) : (b.decidedAt ?? "").localeCompare(a.decidedAt ?? "");
}

/** « Suivi de mes demandes & validations secrétariat » and the students of the form. */
export function readInstructorSecretariat(tenantSlug: string, instructorId: string, now: Date): InstructorSecretariat {
  const { t, state } = officeContext(tenantSlug, now);
  return {
    now: now.toISOString(),
    requests: state.requests
      .filter((r) => r.instructorId === instructorId)
      .sort(sortRequests)
      .map((r) => requestView(t, r)),
    students: activeStudentsOf(t, instructorId, now).map((s) => ({
      id: s.profile.id,
      firstName: s.profile.firstName,
      lastName: s.profile.lastName,
      filiere: studentFiliere(s),
    })),
  };
}

/** Every instructor's request (staff « Demandes des moniteurs »), pending first. */
export function readSecretariatRequests(tenantSlug: string, now: Date): SecretariatRequest[] {
  const { t, state } = officeContext(tenantSlug, now);
  return [...state.requests].sort(sortRequests).map((r) => requestView(t, r));
}

// ---------------------------------------------------------------------------
// Reads: student space and staff file (M14)

/** The student's own schemas, the observations marked visible and the mock exams. */
export function readStudentFieldFollowUp(tenantSlug: string, studentId: string, now: Date): StudentFieldFollowUp {
  const { t, state } = officeContext(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return { now: now.toISOString(), schemas: [], observations: [], mockExams: [] };
  const records = studentRecords(t, state, s, now);
  return {
    now: now.toISOString(),
    ...records,
    schemas: records.schemas.filter((x) => !heldFromStudent(state, t.lessons.find((l) => l.id === x.lessonId), x)),
    observations: records.observations.filter((o) => o.visibleToStudent),
  };
}

/** « Suivi terrain » of the staff student file; null for an unknown student. */
export function readStaffFieldRecord(tenantSlug: string, studentId: string, now: Date): StaffFieldRecord | null {
  const { t, state } = officeContext(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return null;
  const proofs = t.lessons
    .filter((l) => l.studentId === studentId && l.status === "effectue")
    .sort((a, b) => b.start.localeCompare(a.start))
    .flatMap((l) => {
      const proof = proofOf(t, state, l);
      return proof ? [{ ...proof, lessonId: l.id, start: l.start, instructor: instructorLabel(l), currentHours: l.durationHours }] : [];
    });
  const done = t.lessons.filter((l) => l.studentId === studentId && l.status === "effectue" && isDriving(l));
  return {
    now: now.toISOString(),
    student: { id: s.profile.id, firstName: s.profile.firstName, lastName: s.profile.lastName, filiere: studentFiliere(s) },
    remc: readRemcGrid(t, s, now),
    hours: fieldHoursOf(t, s, now),
    ...studentRecords(t, state, s, now),
    mockExamAppointments: mockExamAppointmentsOf(t, studentId, now),
    proofs,
    unproven: done.filter((l) => !proofs.some((p) => p.lessonId === l.id)).length,
    openConflicts: state.conflicts.filter((c) => c.studentId === studentId && c.status === "ouvert" && c.code === "CONFLICT_REVIEW").length,
  };
}

// ---------------------------------------------------------------------------
// Validation of the pedagogical records (shared with the tablet's operations)

type Normalized<T> = { ok: true; value: T } | Failure;

const invalid = (fieldErrors: Record<string, string>): Failure => ({ ok: false, code: "invalide", error: "Vérifiez les champs signalés.", fieldErrors });

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

const optionalId = (value: unknown): string | null | undefined =>
  value === null || value === undefined || value === "" ? null : typeof value === "string" && /^[\w:.-]{1,160}$/.test(value) ? value : undefined;

/** Client ids (crypto.randomUUID()) and server ids. */
export const CLIENT_ID = /^[\w-]{8,80}$/;

export function normalizeObservation(input: unknown): Normalized<ObservationInput> {
  if (!isRecord(input)) return invalid({ text: "Observation illisible." });
  const fieldErrors: Record<string, string> = {};
  const studentId = typeof input.studentId === "string" ? input.studentId : "";
  const lessonId = optionalId(input.lessonId);
  if (lessonId === undefined) fieldErrors.lessonId = "Leçon inconnue.";
  const rawTags = Array.isArray(input.tags) ? input.tags : [];
  const tags: string[] = [];
  for (const raw of rawTags) {
    const tag = typeof raw === "string" ? cleanText(raw, OBSERVATION_LIMITS.tagMax) : null;
    if (!tag) {
      fieldErrors.tags = `Un mot-clé fait ${OBSERVATION_LIMITS.tagMax} caractères au plus.`;
      continue;
    }
    if (!tags.some((t) => t.toLowerCase() === tag.toLowerCase())) tags.push(tag);
  }
  if (tags.length > OBSERVATION_LIMITS.tagsMax) fieldErrors.tags = `${OBSERVATION_LIMITS.tagsMax} mots-clés au plus.`;
  const text = typeof input.text === "string" ? input.text.trim() : "";
  if (text.length > OBSERVATION_LIMITS.textMax) fieldErrors.text = "2 000 caractères au maximum.";
  if (!text && tags.length === 0) fieldErrors.text = "Choisissez un mot-clé ou écrivez un commentaire.";
  if (Object.keys(fieldErrors).length > 0) return invalid(fieldErrors);
  return { ok: true, value: { studentId, lessonId: lessonId ?? null, tags, text, visibleToStudent: input.visibleToStudent === true } };
}

const round3 = (value: number) => Math.round(value * 1000) / 1000;

export function normalizeSchema(input: unknown): Normalized<SchemaInput> {
  if (!isRecord(input)) return invalid({ strokes: "Schéma illisible." });
  const fieldErrors: Record<string, string> = {};
  const studentId = typeof input.studentId === "string" ? input.studentId : "";
  const lessonId = optionalId(input.lessonId);
  if (lessonId === undefined) fieldErrors.lessonId = "Leçon inconnue.";
  const templateId = input.templateId;
  if (!isSchemaTemplateId(templateId)) fieldErrors.templateId = "Choisissez un fond de schéma.";
  const title = typeof input.title === "string" ? cleanText(input.title, SCHEMA_LIMITS.titleMax) : null;
  if (!title) fieldErrors.title = `Donnez un titre au schéma (${SCHEMA_LIMITS.titleMax} caractères au plus).`;
  const caption = typeof input.caption === "string" ? input.caption.replace(/\s+/g, " ").trim() : "";
  if (caption.length > SCHEMA_LIMITS.captionMax) fieldErrors.caption = `${SCHEMA_LIMITS.captionMax} caractères au plus.`;
  const rawStrokes = Array.isArray(input.strokes) ? input.strokes : [];
  const strokes: SchemaStroke[] = [];
  let total = 0;
  let broken = false;
  for (const raw of rawStrokes) {
    if (!isRecord(raw) || !isSchemaTool(raw.tool) || !Array.isArray(raw.points) || raw.points.length === 0) {
      broken = true;
      continue;
    }
    const points: Array<[number, number]> = [];
    for (const p of raw.points.slice(0, SCHEMA_LIMITS.maxPointsPerStroke)) {
      if (!Array.isArray(p) || p.length !== 2 || typeof p[0] !== "number" || typeof p[1] !== "number" || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) {
        broken = true;
        continue;
      }
      points.push([round3(Math.min(1, Math.max(0, p[0]))), round3(Math.min(1, Math.max(0, p[1])))]);
    }
    if (raw.points.length > SCHEMA_LIMITS.maxPointsPerStroke) broken = true;
    if (points.length > 0) {
      strokes.push({ tool: raw.tool, points });
      total += points.length;
    }
  }
  if (broken) fieldErrors.strokes = "Une partie du tracé est illisible : effacez-le et recommencez.";
  else if (strokes.length === 0) fieldErrors.strokes = "Tracez au moins une trajectoire ou un point de vigilance.";
  else if (strokes.length > SCHEMA_LIMITS.maxStrokes || total > SCHEMA_LIMITS.maxPoints) {
    fieldErrors.strokes = "Ce schéma est trop chargé : effacez quelques traits.";
  }
  if (Object.keys(fieldErrors).length > 0 || !isSchemaTemplateId(templateId) || !title) return invalid(fieldErrors);
  return { ok: true, value: { studentId, lessonId: lessonId ?? null, templateId, title, caption, strokes } };
}

const TAKEN_AT = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/;

export function normalizeMockExam(input: unknown): Normalized<MockExamInput> {
  if (!isRecord(input)) return invalid({ report: "Bilan illisible." });
  const fieldErrors: Record<string, string> = {};
  const studentId = typeof input.studentId === "string" ? input.studentId : "";
  const lessonId = optionalId(input.lessonId);
  if (lessonId === undefined) fieldErrors.lessonId = "Leçon inconnue.";
  const rawScores = isRecord(input.scores) ? input.scores : {};
  const scores = {} as Record<MockExamCriterionId, number>;
  for (const c of MOCK_EXAM_GRID) {
    const value = rawScores[c.id];
    if (isMockExamScore(value, c.max)) scores[c.id] = value;
    else fieldErrors[`scores.${c.id}`] = `Indiquez une note de 0 à ${c.max} (demi-points possibles).`;
  }
  if (typeof input.eliminatingError !== "boolean") fieldErrors.eliminatingError = "Indiquez si une erreur éliminatoire a été relevée.";
  const report = typeof input.report === "string" ? input.report.trim() : "";
  if (!report) fieldErrors.report = "Rédigez le compte-rendu pédagogique.";
  else if (report.length > MOCK_EXAM_REPORT_MAX) fieldErrors.report = "2 000 caractères au maximum.";
  const takenAt = typeof input.takenAt === "string" ? input.takenAt : "";
  if (takenAt && !(TAKEN_AT.test(takenAt) && normalizeDate(takenAt.slice(0, 10)))) fieldErrors.takenAt = "Date ou heure invalide.";
  if (Object.keys(fieldErrors).length > 0) return invalid(fieldErrors);
  return { ok: true, value: { studentId, lessonId: lessonId ?? null, scores, eliminatingError: input.eliminatingError === true, report, takenAt } };
}

/** The lesson of a record: one of the instructor's lessons with this student, else an error. */
function checkRecordLesson(t: TenantState, instructorId: string, studentId: string, lessonId: string | null): Lesson | null | Failure {
  if (!lessonId) return null;
  const lesson = ownLesson(t, instructorId, lessonId);
  if (!lesson || lesson.studentId !== studentId) return NOT_FOUND_LESSON;
  return lesson;
}

const isFailure = (value: unknown): value is Failure => isRecord(value) && value.ok === false;

/** Keeps the client's id when it is well-formed and unused, else a new server id. */
function recordId(t: TenantState, clientId: string | undefined, used: (id: string) => boolean, prefix: string): string {
  return clientId && CLIENT_ID.test(clientId) && !used(clientId) ? clientId : nextId(t, prefix);
}

/**
 * Records an observation for an active student (the caller checked the student). A visible
 * observation of a lesson also becomes the lesson's compte-rendu for the student.
 */
export function addObservation(
  t: TenantState,
  instructorId: string,
  s: StudentRecord,
  input: ObservationInput,
  source: FieldSource,
  date: string,
  now: Date,
  clientId?: string,
): ActionResult<{ observation: FieldObservation }> {
  const lesson = checkRecordLesson(t, instructorId, s.profile.id, input.lessonId);
  if (isFailure(lesson)) return lesson;
  const author = fullName(instructorOf(t, instructorId));
  const existing = livretRecordOf(t, s, now).observations;
  const observation: FieldObservation = {
    id: recordId(t, clientId, (id) => existing.some((o) => o.id === id), "obs"),
    studentId: s.profile.id,
    lessonId: lesson?.id ?? null,
    date,
    tags: [...input.tags],
    text: input.text,
    source,
    visibleToStudent: input.visibleToStudent,
    author,
  };
  writeObservation(t, s, observation, now);
  if (lesson && input.visibleToStudent && input.text && lesson.status !== "annule") {
    lesson.report = { competences: lesson.report?.competences ?? [], observations: input.text, author, at: date };
  }
  return { ok: true, data: { observation: structuredClone(observation) } };
}

/** Records a schema for an active student (the caller checked the student). */
export function addSchema(
  t: TenantState,
  state: OfficeState,
  instructorId: string,
  s: StudentRecord,
  input: SchemaInput,
  source: FieldSource,
  createdAt: string,
  clientId?: string,
): ActionResult<{ schema: FieldSchema }> {
  const lesson = checkRecordLesson(t, instructorId, s.profile.id, input.lessonId);
  if (isFailure(lesson)) return lesson;
  const schema: FieldSchema = {
    id: recordId(t, clientId, (id) => state.schemas.some((x) => x.id === id), "schema"),
    studentId: s.profile.id,
    lessonId: lesson?.id ?? null,
    templateId: input.templateId,
    title: input.title,
    caption: input.caption ?? "",
    strokes: structuredClone(input.strokes),
    createdAt,
    author: fullName(instructorOf(t, instructorId)),
    source,
  };
  state.schemas.push(schema);
  state.schemas.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { ok: true, data: { schema: structuredClone(schema) } };
}

/** Publishes a mock exam for an active student (the caller checked the student). */
export function addMockExam(
  t: TenantState,
  state: OfficeState,
  instructorId: string,
  s: StudentRecord,
  input: MockExamInput,
  source: FieldSource,
  date: string,
  clientId?: string,
): ActionResult<{ mockExam: MockExam }> {
  const lesson = checkRecordLesson(t, instructorId, s.profile.id, input.lessonId);
  if (isFailure(lesson)) return lesson;
  const total = mockExamTotal(input.scores);
  const number = keepMockExamNumbers(state, s.profile.id) + 1;
  const exam: MockExam = {
    id: recordId(t, clientId, (id) => state.mockExams.some((x) => x.id === id), "examen-blanc"),
    studentId: s.profile.id,
    instructor: instructorOf(t, instructorId),
    date,
    lessonId: lesson?.id ?? null,
    scores: { ...input.scores },
    eliminatingError: input.eliminatingError,
    report: input.report,
    total,
    max: MOCK_EXAM_MAX,
    favorable: mockExamFavorable(total, input.eliminatingError),
    source,
    number,
  };
  state.mockExams.push(exam);
  state.mockExams.sort((a, b) => b.date.localeCompare(a.date));
  return { ok: true, data: { mockExam: structuredClone(exam) } };
}

// ---------------------------------------------------------------------------
// Mutations: Bureau

/**
 * « Enregistrer (et envoyer vers ma tablette) »: the session goal (it becomes the lesson's
 * consigne, shown to the student too) and the private notes. Codes "introuvable", "cloturee"
 * (cancelled or closed lesson), "invalide" (fieldErrors objective, notes).
 */
export function writeLessonPreparation(
  tenantSlug: string,
  instructorId: string,
  lessonId: string,
  input: LessonPreparationInput,
  now: Date,
): ActionResult<{ preparation: LessonPreparationDetail }> {
  const { t, state } = officeContext(tenantSlug, now);
  const lesson = ownLesson(t, instructorId, lessonId);
  if (!lesson) return NOT_FOUND_LESSON;
  if (lesson.status === "annule" || lesson.status === "effectue") {
    return { ok: false, code: "cloturee", error: "Cette leçon est annulée ou clôturée : sa préparation ne se modifie plus." };
  }
  if (lesson.status === "a_replanifier") {
    return { ok: false, code: "cloturee", error: "Le secrétariat a retiré cette leçon du planning : elle se prépare une fois replanifiée." };
  }
  const objective = typeof input?.objective === "string" ? input.objective.replace(/\s+/g, " ").trim() : "";
  const notes = typeof input?.notes === "string" ? input.notes.trim() : "";
  const fieldErrors: Record<string, string> = {};
  if (objective.length > OBJECTIVE_MAX) fieldErrors.objective = `${OBJECTIVE_MAX} caractères au maximum.`;
  else if (!objective && input?.sendToTablet) fieldErrors.objective = "Indiquez l'objectif de la séance avant de l'envoyer vers la tablette.";
  if (notes.length > NOTES_MAX) fieldErrors.notes = "2 000 caractères au maximum.";
  if (Object.keys(fieldErrors).length > 0) return invalid(fieldErrors);
  lesson.objective = objective || undefined;
  const previous = state.preparations.get(lesson.id);
  state.preparations.set(lesson.id, {
    notes,
    readyForTabletAt: input.sendToTablet ? now.toISOString() : (previous?.readyForTabletAt ?? null),
    updatedAt: now.toISOString(),
  });
  return { ok: true, data: { preparation: readLessonPreparation(tenantSlug, instructorId, lessonId, now)! } };
}

/** An observation written from the Bureau (source "bureau"). Codes "introuvable", "invalide". */
export function writeOfficeObservation(
  tenantSlug: string,
  instructorId: string,
  input: ObservationInput,
  now: Date,
): ActionResult<{ observation: FieldObservation }> {
  const { t } = officeContext(tenantSlug, now);
  const normalized = normalizeObservation(input);
  if (!normalized.ok) return normalized;
  const s = activeStudentOf(t, instructorId, normalized.value.studentId, now);
  if (!s) return NOT_ACTIVE_STUDENT;
  return addObservation(t, instructorId, s, normalized.value, "bureau", now.toISOString(), now);
}

/** The typed Paris date and time as an instant, never to come; `now` when nothing was typed. */
function takenAtOf({ takenAt }: MockExamInput, now: Date): string | Failure {
  if (!takenAt) return now.toISOString();
  const at = parisDateTime(takenAt.slice(0, 10), Number(takenAt.slice(11, 13)), Number(takenAt.slice(14))).toISOString();
  return at > now.toISOString() ? invalid({ takenAt: "Un examen blanc à venir se réserve au planning." }) : at;
}

/**
 * Corrects one exam and no other: its id, number, lesson and instructor stay, what it said before
 * is kept. Codes "introuvable", "interdit" (another instructor's exam), "invalide".
 */
export function writeCorrectMockExam(tenantSlug: string, instructorId: string, examId: string, input: MockExamInput, now: Date): ActionResult<{ mockExam: MockExam }> {
  const { t, state } = officeContext(tenantSlug, now);
  const normalized = normalizeMockExam(input);
  if (!normalized.ok) return normalized;
  const { studentId, scores, eliminatingError, report } = normalized.value;
  const s = activeStudentOf(t, instructorId, studentId, now);
  if (!s) return NOT_ACTIVE_STUDENT;
  const exam = state.mockExams.find((x) => x.id === examId && x.studentId === studentId);
  if (!exam) return { ok: false, code: "introuvable", error: "Cet examen blanc est introuvable." };
  if (exam.instructor.id !== instructorId) return { ok: false, code: "interdit", error: `Seul ${fullName(exam.instructor)}, qui a fait passer cet examen, peut le corriger.` };
  const date = normalized.value.takenAt ? takenAtOf(normalized.value, now) : exam.date;
  if (typeof date !== "string") return date;
  keepMockExamNumbers(state, studentId);
  const by = fullName(instructorOf(t, instructorId));
  const previous = structuredClone({ date: exam.date, scores: exam.scores, eliminatingError: exam.eliminatingError, report: exam.report, total: exam.total, favorable: exam.favorable });
  const total = mockExamTotal(scores);
  Object.assign(exam, { date, scores: { ...scores }, eliminatingError, report, total, favorable: mockExamFavorable(total, eliminatingError) });
  (exam.corrections ??= []).push({ at: now.toISOString(), by, previous });
  state.mockExams.sort((a, b) => b.date.localeCompare(a.date));
  logAudit(t, by, "eleves", `Examen blanc n° ${exam.number} de ${fullName(s.profile)} corrigé`, now);
  return { ok: true, data: { mockExam: structuredClone(exam) } };
}

/**
 * « Publier le bilan d'examen blanc dans le dossier élève » from the Bureau (source "bureau").
 * Codes "introuvable", "invalide" (fieldErrors "scores.<id>", eliminatingError, report).
 */
export function writeOfficeMockExam(
  tenantSlug: string,
  instructorId: string,
  input: MockExamInput,
  now: Date,
): ActionResult<{ mockExam: MockExam }> {
  const { t, state } = officeContext(tenantSlug, now);
  const normalized = normalizeMockExam(input);
  if (!normalized.ok) return normalized;
  const s = activeStudentOf(t, instructorId, normalized.value.studentId, now);
  if (!s) return NOT_ACTIVE_STUDENT;
  const date = takenAtOf(normalized.value, now);
  if (typeof date !== "string") return date;
  const result = addMockExam(t, state, instructorId, s, normalized.value, "bureau", date);
  if (result.ok) {
    const e = result.data.mockExam;
    logAudit(
      t,
      fullName(instructorOf(t, instructorId)),
      "eleves",
      `Examen blanc publié pour ${fullName(s.profile)} : ${String(e.total).replace(".", ",")} / ${e.max} · ${e.favorable ? "favorable" : "défavorable"}`,
      now,
    );
  }
  return result;
}

// ---------------------------------------------------------------------------
// Mutations: requests to the secretariat (M8)

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** "HH:MM" on a whole or half hour → minutes, else NaN. */
function halfHourMinutes(value: unknown): number {
  if (typeof value !== "string" || !isValidTime(value)) return Number.NaN;
  const [h, m] = value.split(":").map(Number);
  return m === 0 || m === 30 ? h * 60 + m : Number.NaN;
}

/**
 * « Envoyer au secrétariat »: a slot proposed for an active student (1 to 3 h, within the opening
 * hours, not on a Sunday) or an unavailability. Codes "invalide" (fieldErrors kind, studentId,
 * date, startTime, endTime, object, details), "doublon" (the same request is already waiting),
 * "chevauchement" (an unavailability over a leave already validated).
 */
export function writeSecretariatRequest(
  tenantSlug: string,
  instructorId: string,
  input: SecretariatRequestInput,
  now: Date,
): ActionResult<{ request: SecretariatRequest }> {
  const { t, state } = officeContext(tenantSlug, now);
  const fieldErrors: Record<string, string> = {};
  const kind = input?.kind;
  if (kind !== "creneau_eleve" && kind !== "indisponibilite") fieldErrors.kind = "Choisissez le type de demande.";
  const today = dayKey(now.toISOString());
  const date = typeof input?.date === "string" ? input.date : "";
  const validDate = DATE_KEY.test(date) && addDays(date, 0) === date;
  if (!validDate) fieldErrors.date = "Indiquez une date.";
  else if (date < today) fieldErrors.date = "Cette date est passée.";
  else if (date > addDays(today, REQUEST_MAX_DAYS_AHEAD)) fieldErrors.date = "Une demande porte sur les 6 prochains mois au plus.";
  else if (kind === "creneau_eleve" && weekdayOf(date) === 0) fieldErrors.date = "L'auto-école est fermée le dimanche.";
  const from = halfHourMinutes(input?.startTime);
  const to = halfHourMinutes(input?.endTime);
  if (Number.isNaN(from) || from < REQUEST_HOURS.from * 60) fieldErrors.startTime = "Indiquez une heure de début (heure pile ou demie, dès 06:00).";
  if (Number.isNaN(to) || to > REQUEST_HOURS.to * 60) fieldErrors.endTime = "Indiquez une heure de fin (heure pile ou demie, jusqu'à 22:00).";
  else if (!Number.isNaN(from) && to <= from) fieldErrors.endTime = "La fin doit être après le début.";
  else if (kind === "creneau_eleve" && !Number.isNaN(from) && (to - from < REQUEST_SLOT_HOURS.min * 60 || to - from > REQUEST_SLOT_HOURS.max * 60)) {
    fieldErrors.endTime = "Un créneau élève dure de 1 h à 3 h.";
  }
  const object = typeof input?.object === "string" ? cleanText(input.object, REQUEST_OBJECT_MAX) : null;
  if (!object) fieldErrors.object = `Indiquez l'objet de la demande (${REQUEST_OBJECT_MAX} caractères au plus).`;
  const details = typeof input?.details === "string" ? input.details.trim() : "";
  if (details.length > REQUEST_DETAILS_MAX) fieldErrors.details = "1 000 caractères au maximum.";
  let student: StudentRecord | null = null;
  if (kind === "creneau_eleve") {
    student = typeof input?.studentId === "string" ? activeStudentOf(t, instructorId, input.studentId, now) : null;
    if (!student) fieldErrors.studentId = "Choisissez un de vos élèves actifs.";
  }
  const start = validDate && !Number.isNaN(from) ? parisDateTime(date, Math.floor(from / 60), from % 60) : null;
  const end = validDate && !Number.isNaN(to) ? parisDateTime(date, Math.floor(to / 60), to % 60) : null;
  if (start && !fieldErrors.startTime && start.getTime() <= now.getTime()) fieldErrors.startTime = "Cette heure est déjà passée.";
  if (Object.keys(fieldErrors).length > 0 || !start || !end || !object || (kind !== "creneau_eleve" && kind !== "indisponibilite")) {
    return invalid(fieldErrors);
  }
  const startIso = start.toISOString();
  const endIso = end.toISOString();
  const twin = state.requests.find(
    (r) => r.instructorId === instructorId && r.status === "en_attente" && r.kind === kind && r.start === startIso && r.end === endIso && r.studentId === (student?.profile.id ?? null),
  );
  if (twin) return { ok: false, code: "doublon", error: "Cette demande attend déjà la réponse du secrétariat." };
  if (kind === "indisponibilite" && instructorUnavailable(t, instructorId, start.getTime(), end.getTime())) {
    return { ok: false, code: "chevauchement", error: "Une indisponibilité est déjà enregistrée sur cette période." };
  }
  const record: RequestRecord = {
    id: nextId(t, "demande"),
    kind,
    status: "en_attente",
    instructorId,
    studentId: student?.profile.id ?? null,
    date,
    start: startIso,
    end: endIso,
    object,
    details,
    secretaryComment: "",
    createdAt: now.toISOString(),
    decidedAt: null,
    decidedBy: null,
    lessonId: null,
    leaveId: null,
  };
  state.requests.push(record);
  return { ok: true, data: { request: requestView(t, record) } };
}

function leaveConflictOf(t: TenantState, lesson: Lesson): LeaveConflict {
  const profile = t.students.get(lesson.studentId)?.profile;
  return { lessonId: lesson.id, start: lesson.start, end: lesson.end, type: lesson.type, studentName: profile ? fullName(profile) : "Élève" };
}

/** « le jeudi 26 novembre de 16:00 à 17:00 ». */
const requestWhen = (r: { start: string; end: string }) =>
  `le ${formatDateLong(r.start).toLowerCase()} de ${formatTimeRange(r.start, r.end).replace(" – ", " à ")}`;

/**
 * The secretariat validates or refuses an instructor's request (a comment is required to refuse).
 * A validated slot creates the lesson with the planning's rules (writeCreateLesson: code "conflit"
 * lists the conflicts, `force` saves anyway — the API allows it with "planning.forcer"); a validated
 * unavailability creates the leave and returns the lessons it overlaps, for the secretary to move.
 * Logged in the audit journal. Codes "introuvable", "deja_traitee", "invalide" (fieldErrors comment),
 * "chevauchement", and writeCreateLesson's codes.
 */
export function writeDecideSecretariatRequest(
  tenantSlug: string,
  actorName: string,
  requestId: string,
  input: SecretariatDecisionInput,
  now: Date,
): ActionResult<SecretariatDecisionResult> {
  const { t, state } = officeContext(tenantSlug, now);
  const record = state.requests.find((r) => r.id === requestId);
  if (!record) return { ok: false, code: "introuvable", error: "Cette demande est introuvable." };
  if (record.status !== "en_attente") return { ok: false, code: "deja_traitee", error: "Cette demande a déjà été traitée." };
  const decision = input?.decision;
  const comment = typeof input?.comment === "string" ? input.comment.trim() : "";
  if (decision !== "validee" && decision !== "refusee") return { ok: false, code: "invalide", error: "Décision inconnue." };
  if (comment.length > DECISION_COMMENT_MAX) return invalid({ comment: "500 caractères au maximum." });
  if (decision === "refusee" && !comment) return invalid({ comment: "Expliquez au moniteur pourquoi la demande est refusée." });
  const instructor = instructorOf(t, record.instructorId);
  const studentProfile = record.studentId ? t.students.get(record.studentId)?.profile : undefined;
  const what =
    record.kind === "creneau_eleve"
      ? `créneau proposé pour ${studentProfile ? fullName(studentProfile) : "un élève"} ${requestWhen(record)}`
      : `indisponibilité ${requestWhen(record)}`;

  let lesson: Lesson | null = null;
  let leave: Leave | null = null;
  let lessonsToMove: LeaveConflict[] = [];
  if (decision === "validee" && record.kind === "creneau_eleve") {
    if (!record.studentId) return { ok: false, code: "introuvable", error: "L'élève de cette demande est introuvable." };
    const created = writeCreateLesson(
      tenantSlug,
      {
        studentId: record.studentId,
        type: "conduite",
        instructorId: record.instructorId,
        vehicleId: "auto",
        start: record.start,
        durationHours: (Date.parse(record.end) - Date.parse(record.start)) / HOUR_MS,
      },
      now,
      { force: input.force === true },
    );
    if (!created.ok) return created;
    lesson = created.data.lesson;
    record.lessonId = lesson.id;
  } else if (decision === "validee") {
    const start = Date.parse(record.start);
    const end = Date.parse(record.end);
    if (instructorUnavailable(t, record.instructorId, start, end)) {
      return { ok: false, code: "chevauchement", error: `${fullName(instructor)} a déjà une indisponibilité sur cette période.` };
    }
    leave = { id: nextId(t, "indispo"), instructorId: record.instructorId, start: record.start, end: record.end, reason: record.object };
    t.leaves.push(leave);
    record.leaveId = leave.id;
    lessonsToMove = t.lessons
      .filter((l) => l.instructor?.id === record.instructorId && isActiveLesson(l) && overlaps(l, start, end))
      .sort((a, b) => a.start.localeCompare(b.start))
      .map((l) => leaveConflictOf(t, l));
  }
  record.status = decision;
  record.secretaryComment = comment;
  record.decidedAt = now.toISOString();
  record.decidedBy = actorName;
  const outcome =
    decision === "refusee"
      ? "refusée"
      : record.kind === "creneau_eleve"
        ? "validée, leçon ajoutée au planning"
        : `validée, indisponibilité enregistrée${lessonsToMove.length > 0 ? ` (${lessonsToMove.length} leçon${lessonsToMove.length > 1 ? "s" : ""} à déplacer)` : ""}`;
  logAudit(t, actorName, "planning", `Demande de ${fullName(instructor)} : ${what} — ${outcome}`, now);
  return { ok: true, data: { request: requestView(t, record), lesson, leave, lessonsToMove } };
}

// ---------------------------------------------------------------------------
// Sync conflicts: the staff view (the records are written by instructor-sync.ts)

export function conflictView(t: TenantState, c: ConflictRecord): SyncConflict {
  const lesson = c.lessonId ? t.lessons.find((l) => l.id === c.lessonId) : undefined;
  const profile = c.studentId ? t.students.get(c.studentId)?.profile : undefined;
  return {
    id: c.id,
    code: c.code,
    status: c.status,
    createdAt: c.createdAt,
    instructor: instructorOf(t, c.instructorId),
    student: profile ? { id: profile.id, firstName: profile.firstName, lastName: profile.lastName } : null,
    lesson: lesson ? { id: lesson.id, start: lesson.start, end: lesson.end, type: lesson.type, status: lesson.status } : null,
    operation: { operationId: c.operation.operationId, type: c.operation.type, clientTimestamp: c.operation.clientTimestamp },
    tabletSummary: c.tabletSummary,
    reason: c.reason,
    decisionRight: decisionRightOf(c),
    resolution: c.resolution ? { ...c.resolution } : null,
  };
}

/**
 * The planning right that arbitrates a conflict (P2: each right governs its action wherever it is
 * done): accepting or refusing a tablet's closing or absence is a presence decision, a field
 * cancellation a cancellation; the rest (REMC levels, schemas, observations…) planning management.
 */
function decisionRightOf(c: ConflictRecord): Permission {
  const operation = c.operation;
  if (operation.type === "LESSON_COMPLETE_AND_SIGN") return "planning.presence";
  if (operation.type === "LESSON_CANCEL_FIELD") return operation.payload && isAbsenceReason(operation.payload.reason) ? "planning.presence" : "planning.annuler";
  return "planning.gerer";
}

// ---------------------------------------------------------------------------
// Field cancellations: the staff view (« Annulations terrain »)

/** How far back the field cancellations are listed. */
const FIELD_CANCELLATIONS_DAYS = 14;

/**
 * « Annulations terrain »: cancellations and absences reported from the tablets over the last 14
 * days (by report time), the ones to handle first (latest first), then the handled ones.
 */
export function readFieldCancellations(tenantSlug: string, now: Date): FieldCancellationNotice[] {
  const { t, state } = officeContext(tenantSlug, now);
  const since = new Date(now.getTime() - FIELD_CANCELLATIONS_DAYS * DAY_MS).toISOString();
  const notices: FieldCancellationNotice[] = [];
  for (const lesson of t.lessons) {
    const field = lesson.status === "annule" ? lesson.cancellation?.field : undefined;
    if (!field || !lesson.instructor || field.reportedAt < since) continue;
    const profile = t.students.get(lesson.studentId)?.profile;
    notices.push({
      lessonId: lesson.id,
      lesson: { start: lesson.start, end: lesson.end, type: lesson.type, durationHours: lesson.durationHours, freeCancellationUntil: lesson.freeCancellationUntil },
      student: { id: lesson.studentId, firstName: profile?.firstName ?? "Élève", lastName: profile?.lastName ?? "" },
      instructor: { ...lesson.instructor },
      reason: field.reason,
      comment: field.comment,
      reportedBy: field.reportedBy,
      reportedAt: field.reportedAt,
      chargedHours: lesson.chargedHours ?? 0,
      noShow: Boolean(lesson.noShow),
      handled: state.handledCancellations.get(lesson.id) ?? null,
    });
  }
  return notices.sort((a, b) => {
    if (Boolean(a.handled) !== Boolean(b.handled)) return a.handled ? 1 : -1;
    return b.reportedAt.localeCompare(a.reportedAt);
  });
}

/** « Marquer comme traitée » (slot freed or rescheduled). Codes "introuvable", "deja_traitee". Logged. */
export function writeHandleFieldCancellation(tenantSlug: string, actorName: string, lessonId: string, now: Date): ActionResult<{ notice: FieldCancellationNotice }> {
  const { t, state } = officeContext(tenantSlug, now);
  const lesson = t.lessons.find((l) => l.id === lessonId);
  const field = lesson?.status === "annule" ? lesson.cancellation?.field : undefined;
  if (!lesson || !field) return { ok: false, code: "introuvable", error: "Cette annulation est introuvable : la leçon a peut-être été replanifiée." };
  if (state.handledCancellations.has(lessonId)) return { ok: false, code: "deja_traitee", error: "Cette annulation est déjà marquée comme traitée." };
  state.handledCancellations.set(lessonId, { at: now.toISOString(), by: actorName });
  const profile = t.students.get(lesson.studentId)?.profile;
  logAudit(
    t,
    actorName,
    "planning",
    `Annulation terrain traitée : leçon de ${profile ? fullName(profile) : "l'élève"} du ${formatDate(lesson.start)} (signalée par ${field.reportedBy})`,
    now,
  );
  const notice = readFieldCancellations(tenantSlug, now).find((n) => n.lessonId === lessonId);
  return notice ? { ok: true, data: { notice } } : { ok: false, code: "introuvable", error: "Cette annulation est introuvable." };
}

/** « Conflits de synchronisation »: open ones first (oldest first), then the resolved ones (latest first). */
export function readSyncConflicts(tenantSlug: string, now: Date): SyncConflict[] {
  const { t, state } = officeContext(tenantSlug, now);
  return [...state.conflicts]
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === "ouvert" ? -1 : 1;
      return a.status === "ouvert" ? a.createdAt.localeCompare(b.createdAt) : (b.resolution?.at ?? "").localeCompare(a.resolution?.at ?? "");
    })
    .map((c) => conflictView(t, c));
}

// ---------------------------------------------------------------------------
// Demo seeds (M15): dupont, Sophie Laurent, and a lighter set for Karim Benali. Dates are relative
// to the first access. The timetable is only touched at hours the instructor-space fixtures never
// use (12:00 and 13:00 are theirs).

type P = [number, number];
const px = (x: number, y: number): P => [round3(x / 400), round3(y / 250)];
const path = (points: Array<[number, number]>): P[] => points.map(([x, y]) => px(x, y));

/** Points on a circle of the drawing (degrees, screen coordinates: 90° is below the centre). */
function arc(cx: number, cy: number, r: number, fromDeg: number, toDeg: number, steps = 14): P[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const angle = ((fromDeg + ((toDeg - fromDeg) * i) / steps) * Math.PI) / 180;
    return px(cx + r * Math.cos(angle), cy + r * Math.sin(angle));
  });
}

/** A small loop around a point (« point de vigilance »). */
const ring = (x: number, y: number, r = 9) => arc(x, y, r, 0, 360, 12);

/** Strokes of the demo schemas, by template (French giratoires turn counter-clockwise). */
export const SEED_STROKES: Record<SchemaTemplateId, SchemaStroke[]> = {
  "giratoire-2-voies": [
    { tool: "eleve", points: [...path([[214, 250], [214, 200]]), ...arc(200, 125, 68, 78, -172), ...path([[60, 112], [0, 111]])] },
    { tool: "conseillee", points: [...path([[214, 250], [214, 200]]), ...arc(200, 125, 48, 70, -140), ...arc(200, 125, 62, -150, -172, 3), ...path([[70, 111], [0, 111]])] },
    { tool: "vigilance", points: ring(122, 104) },
  ],
  "carrefour-feux": [
    { tool: "eleve", points: path([[215, 250], [215, 200], [214, 172], [204, 150], [188, 130], [166, 119], [136, 115], [70, 114], [0, 113]]) },
    { tool: "conseillee", points: path([[215, 250], [215, 200], [215, 165], [212, 150], [204, 138], [192, 126], [176, 116], [156, 111], [120, 110], [60, 110], [0, 110]]) },
    { tool: "vigilance", points: ring(152, 136) },
  ],
  "insertion-voie-rapide": [
    { tool: "eleve", points: path([[10, 236], [60, 210], [110, 182], [150, 168], [175, 156], [195, 141], [230, 132], [300, 130], [400, 130]]) },
    { tool: "conseillee", points: path([[10, 232], [60, 205], [110, 178], [150, 166], [200, 164], [250, 162], [290, 150], [320, 137], [360, 130], [400, 130]]) },
    { tool: "vigilance", points: ring(250, 128, 11) },
  ],
  "rangement-bataille-creneau": [
    { tool: "eleve", points: path([[330, 115], [280, 112], [245, 100], [222, 82], [205, 70], [186, 70]]) },
    { tool: "conseillee", points: path([[330, 112], [290, 110], [255, 104], [232, 92], [214, 82], [195, 77], [174, 76]]) },
    { tool: "vigilance", points: ring(210, 64, 8) },
  ],
  "priorite-droite": [
    { tool: "eleve", points: path([[210, 250], [210, 170], [210, 100], [210, 0]]) },
    { tool: "conseillee", points: path([[220, 250], [220, 200], [220, 164]]) },
    { tool: "vigilance", points: ring(252, 110) },
  ],
  stop: [
    { tool: "eleve", points: path([[210, 250], [210, 170], [208, 140], [194, 118], [160, 111], [0, 110]]) },
    { tool: "conseillee", points: path([[220, 250], [220, 200], [220, 166]]) },
    { tool: "vigilance", points: ring(130, 140) },
  ],
  "cedez-passage": [
    { tool: "eleve", points: path([[208, 250], [208, 175], [216, 140], [246, 121], [300, 128], [400, 137]]) },
    { tool: "conseillee", points: path([[220, 250], [220, 185], [223, 164], [236, 149], [262, 142], [400, 142]]) },
    { tool: "vigilance", points: ring(132, 140) },
  ],
  "tourne-gauche": [
    { tool: "eleve", points: path([[0, 158], [90, 157], [146, 150], [176, 120], [186, 84], [188, 0]]) },
    { tool: "conseillee", points: path([[0, 153], [44, 152], [84, 136], [120, 126], [172, 124], [198, 114], [212, 94], [215, 66], [215, 0]]) },
    { tool: "vigilance", points: ring(246, 95) },
  ],
  "passage-pieton": [
    { tool: "eleve", points: path([[0, 136], [150, 136], [290, 136], [400, 136]]) },
    { tool: "conseillee", points: path([[0, 146], [80, 146], [152, 146]]) },
    { tool: "vigilance", points: ring(198, 84, 11) },
  ],
  "sas-velo": [
    { tool: "eleve", points: path([[232, 250], [232, 200], [232, 138]]) },
    { tool: "conseillee", points: path([[218, 250], [218, 210], [218, 178]]) },
    { tool: "vigilance", points: ring(260, 200, 13) },
  ],
  "passage-niveau": [
    { tool: "eleve", points: path([[0, 136], [110, 136], [200, 136], [240, 136]]) },
    { tool: "conseillee", points: path([[0, 146], [70, 146], [132, 146]]) },
    { tool: "vigilance", points: ring(200, 140, 13) },
  ],
  "zone-30": [
    { tool: "eleve", points: path([[0, 128], [110, 118], [190, 116], [280, 126], [400, 130]]) },
    { tool: "conseillee", points: path([[0, 136], [150, 135], [262, 135]]) },
    { tool: "vigilance", points: ring(315, 168) },
  ],
  depassement: [
    { tool: "eleve", points: path([[0, 143], [44, 140], [78, 131], [118, 131], [190, 140], [270, 144], [400, 144]]) },
    { tool: "conseillee", points: path([[0, 141], [28, 135], [56, 116], [122, 113], [166, 122], [208, 138], [400, 141]]) },
    { tool: "vigilance", points: ring(262, 125) },
  ],
  "sortie-voie-rapide": [
    { tool: "eleve", points: path([[0, 126], [130, 126], [236, 138], [272, 162], [320, 190], [400, 236]]) },
    { tool: "conseillee", points: path([[0, 134], [48, 138], [90, 160], [140, 165], [246, 165], [290, 180], [400, 232]]) },
    { tool: "vigilance", points: ring(80, 142) },
  ],
  "corridor-securite": [
    { tool: "eleve", points: path([[0, 118], [200, 118], [400, 118]]) },
    { tool: "conseillee", points: path([[0, 110], [150, 108], [186, 96], [214, 81], [330, 78], [400, 78]]) },
    { tool: "vigilance", points: ring(146, 78) },
  ],
  "rangement-epi": [
    { tool: "eleve", points: path([[0, 118], [96, 118], [138, 122], [158, 142], [178, 176]]) },
    { tool: "conseillee", points: path([[0, 106], [106, 105], [138, 112], [158, 138], [176, 168]]) },
    { tool: "vigilance", points: ring(192, 138) },
  ],
  "demi-tour": [
    { tool: "eleve", points: path([[0, 132], [150, 132], [280, 134], [240, 138], [206, 152], [190, 184], [186, 226]]) },
    { tool: "conseillee", points: path([[0, 140], [170, 140], [286, 141], [248, 143], [224, 158], [216, 186], [215, 230]]) },
    { tool: "vigilance", points: ring(158, 206, 11) },
  ],
};

type SeedSchema = { templateId: SchemaTemplateId; title: string; caption: string; daysAgo: number };
type SeedObservation = { tags: string[]; text: string; daysAgo: number; source: FieldSource; visible: boolean };

const SCHEMA_SEEDS: Record<string, SeedSchema[]> = {
  "s-lea": [
    {
      templateId: "giratoire-2-voies",
      title: "Giratoire 2 voies — sortie à gauche",
      caption: "Rester sur la voie intérieure jusqu'à la sortie précédente, puis clignotant à droite et contrôle de l'angle mort.",
      daysAgo: 2,
    },
    {
      templateId: "insertion-voie-rapide",
      title: "Insertion voie rapide (A86)",
      caption: "Accélération franche sur la voie d'insertion jusqu'à 90 km/h avant de s'insérer.",
      daysAgo: 6,
    },
    { templateId: "carrefour-feux", title: "Carrefour à feux — tourne-à-gauche", caption: "Avancer au centre du carrefour et céder le passage aux piétons.", daysAgo: 13 },
  ],
  "s-nina": [
    { templateId: "insertion-voie-rapide", title: "Insertion sur le périphérique", caption: "Regarder loin, choisir son intervalle tôt.", daysAgo: 5 },
    { templateId: "rangement-bataille-creneau", title: "Créneau en rue étroite", caption: "Repère : le rétroviseur aligné avec le pare-chocs du véhicule de devant.", daysAgo: 12 },
  ],
  "u-jules": [
    { templateId: "giratoire-2-voies", title: "Giratoire de la Nation", caption: "Choisir sa voie avant l'entrée selon la sortie.", daysAgo: 7 },
    { templateId: "rangement-bataille-creneau", title: "Créneau à droite", caption: "Braquer plus tard : l'arrière doit d'abord dépasser le véhicule garé.", daysAgo: 3 },
  ],
  "s-sarah": [{ templateId: "carrefour-feux", title: "Feux et passages piétons", caption: "Anticiper le feu orange : freinage dégressif.", daysAgo: 4 }],
  "s-camille": [{ templateId: "rangement-bataille-creneau", title: "Rangement en bataille", caption: "Marche arrière lente, contrôles à droite et à gauche.", daysAgo: 2 }],
  "s-mehdi": [{ templateId: "insertion-voie-rapide", title: "Insertion A4", caption: "Clignotant plus tôt, regarder par-dessus l'épaule.", daysAgo: 4 }],
  "s-tom": [{ templateId: "carrefour-feux", title: "Carrefour Oberkampf", caption: "Placement à droite avant de tourner à droite.", daysAgo: 6 }],
};

const OBSERVATION_SEEDS: Record<string, SeedObservation[]> = {
  "s-lea": [
    {
      tags: ["Insertion voie rapide", "Anticipation giratoire"],
      text: "Très belle maîtrise des trajectoires en giratoire. Penser à anticiper davantage le contrôle de l'angle mort gauche avant l'insertion.",
      daysAgo: 2,
      source: "tablette",
      visible: true,
    },
    { tags: ["Créneau", "Contrôles rétros"], text: "Manœuvre en rue étroite réussie sans reprise.", daysAgo: 6, source: "tablette", visible: true },
    {
      tags: ["AFFI"],
      text: "Objectif : valider C4 en autonomie à la prochaine séance, puis signer l'AFFI et caler le rendez-vous préalable avec Mme Fontaine.",
      daysAgo: 1,
      source: "bureau",
      visible: false,
    },
  ],
  "s-nina": [
    { tags: ["Allure adaptée", "Écoconduite"], text: "Conduite souple et économique sur le périphérique, bon usage du frein moteur.", daysAgo: 5, source: "tablette", visible: true },
  ],
  "u-jules": [
    {
      tags: ["Contrôles rétros", "Angle mort"],
      text: "Bonne progression sur l'observation. Verbalisez encore vos contrôles avant chaque changement de direction.",
      daysAgo: 7,
      source: "tablette",
      visible: true,
    },
    { tags: ["Priorités à droite"], text: "Priorités à droite encore hésitantes en zone 30 : à retravailler.", daysAgo: 3, source: "tablette", visible: true },
  ],
  "s-sarah": [{ tags: ["Dosage freinage"], text: "Freinage encore brusque à l'approche des feux.", daysAgo: 4, source: "tablette", visible: true }],
  "s-camille": [{ tags: ["Rétrogradage souple"], text: "Rétrogradages plus fluides ; continuer à regarder loin.", daysAgo: 2, source: "tablette", visible: true }],
  "s-mehdi": [{ tags: ["Insertion voie rapide"], text: "Insertion encore timide : accélérer franchement.", daysAgo: 4, source: "tablette", visible: true }],
  "s-tom": [{ tags: ["Placement chaussée"], text: "Placement trop à gauche en ville, à corriger.", daysAgo: 6, source: "tablette", visible: false }],
};

/** Generic records for the other students of an instructor (the generated ones of the demo). */
const GENERIC_SCHEMA: SeedSchema = { templateId: "giratoire-2-voies", title: "Giratoire 2 voies", caption: "Placement à l'entrée selon la sortie.", daysAgo: 5 };
const GENERIC_OBSERVATION: SeedObservation = {
  tags: ["Contrôles rétros", "Placement chaussée"],
  text: "Séance régulière : contrôles plus systématiques, placement à affiner en agglomération.",
  daysAgo: 5,
  source: "tablette",
  visible: true,
};

const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

/** The frozen version of a seeded closing, as the tablet writes it: it passes the server's check like a real one. */
function seedSeal(t: TenantState, state: OfficeState, lesson: Lesson, durationHours: number, signerName: string, signedAt: string): { sealed: string; fingerprint: string } {
  const instructor = { id: lesson.instructor!.id, name: instructorLabel(lesson) };
  const drawing = sha256(signatureText(SEED_SIGNATURE));
  const sealed = sealText(
    t.slug,
    {
      fileReference: fileReferenceOf(t, lesson.studentId),
      studentId: lesson.studentId,
      studentName: signerName,
      lessonId: lesson.id,
      lessonVersion: lessonVersionOf({ ...lesson, status: "confirme" }),
      kind: kindLabelOf(t.students.get(lesson.studentId), lesson),
      start: lesson.start,
      durationMinutes: durationHours * 60,
      plannedInstructor: null,
      instructor,
      authorization: { number: authorizationOf(state, instructor.id).number ?? "", validUntil: null },
      remarks: [],
      signer: "eleve",
      signerName,
    },
    [
      { role: "eleve", name: signerName, at: signedAt, sha256: drawing },
      { role: "moniteur", name: instructor.name, at: signedAt, sha256: drawing },
    ],
    signedAt,
  );
  return { sealed, fingerprint: sha256(sealed) };
}

/** A signature drawn on the tablet, as strokes (seed only). */
export const SEED_SIGNATURE: FieldSignature = {
  format: "strokes",
  strokes: [path([[20, 160], [60, 120], [80, 150], [110, 110], [140, 150], [180, 120], [220, 140]]), path([[230, 100], [240, 170]])],
};

/** A past journal entry, inserted at its place (the journal is newest first). */
function seedAudit(t: TenantState, actor: string, summary: string, at: Date): void {
  const entry = { id: nextId(t, "audit"), at: at.toISOString(), actor, category: "planning" as const, summary };
  const index = t.audit.findIndex((e) => e.at < entry.at);
  t.audit.splice(index === -1 ? t.audit.length : index, 0, entry);
}

/** The instant `days` before now at `hour` (Paris), never after now. */
function seedAt(now: Date, daysAgo: number, hour: number, minute = 0): string {
  const day = addDays(dayKey(now.toISOString()), -daysAgo);
  return new Date(Math.min(parisDateTime(day, hour, minute).getTime(), now.getTime() - 60_000)).toISOString();
}

/** The latest done lesson of the student with the instructor before `at` (to link a record to it). */
function lessonBefore(t: TenantState, instructorId: string, studentId: string, at: string): Lesson | undefined {
  return t.lessons
    .filter((l) => l.studentId === studentId && l.instructor?.id === instructorId && l.status === "effectue" && l.end <= at)
    .sort((a, b) => b.start.localeCompare(a.start))[0];
}

/** Hours the seeds may use to place a lesson (never 12:00 nor 13:00: the instructor space's fixtures). */
const SEED_HOURS = [10, 14, 16, 9, 15, 17, 8, 11];

/** Creates a lesson with the planning's rules at the first free candidate time; null when none. */
export function seedLesson(
  t: TenantState,
  input: { studentId: string; instructorId: string; type: LessonType; hours: number },
  days: number[],
  now: Date,
): Lesson | null {
  const today = dayKey(now.toISOString());
  for (const offset of days) {
    const day = addDays(today, offset);
    const weekday = weekdayOf(day);
    if (weekday === 0) continue;
    for (const hour of SEED_HOURS) {
      if (weekday === 6 && hour + input.hours > 13) continue;
      if (hour + input.hours > 20) continue;
      const created = writeCreateLesson(
        t.slug,
        { studentId: input.studentId, type: input.type, instructorId: input.instructorId, vehicleId: "auto", start: parisDateTime(day, hour).toISOString(), durationHours: input.hours },
        now,
      );
      if (created.ok) return created.data.lesson;
    }
  }
  return null;
}

function seedRecords(t: TenantState, state: OfficeState, instructorId: string, s: StudentRecord, now: Date, generic: boolean): void {
  const schemas = Object.hasOwn(SCHEMA_SEEDS, s.profile.id) ? SCHEMA_SEEDS[s.profile.id] : generic ? [GENERIC_SCHEMA] : [];
  for (const [i, seed] of schemas.entries()) {
    const at = seedAt(now, seed.daysAgo, 11, 20 + i);
    const lesson = lessonBefore(t, instructorId, s.profile.id, at);
    addSchema(
      t,
      state,
      instructorId,
      s,
      { studentId: s.profile.id, lessonId: lesson?.id ?? null, templateId: seed.templateId, title: seed.title, caption: seed.caption, strokes: SEED_STROKES[seed.templateId] },
      "tablette",
      at,
    );
  }
  const observations = Object.hasOwn(OBSERVATION_SEEDS, s.profile.id) ? OBSERVATION_SEEDS[s.profile.id] : generic ? [GENERIC_OBSERVATION] : [];
  for (const [i, seed] of observations.entries()) {
    const at = seedAt(now, seed.daysAgo, 18, 10 + i);
    const lesson = seed.source === "tablette" ? lessonBefore(t, instructorId, s.profile.id, at) : undefined;
    const input = { studentId: s.profile.id, lessonId: lesson?.id ?? null, tags: seed.tags, text: seed.text, visibleToStudent: seed.visible };
    addObservation(t, instructorId, s, input, seed.source, at, now);
  }
}

function seedOffice(t: TenantState, state: OfficeState, now: Date): void {
  if (t.slug !== "dupont") return;
  const sophie = "i-sophie";
  const karim = "i-karim";
  if (!t.staff.instructors.some((i) => i.id === sophie)) return;
  const nowIso = now.toISOString();
  const today = dayKey(nowIso);
  const monday = mondayOf(today);
  const weekFrom = parisDateTime(monday).getTime();
  const weekTo = parisDateTime(addDays(monday, 7)).getTime();
  const inWeek = (l: Lesson) => Date.parse(l.start) >= weekFrom && Date.parse(l.start) < weekTo;
  const assistante = USERS.find((u) => u.tenantSlug === t.slug && u.role === "assistante");
  const gerant = USERS.find((u) => u.tenantSlug === t.slug && u.role === "gerant");
  const secretary = assistante ? fullName(assistante) : "Le secrétariat";
  const manager = gerant ? fullName(gerant) : "La direction";

  // Tablets: Sophie synchronised this morning (« aujourd'hui à 08:12 »), Karim last evening.
  const morning = parisDateTime(today, 8, 12).getTime();
  state.sync.set(`${sophie}|seed-tablette-t1`, {
    instructorId: sophie,
    deviceKey: "seed-tablette-t1",
    lastSyncAt: new Date(morning <= now.getTime() ? morning : parisDateTime(addDays(today, -1), 18, 40).getTime()).toISOString(),
    device: "Tablette T1",
    reportedPending: 0,
    reportedAt: null,
  });
  state.sync.set(`${karim}|seed-tablette-t2`, {
    instructorId: karim,
    deviceKey: "seed-tablette-t2",
    lastSyncAt: parisDateTime(addDays(today, -1), 18, 5).toISOString(),
    device: "Tablette T2",
    reportedPending: 0,
    reportedAt: null,
  });

  // An exam in 6 days for one of Sophie's students (« Examen pratique dans 6 jours »).
  const examStudent = ["s-sarah", "s-camille"].map((id) => t.students.get(id)).find((s): s is StudentRecord => s !== undefined);
  if (examStudent) {
    const exam = seedLesson(t, { studentId: examStudent.profile.id, instructorId: sophie, type: "examen", hours: 1 }, [6, 5, 7, 8], now);
    if (exam) exam.meetingPoint = "Centre d'examen du permis — Paris Nord (Bobigny)";
  }

  // A sync conflict waiting at the office: the latest lesson the secretariat closed (2 h) before the
  // tablet sent its own closing (1,5 h).
  const conflictLesson = t.lessons
    .filter((l) => l.instructor?.id === sophie && l.status === "effectue" && l.durationHours >= 1.5 && l.id.startsWith(`l-${t.slug}-`) && Date.parse(l.end) > now.getTime() - 5 * DAY_MS)
    .sort((a, b) => b.start.localeCompare(a.start))[0];
  if (conflictLesson) {
    const profile = t.students.get(conflictLesson.studentId)?.profile;
    const signedAt = new Date(Date.parse(conflictLesson.end) - 30 * 60_000).toISOString();
    const signerName = profile ? fullName(profile) : "Élève";
    const durationHours = conflictLesson.durationHours - 0.5;
    const operation: FieldOperation = {
      operationId: `seed-${hashText(conflictLesson.id)}-close`,
      clientTimestamp: signedAt,
      type: "LESSON_COMPLETE_AND_SIGN",
      payload: {
        lessonId: conflictLesson.id,
        lessonVersion: lessonVersionOf({ ...conflictLesson, status: "confirme" }),
        durationHours,
        signer: "eleve",
        signerName,
        studentSignature: SEED_SIGNATURE,
        instructorSignature: SEED_SIGNATURE,
        signedAtLocal: signedAt,
        ...seedSeal(t, state, conflictLesson, durationHours, signerName, signedAt),
      },
    };
    const createdAt = new Date(Math.min(Date.parse(conflictLesson.end) + 3 * HOUR_MS, now.getTime() - HOUR_MS)).toISOString();
    const conflict: ConflictRecord = {
      id: nextId(t, "conflit"),
      code: "CONFLICT_REVIEW",
      status: "ouvert",
      createdAt,
      instructorId: sophie,
      studentId: conflictLesson.studentId,
      lessonId: conflictLesson.id,
      operation,
      tabletSummary: `Clôture signée par l'élève (${signerName}), ${formatHours(conflictLesson.durationHours - 0.5)}, le ${formatDate(signedAt)} à ${formatTime(signedAt)}`,
      reason: `La séance avait déjà été clôturée par le secrétariat (${formatHours(conflictLesson.durationHours)}) avant la synchronisation de la tablette.`,
      resolution: null,
    };
    state.conflicts.push(conflict);
    state.processed.set(operation.operationId, {
      instructorId: sophie,
      type: operation.type,
      status: "conflict",
      conflictCode: conflict.code,
      conflictId: conflict.id,
      message: conflict.reason,
      lessonId: conflictLesson.id,
      studentId: conflictLesson.studentId,
      at: createdAt,
    });
  }

  // This week: the lessons Sophie gave are closed and signed on the tablet.
  for (const l of t.lessons) {
    if (l.instructor?.id !== sophie || l.status !== "effectue" || !inWeek(l) || l.id === conflictLesson?.id) continue;
    const profile = t.students.get(l.studentId)?.profile;
    const signedAtLocal = new Date(Date.parse(l.end) - 2 * 60_000).toISOString();
    const signerName = profile ? fullName(profile) : "Élève";
    state.proofs.set(l.id, {
      instructorId: sophie,
      signedAtLocal,
      receivedAt: new Date(Math.min(Date.parse(l.end) + 2 * HOUR_MS, now.getTime() - 60_000)).toISOString(),
      durationHours: l.durationHours,
      signer: "eleve",
      signerName,
      ...seedSeal(t, state, l, l.durationHours, signerName, signedAtLocal),
      source: "tablette",
      studentSignature: SEED_SIGNATURE,
      instructorSignature: SEED_SIGNATURE,
    });
  }

  // Upcoming lessons of the week: two prepared and sent to the tablet, the others to prepare, one
  // cancelled from the tablet (vehicle incident). Léa's lesson of the day is prepared for the AFFI.
  const upcoming = t.lessons
    .filter((l) => l.instructor?.id === sophie && isConfirmed(l) && l.start > nowIso && inWeek(l))
    .sort((a, b) => a.start.localeCompare(b.start));
  const readyAt = seedAt(now, 1, 19, 30);
  const prepared: Array<{ objective: string; notes: string }> = [
    {
      objective: "Giratoires à plusieurs voies : choix de la voie et sortie en sécurité",
      notes: "Départ agence par le boulevard Voltaire, giratoire de la Nation (2 voies), retour par l'avenue de la République.",
    },
    {
      objective: "Insertion et sortie sur voie rapide : allure, intervalle et angle mort",
      notes: "Prendre l'A86 depuis la porte de Bagnolet ; prévoir 10 minutes de créneau en fin de séance.",
    },
    {
      objective: "Intersections et priorités à droite en zone 30",
      notes: "Boucle Oberkampf – Saint-Maur – Parmentier. Vigilance : sorties d'école rue Servan.",
    },
    {
      objective: "Créneau et rangement en bataille",
      notes: "Rue de Charonne, puis parking du supermarché pour la bataille (marche arrière lente).",
    },
  ];
  const lea = t.lessons.find((l) => l.id === "s-lea-j0" && l.instructor?.id === sophie && isConfirmed(l));
  if (lea) {
    lea.objective = "Valider C4 en autonomie sur un parcours complet, puis signer l'AFFI";
    state.preparations.set(lea.id, {
      notes: "Parcours type examen : périphérique puis centre-ville. Si C4 validée, signer l'AFFI et proposer le rendez-vous préalable avec Mme Fontaine.",
      readyForTabletAt: readyAt,
      updatedAt: readyAt,
    });
  }
  const others = upcoming.filter((l) => l.id !== lea?.id && l.type !== "examen");
  others.slice(0, prepared.length).forEach((l, i) => {
    l.objective = prepared[i].objective;
    state.preparations.set(l.id, { notes: prepared[i].notes, readyForTabletAt: readyAt, updatedAt: readyAt });
  });
  const cancellable = others
    .slice(prepared.length)
    // Never a lesson of the instructor space's fixtures (12:00 and 13:00, « Je suis prêt(e) »).
    .filter(
      (l) =>
        l.status === "confirme" &&
        l.id.startsWith(`l-${t.slug}-`) &&
        !findUserById(l.studentId) &&
        !l.studentReadyAt &&
        ![12, 13].includes(Math.floor(parisMinutes(l.start) / 60)),
    )
    .at(-1);
  const hasCancelled = t.lessons.some((l) => l.instructor?.id === sophie && l.status === "annule" && inWeek(l));
  if (cancellable && !hasCancelled) {
    const reportedAt = new Date(now.getTime() - 3 * HOUR_MS).toISOString();
    cancellable.status = "annule";
    cancellable.chargedHours = undefined;
    cancellable.noShow = undefined;
    cancellable.cancellation = {
      at: reportedAt,
      by: "ecole",
      late: false,
      field: {
        reason: "incident_vehicule_meteo",
        comment: "Clio au garage (voyant moteur) : séance à replanifier.",
        reportedBy: fullName(instructorOf(t, sophie)),
        reportedAt,
      },
    };
  }
  // The gestion « Annulations terrain » card always has an example: when Sophie's week already had a
  // cancellation (none from a tablet), Karim's next lesson of today or tomorrow is cancelled from his
  // tablet this morning, for a vehicle incident (nothing charged).
  if (!t.lessons.some((l) => l.cancellation?.field) && t.staff.instructors.some((i) => i.id === karim)) {
    const tomorrow = addDays(today, 1);
    const karimLesson = t.lessons
      .filter((l) => l.instructor?.id === karim && l.status === "confirme" && l.start > nowIso && dayKey(l.start) <= tomorrow && !findUserById(l.studentId))
      .sort((a, b) => a.start.localeCompare(b.start))[0];
    if (karimLesson) {
      const reportedAt = new Date(Math.min(parisDateTime(today, 8, 5).getTime(), now.getTime() - 10 * 60_000)).toISOString();
      karimLesson.status = "annule";
      karimLesson.chargedHours = undefined;
      karimLesson.noShow = undefined;
      karimLesson.cancellation = {
        at: reportedAt,
        by: "ecole",
        late: false,
        field: {
          reason: "incident_vehicule_meteo",
          comment: "Peugeot 208 immobilisée (batterie à plat) : leçon à replanifier avec l'élève.",
          reportedBy: fullName(instructorOf(t, karim)),
          reportedAt,
        },
      };
    }
  }

  // Requests to the secretariat: a catch-up slot validated (the lesson is on the planning) and an
  // unavailability waiting; for Karim, a slot refused.
  // A student with hours left (the slot is covered by the balance): Nathan Gauthier, else Adam Lambert.
  const slotStudent = t.students.get(`s-${t.slug}-7`) ?? t.students.get(`s-${t.slug}-1`);
  if (slotStudent) {
    const lesson = seedLesson(t, { studentId: slotStudent.profile.id, instructorId: sophie, type: "conduite", hours: 1 }, [2, 3, 4, 1], now);
    const createdAt = seedAt(now, 2, 17, 45);
    const decidedAt = seedAt(now, 1, 10, 15);
    if (lesson) {
      const record: RequestRecord = {
        id: nextId(t, "demande"),
        kind: "creneau_eleve",
        status: "validee",
        instructorId: sophie,
        studentId: slotStudent.profile.id,
        date: dayKey(lesson.start),
        start: lesson.start,
        end: lesson.end,
        object: `Créneau de rattrapage — ${fullName(slotStudent.profile)}`,
        details: "Créneau libre sur la Clio pour consolider les priorités à droite avant l'examen blanc.",
        secretaryComment: "Validé et ajouté au planning.",
        createdAt,
        decidedAt,
        decidedBy: secretary,
        lessonId: lesson.id,
        leaveId: null,
      };
      state.requests.push(record);
      seedAudit(t, secretary, `Demande de Sophie Laurent : créneau proposé pour ${fullName(slotStudent.profile)} ${requestWhen(record)} — validée, leçon ajoutée au planning`, new Date(decidedAt));
    }
  }
  const friday = addDays(monday, 11);
  state.requests.push({
    id: nextId(t, "demande"),
    kind: "indisponibilite",
    status: "en_attente",
    instructorId: sophie,
    studentId: null,
    date: friday,
    start: parisDateTime(friday, 14).toISOString(),
    end: parisDateTime(friday, 18).toISOString(),
    object: "Indisponibilité personnelle (rendez-vous médical)",
    details: "Blocage de l'après-midi demandé avant l'ouverture des réservations de décembre.",
    secretaryComment: "",
    createdAt: new Date(now.getTime() - 5 * HOUR_MS).toISOString(),
    decidedAt: null,
    decidedBy: null,
    lessonId: null,
    leaveId: null,
  });
  const tom = t.students.get("s-tom");
  if (tom && t.staff.instructors.some((i) => i.id === karim)) {
    const day = addDays(today, weekdayOf(addDays(today, 3)) === 0 ? 4 : 3);
    const record: RequestRecord = {
      id: nextId(t, "demande"),
      kind: "creneau_eleve",
      status: "refusee",
      instructorId: karim,
      studentId: tom.profile.id,
      date: day,
      start: parisDateTime(day, 18).toISOString(),
      end: parisDateTime(day, 19).toISOString(),
      object: `Créneau supplémentaire — ${fullName(tom.profile)}`,
      details: "Avant son examen blanc de la semaine prochaine.",
      secretaryComment: "La Peugeot 208 est en révision ce soir-là : proposez un autre créneau.",
      createdAt: seedAt(now, 1, 9, 5),
      decidedAt: seedAt(now, 0, 9, 40),
      decidedBy: manager,
      lessonId: null,
      leaveId: null,
    };
    state.requests.push(record);
  }

  // Pedagogical records: schemas, observations; one archived mock exam for Léa.
  for (const s of activeStudentsOf(t, sophie, now)) {
    if (s.profile.referentInstructor.id === sophie) seedRecords(t, state, sophie, s, now, true);
  }
  // Jules's « priorités à droite » were rated « À consolider » at his last lesson (his card's alert).
  const jules = t.students.get("u-jules");
  if (jules) {
    const skills = livretRecordOf(t, jules, now).skills;
    if (Object.hasOwn(skills, "c2-priorites")) {
      skills["c2-priorites"] = { ...skills["c2-priorites"], updatedAt: seedAt(now, 3, 18, 5), updatedBy: fullName(instructorOf(t, sophie)) };
    }
  }
  for (const id of ["s-mehdi", "s-tom"]) {
    const s = t.students.get(id);
    if (s && s.profile.referentInstructor.id === karim) seedRecords(t, state, karim, s, now, false);
  }
  const leaStudent = t.students.get("s-lea");
  if (leaStudent) {
    const date = seedAt(now, 10, 10, 50);
    addMockExam(
      t,
      state,
      sophie,
      leaStudent,
      {
        studentId: leaStudent.profile.id,
        lessonId: lessonBefore(t, sophie, leaStudent.profile.id, date)?.id ?? null,
        scores: { vehicule: 3, route: 7.5, partage: 7.5, autonomie: 4.5, courtoisie: 3 },
        eliminatingError: false,
        report:
          "Très bonne maîtrise globale du véhicule et des trajectoires en agglomération. Giratoires à deux voies fluides, distances de sécurité respectées sur voie rapide. Prête pour la fin de formation initiale.",
      },
      "bureau",
      date,
    );
  }
}
