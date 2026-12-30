// Instructor API (PWA moniteur). Today it reads the in-memory mock; tomorrow each function becomes
// an HTTP call to the backend with the session cookie. Keep signatures stable.
//
// The signed-in instructor's user id is their Instructor id. Every function reads the session
// (cookies): render callers inside <Suspense>. Mutations check the subscription state (read-only
// or suspended school) and that the lesson or leave belongs to the instructor ("introuvable").
//
// Rights: the whole space needs "planning.voir", which the gérant can close for one person. Reads
// throw without it (pages test can(user, "planning.voir") first and show an access notice);
// mutations answer { ok: false, code: "interdit" }. The pending-request count is 0 without it.
//
// Contract for the backend: a minor's own phone is sent only when the legal guardian allowed
// direct phone contact (consent "contact_telephone"); otherwise `student.phone` is null and
// `student.guardianContact` holds the guardian's name and phone.

import { connection } from "next/server";
import * as instructorOffice from "@/lib/mock/instructor-office";
import * as instructorSpace from "@/lib/mock/instructor-space";
import * as instructorSync from "@/lib/mock/instructor-sync";
import * as lessonFile from "@/lib/mock/lesson-file";
import { readAccess } from "@/lib/mock/lesson-transfer";
import * as parcours from "@/lib/mock/parcours";
import type { LessonReportInput, LessonSheet } from "@/lib/lesson-file";
import type { OpenedAccess } from "@/lib/lesson-transfer";
import * as store from "@/lib/mock/store";
import { dayKey } from "@/lib/format";
import { mondayOf } from "@/lib/paris-time";
import { can } from "@/lib/permissions";
import { requireInstructor } from "@/lib/session";
import type {
  AffiRecord,
  InstructorTraining,
  LessonKindChoice,
  ParcoursLessonKind,
  RdvPrealableRecord,
  ActionResult,
  InstructorDay,
  InstructorHours,
  InstructorLeave,
  InstructorLesson,
  InstructorLessonDetail,
  InstructorWeekDay,
  LeaveInput,
  LeaveResult,
  Livret,
  PersonalCalendarEvent,
  User,
} from "@/lib/types";
import type {
  AssignedStudent,
  AssignedStudentDetail,
  FieldLesson,
  FieldObservation,
  FieldOperation,
  FieldSnapshot,
  FieldSyncClientState,
  FieldSyncResult,
  InstructorBookingInput,
  InstructorOffice,
  InstructorOfficeWeek,
  InstructorSecretariat,
  LessonPreparationDetail,
  LessonPreparationInput,
  MockExam,
  MockExamInput,
  NextLessonSlots,
  ObservationInput,
  OfficeWeekFilter,
  Permission,
  SecretariatRequest,
  SecretariatRequestInput,
  StudentMockExams,
  TabletSyncStatus,
} from "@/lib/types";
import { subscriptionBlock } from "./subscription-status";

const MUTATION_LATENCY_MS = 250;
const settle = () => new Promise((resolve) => setTimeout(resolve, MUTATION_LATENCY_MS));

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
/** How far "Ma journée" can go from today, both ways. */
const DAY_RANGE_DAYS = 366;

/** The instructor's own planning: their day, lessons, requests, leaves and hours. */
export const INSTRUCTOR_PERMISSION = "planning.voir" as const;

const FORBIDDEN = {
  ok: false as const,
  code: "interdit",
  error: "Vous n'avez pas accès à votre planning. Voyez avec l'accueil.",
};

async function context() {
  const user = await requireInstructor();
  // Cookies alone can be resolved during a prerender; connection() makes "now" a request-time value.
  await connection();
  return { user, tenant: user.tenantSlug, instructorId: user.id, now: new Date(), allowed: can(user, INSTRUCTOR_PERMISSION) };
}

/** Reads: the caller checks the right first, this is the API's own check. */
async function readContext() {
  const ctx = await context();
  if (!ctx.allowed) throw new Error(FORBIDDEN.error);
  return ctx;
}

/** Bureau reads and the tablet snapshot: same check, plus the mock's demo lessons (no-op for a real API). */
async function officeReadContext() {
  const ctx = await readContext();
  instructorSpace.ensureInstructorDemoFixtures(ctx.tenant, ctx.instructorId, ctx.now);
  return ctx;
}

/** Mutations: the right, then the subscription state (read-only or suspended school). */
async function writeContext() {
  const ctx = await context();
  const blocked = ctx.allowed ? subscriptionBlock(ctx.tenant, ctx.now) : FORBIDDEN;
  return { ...ctx, blocked };
}

/** The signed-in instructor. */
export async function getInstructorUser(): Promise<User> {
  return (await context()).user;
}

/** Server time as ISO string (never call new Date() in render). */
export async function getNow(): Promise<string> {
  return (await context()).now.toISOString();
}

/** A real calendar day near today, or today. */
function validDay(date: string | null, now: Date): string {
  const today = dayKey(now.toISOString());
  if (!date || !DATE_KEY.test(date)) return today;
  const ms = Date.parse(`${date}T12:00:00Z`);
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== date) return today;
  const distance = Math.abs(ms - Date.parse(`${today}T12:00:00Z`)) / 86_400_000;
  return distance > DAY_RANGE_DAYS ? today : date;
}

/** "Ma journée". `date` ("YYYY-MM-DD", Paris), null or invalid for today. */
export async function getInstructorDay(date: string | null): Promise<InstructorDay> {
  const { tenant, instructorId, now } = await readContext();
  return instructorSpace.readInstructorDay(tenant, instructorId, validDay(date, now), now);
}

/** Calendar period for the signed-in instructor only, including their own unavailable time. */
export async function getInstructorCalendar(fromIso: string, toIso: string): Promise<PersonalCalendarEvent[]> {
  const { tenant, instructorId, now } = await readContext();
  const from = Date.parse(fromIso);
  const to = Date.parse(toIso);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || to - from > 40 * 24 * 60 * 60 * 1000) {
    throw new Error("Période de planning invalide.");
  }
  return instructorSpace.readInstructorCalendar(tenant, instructorId, fromIso, toIso, now);
}

/**
 * Week strip of "Ma journée": the 7 days (Monday to Sunday) of the week of `date` (a valid day,
 * otherwise today's week), with the instructor's lessons not cancelled and their leaves.
 */
export async function getInstructorWeek(date: string | null): Promise<{ today: string; days: InstructorWeekDay[] }> {
  const { tenant, instructorId, now } = await readContext();
  const day = validDay(date, now);
  return { today: dayKey(now.toISOString()), days: store.readInstructorWeek(tenant, instructorId, mondayOf(day), now) };
}

/** One of the instructor's lessons; null when it does not exist or belongs to someone else. */
export async function getInstructorLesson(lessonId: string): Promise<InstructorLessonDetail | null> {
  const { tenant, instructorId, now } = await readContext();
  return instructorSpace.readInstructorLesson(tenant, instructorId, lessonId, now);
}

/** Requests of the students waiting for the instructor, soonest first. */
export async function getInstructorRequests(): Promise<{ now: string; requests: InstructorLesson[] }> {
  const { tenant, instructorId, now } = await readContext();
  return { now: now.toISOString(), requests: instructorSpace.readInstructorRequests(tenant, instructorId, now) };
}

/** For the badge of the "Demandes" tab. */
export async function getPendingRequestsCount(): Promise<number> {
  const { tenant, instructorId, now, allowed } = await context();
  if (!allowed) return 0;
  return instructorSpace.readInstructorRequests(tenant, instructorId, now).length;
}

/** Current and upcoming leaves, the agency's included. */
export async function getInstructorLeaves(): Promise<{ now: string; leaves: InstructorLeave[] }> {
  const { tenant, instructorId, now } = await readContext();
  return { now: now.toISOString(), leaves: instructorSpace.readInstructorLeaves(tenant, instructorId, now) };
}

export async function getInstructorHours(): Promise<InstructorHours> {
  const { tenant, instructorId, now } = await readContext();
  return instructorSpace.readInstructorHours(tenant, instructorId, now);
}

// ---------------------------------------------------------------------------
// Mutations

/** Codes: "introuvable", "deja_traitee", "expiree", "interdit", "lecture_seule", "suspendu". */
export async function reviewRequest(
  lessonId: string,
  decision: "accepte" | "refuse",
): Promise<ActionResult<{ lesson: InstructorLesson }>> {
  const { tenant, instructorId, now, blocked } = await writeContext();
  if (blocked) return blocked;
  await settle();
  return instructorSpace.writeReviewRequest(tenant, instructorId, lessonId, decision, now);
}

/**
 * Émargement: the student's signature (PNG data URL, 200 Ko max) and the lesson becomes "effectue".
 * Codes: "introuvable", "pas_commence", "a_confirmer", "deja_cloturee", "signature_invalide",
 * "signature_trop_lourde", "lecture_seule", "suspendu".
 */
export async function signAndCompleteLesson(
  lessonId: string,
  signatureDataUrl: string,
): Promise<ActionResult<{ lesson: InstructorLesson }>> {
  const { tenant, instructorId, now, blocked } = await writeContext();
  if (blocked) return blocked;
  await settle();
  return instructorSpace.writeSignAndComplete(tenant, instructorId, lessonId, signatureDataUrl, now);
}

/** The lesson took place; the instructor and the student sign its report later, each on their side. Same codes. */
export async function completeMyLesson(lessonId: string): Promise<ActionResult> {
  const { tenant, instructorId, now, blocked } = await writeContext();
  if (blocked) return blocked;
  await settle();
  return instructorSpace.writeLessonDone(tenant, instructorId, lessonId, now);
}

/** The student did not come (charged like a no-show recorded at the agency). Same codes as above. */
export async function markStudentAbsent(lessonId: string): Promise<ActionResult<{ lesson: InstructorLesson }>> {
  const { tenant, instructorId, now, blocked } = await writeContext();
  if (blocked) return blocked;
  await settle();
  return instructorSpace.writeNoShow(tenant, instructorId, lessonId, now);
}

/**
 * C1–C4 in % (whole numbers, 0–100), the levels the screen started from (`baseline`: only the
 * competences changed from it are written) and an optional comment.
 * Codes: "introuvable", "interdit", "invalide", "inchange", "modifie" (changed meanwhile by someone else).
 */
export async function updateLessonLivret(
  lessonId: string,
  input: { progress: number[]; baseline: number[]; note: string | null },
): Promise<ActionResult<{ livret: Livret }>> {
  const { user, tenant, instructorId, now, blocked } = await writeContext();
  if (blocked) return blocked;
  await settle();
  const author = `${user.firstName} ${user.lastName}`;
  return instructorSpace.writeInstructorLivret(tenant, instructorId, author, lessonId, input, now);
}

/** Codes: "invalide" (fieldErrors), "chevauchement", "conflit" (lessons in `conflicts`). */
export async function declareLeave(input: LeaveInput): Promise<LeaveResult> {
  const { tenant, instructorId, now, blocked } = await writeContext();
  if (blocked) return blocked;
  await settle();
  return instructorSpace.writeLeave(tenant, instructorId, input, now);
}

/** Codes: "introuvable", "interdit" (declared by the agency), "commencee". */
export async function deleteLeave(leaveId: string): Promise<ActionResult> {
  const { tenant, instructorId, now, blocked } = await writeContext();
  if (blocked) return blocked;
  await settle();
  return instructorSpace.deleteLeave(tenant, instructorId, leaveId, now);
}

// ---------------------------------------------------------------------------
// AAC / CS track of the lesson's student: AFFI and rendez-vous préalable

/** Null for a B student, or a lesson that is not the instructor's. */
export async function getInstructorTraining(lessonId: string): Promise<InstructorTraining | null> {
  const { tenant, instructorId, now } = await readContext();
  return parcours.readInstructorTraining(tenant, instructorId, lessonId, now);
}

/** « Bilan de fin de formation ». Codes: "introuvable", "profil", "lecon", "autorisation", "deja_validee", "invalide" (fieldErrors avis, comment). */
export async function recordTrainingReview(lessonId: string, input: { favorable: boolean | null; comment: string }): Promise<ActionResult<{ studentName: string }>> {
  const { user, tenant, instructorId, now, blocked } = await writeContext();
  if (blocked) return blocked;
  await settle();
  return parcours.writeTrainingReview(tenant, instructorId, `${user.firstName} ${user.lastName}`, lessonId, input, now);
}

/** The kept attestation of the student of one of the instructor's lessons; `version` null: the current one. */
export async function getLessonAffi(lessonId: string, version: number | null): Promise<parcours.AffiDocument | null> {
  const { tenant, instructorId, now } = await readContext();
  return parcours.readInstructorAffi(tenant, instructorId, lessonId, version, now);
}

/**
 * Signs the AFFI (PNG data URL of the instructor's signature, 200 Ko max): the student's log book
 * opens at once. The prerequisites are checked again here. Codes: "introuvable", "profil", "lecon",
 * "autorisation", "deja_validee", "prerequis", "signature_invalide", "signature_trop_lourde", "interdit",
 * "lecture_seule", "suspendu".
 */
export async function validateAffi(
  lessonId: string,
  signatureDataUrl: string,
): Promise<ActionResult<{ affi: AffiRecord; studentName: string }>> {
  const { user, tenant, instructorId, now, blocked } = await writeContext();
  if (blocked) return blocked;
  await settle();
  return parcours.writeValidateAffi(tenant, instructorId, `${user.firstName} ${user.lastName}`, lessonId, signatureDataUrl, now);
}

/** Codes: "introuvable", "profil", "deja", "affi", "lecon", "duree", "a_venir", "invalide" (fieldErrors accompagnateur). */
export async function recordRdvPrealable(
  lessonId: string,
  accompagnateur: string,
): Promise<ActionResult<{ rdvPrealable: RdvPrealableRecord; studentName: string }>> {
  const { user, tenant, instructorId, now, blocked } = await writeContext();
  if (blocked) return blocked;
  await settle();
  return parcours.writeRecordRdvPrealable(tenant, instructorId, `${user.firstName} ${user.lastName}`, lessonId, accompagnateur, now);
}

/**
 * Nature of a driving lesson of an AAC / CS student in their "Mes parcours" table (leçon avec
 * accompagnateur, rendez-vous pédagogique after the AFFI, or plain lesson). Codes: "introuvable",
 * "profil", "invalide", "lecon", "rdv_prealable", "affi", "interdit", "lecture_seule", "suspendu".
 */
export async function setLessonKind(
  lessonId: string,
  kind: LessonKindChoice,
): Promise<ActionResult<{ kind: ParcoursLessonKind; studentName: string; changed: boolean }>> {
  const { user, tenant, instructorId, now, blocked } = await writeContext();
  if (blocked) return blocked;
  await settle();
  return parcours.writeLessonKind(tenant, instructorId, `${user.firstName} ${user.lastName}`, lessonId, kind, now);
}

// ---------------------------------------------------------------------------
// « Bureau » (PC view of the same account, client feedback of 23 Nov 2026, M2–M8). Same rights as
// the rest of the space ("planning.voir"); student reads and writes only for the instructor's
// ACTIVE students (referent, or a lesson with them from 30 days ago to 30 days ahead): another
// student answers null (reads) or "introuvable" (writes). Never a balance amount.

/** Header of the Bureau: identity, tracks taught, vehicle, tablet sync status, the 4 KPIs and the alerts (M4). */
export async function getInstructorOffice(): Promise<InstructorOffice> {
  const { tenant, instructorId, now } = await officeReadContext();
  return instructorOffice.readInstructorOffice(tenant, instructorId, now);
}

/**
 * « Mon planning & préparation »: Monday to Saturday of the week of `weekStart` (any day of the
 * week, "YYYY-MM-DD"; null or invalid: this week), filtered (« Toutes / À préparer / Clôturées »).
 */
export async function getInstructorOfficeWeek(weekStart: string | null, filter: OfficeWeekFilter = "toutes"): Promise<InstructorOfficeWeek> {
  const { tenant, instructorId, now } = await officeReadContext();
  return instructorOffice.readOfficeWeek(tenant, instructorId, weekStart, filter, now);
}

/** Side panel of a lesson (student, REMC, last schema, preparation); null when it is not the instructor's. */
export async function getLessonPreparation(lessonId: string): Promise<LessonPreparationDetail | null> {
  const { tenant, instructorId, now } = await officeReadContext();
  return instructorOffice.readLessonPreparation(tenant, instructorId, lessonId, now);
}

/**
 * « Enregistrer » / « Enregistrer et envoyer vers ma tablette » (`sendToTablet`): the session goal
 * (≤ 300 characters; it is also the student's consigne) and the private notes (≤ 2 000). Codes
 * "introuvable", "cloturee", "invalide" (fieldErrors objective, notes), "interdit", "lecture_seule",
 * "suspendu".
 */
export async function saveLessonPreparation(
  lessonId: string,
  input: LessonPreparationInput,
): Promise<ActionResult<{ preparation: LessonPreparationDetail }>> {
  const { tenant, instructorId, now, blocked } = await writeContext();
  if (blocked) return blocked;
  await settle();
  return instructorOffice.writeLessonPreparation(tenant, instructorId, lessonId, input, now);
}

/** « Mes élèves affectés »: the active students, filtered by `query` (name or filière, accents ignored). */
export async function getAssignedStudents(query = ""): Promise<{ now: string; students: AssignedStudent[] }> {
  const { tenant, instructorId, now } = await officeReadContext();
  return { now: now.toISOString(), students: instructorOffice.readAssignedStudents(tenant, instructorId, query, now) };
}

/** One active student: REMC grid, schemas, observations, mock exams, alerts; null otherwise. */
export async function getAssignedStudent(studentId: string): Promise<AssignedStudentDetail | null> {
  const { tenant, instructorId, now } = await officeReadContext();
  return instructorOffice.readAssignedStudent(tenant, instructorId, studentId, now);
}

/**
 * An observation written from the Bureau (source "bureau"; the tablet uses OBSERVATION_SAVE).
 * Codes "introuvable", "invalide" (fieldErrors lessonId, tags, text), "interdit", "lecture_seule", "suspendu".
 */
export async function saveOfficeObservation(input: ObservationInput): Promise<ActionResult<{ observation: FieldObservation }>> {
  const { tenant, instructorId, now, blocked } = await writeContext();
  if (blocked) return blocked;
  await settle();
  return instructorOffice.writeOfficeObservation(tenant, instructorId, input, now);
}

/** « Examens blancs archivés » of an active student (newest first); null otherwise. */
export async function getStudentMockExams(studentId: string): Promise<StudentMockExams | null> {
  const { tenant, instructorId, now } = await officeReadContext();
  return instructorOffice.readStudentMockExams(tenant, instructorId, studentId, now);
}

/**
 * « Publier le bilan d'examen blanc dans le dossier élève » (source "bureau"): 5 scores (half
 * points, MOCK_EXAM_GRID), the eliminating error, the report (visible in the student space).
 * Codes "introuvable", "invalide" (fieldErrors "scores.<id>", eliminatingError, report, lessonId),
 * "interdit", "lecture_seule", "suspendu".
 */
export async function publishMockExam(input: MockExamInput): Promise<ActionResult<{ mockExam: MockExam }>> {
  const { tenant, instructorId, now, blocked } = await writeContext();
  if (blocked) return blocked;
  await settle();
  return instructorOffice.writeOfficeMockExam(tenant, instructorId, input, now);
}

/** Corrects one of the instructor's own mock exams. Codes: those of publishMockExam. */
export async function correctMockExam(examId: string, input: MockExamInput): Promise<ActionResult<{ mockExam: MockExam }>> {
  const { tenant, instructorId, now, blocked } = await writeContext();
  if (blocked) return blocked;
  await settle();
  return instructorOffice.writeCorrectMockExam(tenant, instructorId, examId, input, now);
}

/** « Disponibilités & secrétariat »: my requests (pending first) and the students the form may propose a slot for. */
export async function getInstructorSecretariat(): Promise<InstructorSecretariat> {
  const { tenant, instructorId, now } = await officeReadContext();
  return instructorOffice.readInstructorSecretariat(tenant, instructorId, now);
}

/**
 * « Envoyer au secrétariat »: a slot proposed for an active student (1 to 3 h, not on Sunday) or an
 * unavailability; the secretariat validates (lesson or leave created) or refuses it. Codes
 * "invalide" (fieldErrors kind, studentId, date, startTime, endTime, object, details), "doublon",
 * "chevauchement", "interdit", "lecture_seule", "suspendu".
 */
export async function sendSecretariatRequest(input: SecretariatRequestInput): Promise<ActionResult<{ request: SecretariatRequest }>> {
  const { tenant, instructorId, now, blocked } = await writeContext();
  if (blocked) return blocked;
  await settle();
  return instructorOffice.writeSecretariatRequest(tenant, instructorId, input, now);
}

// ---------------------------------------------------------------------------
// « Terrain » (tablet, offline-first, M10–M12). The tablet keeps the snapshot and its queue in
// IndexedDB; every action becomes a FieldOperation replayed through syncInstructorOperations (one
// path, online or not). Contract for the backend: idempotence by operationId per school, per-op
// results, conflicts recorded for the back-office instead of overwriting (see instructor-sync.ts).

/**
 * « Synchronisation matinale »: the instructor's lessons from J-1 to J+7 with what the lesson sheet
 * needs of their students, a version stamp and `now`. The read counts as the tablet's sync (time
 * and reported queue shown in the Bureau's header).
 */
export async function getInstructorSnapshot(client: FieldSyncClientState = {}): Promise<FieldSnapshot> {
  const { tenant, instructorId, now } = await officeReadContext();
  return instructorSync.readFieldSnapshot(tenant, instructorId, now, { record: true, client });
}

/**
 * Replays a batch of the tablet's queue (at most 100 operations, in order). Each result: "applied",
 * "duplicate" (operationId already processed: the first answer), "conflict" (CONFLICT_REVIEW or
 * SCHEDULE_UPDATED_BY_OFFICE, with `conflictId`) or "rejected"; plus the consolidated lessons and
 * students the batch touched, the window's version and the sync status. `client.pendingCount`: what
 * stays queued after this batch. Codes of the whole batch: "invalide", "trop_volumineux",
 * "interdit", "lecture_seule", "suspendu" (nothing applied: keep the queue).
 */
export async function syncInstructorOperations(
  operations: FieldOperation[],
  client: FieldSyncClientState = {},
): Promise<ActionResult<FieldSyncResult>> {
  const { user, tenant, instructorId, now, blocked } = await writeContext();
  if (blocked) return blocked;
  await settle();
  // EVALUATION_PRACTICAL_VALIDATE needs "eleves.gerer" (granted per instructor by the gérant).
  const permissions: Permission[] = can(user, "eleves.gerer") ? ["eleves.gerer"] : [];
  return instructorSync.writeFieldOperations(tenant, instructorId, operations, client, now, permissions);
}

/** What the server knows of the instructor's tablet (last sync, reported queue, open conflicts). */
export async function getTabletSyncStatus(): Promise<TabletSyncStatus> {
  const { tenant, instructorId, now } = await readContext();
  return instructorOffice.syncStatusOf(instructorOffice.officeContext(tenant, now).state, instructorId);
}

/**
 * « Planifier la prochaine leçon » / « + RDV » (online only): the instructor's free slots for one of
 * their active students, today and the next 14 days (staff slot finder's rules). `durationHours`:
 * 1, 1.5 or 2 (else 1). Null when not an active student.
 */
export async function getNextLessonSlots(studentId: string, durationHours = 1): Promise<NextLessonSlots | null> {
  const { tenant, instructorId, now } = await readContext();
  return instructorSync.readNextLessonSlots(tenant, instructorId, studentId, durationHours, now);
}

/**
 * Books a driving lesson with the instructor for an active student (one tap on a slot). Confirmed,
 * or waiting for a payment (red light). `meetingPoint` (« Lieu de rendez-vous », optional, 120
 * characters): the usual one when empty. Codes "introuvable", "invalide" (fieldErrors start,
 * durationHours, meetingPoint), "ferme", "conflit" (one reason per line), "date_passee", "interdit",
 * "lecture_seule", "suspendu".
 */
export async function bookLessonForStudent(
  input: InstructorBookingInput,
): Promise<ActionResult<{ lesson: FieldLesson; pendingPayment: boolean }>> {
  const { tenant, instructorId, now, blocked } = await writeContext();
  if (blocked) return blocked;
  await settle();
  return instructorSync.writeInstructorBooking(tenant, instructorId, input, now);
}

// ---------------------------------------------------------------------------
// Lesson reports to write and sign (the tablet signs both at once; this is the office's way)

/** The instructor's done lessons that still miss their signature, latest first. */
export async function getReportsToSign(): Promise<LessonSheet[]> {
  const { tenant, instructorId, now } = await officeReadContext();
  return lessonFile.readInstructorReports(tenant, instructorId, now);
}

/** Personal link of a replacement: refused, expired or withdrawn, it gives no lesson. */
export async function openTransferAccess(token: string): Promise<{ access: OpenedAccess; toSign: LessonSheet[]; published: string[] }> {
  const { tenant, instructorId, now } = await officeReadContext();
  const access = readAccess(tenant, token, "moniteur", instructorId, now);
  const ids = access.state === "valide" ? access.lessons.map((l) => l.id) : [];
  return {
    access,
    toSign: ids.length ? lessonFile.readInstructorReports(tenant, instructorId, now).filter((s) => ids.includes(s.id)) : [],
    published: lessonFile.publishedAmong(tenant, ids, now),
  };
}

export async function saveMyLessonReport(lessonId: string, input: LessonReportInput): Promise<ActionResult> {
  const { user, tenant, instructorId, now, blocked } = await writeContext();
  if (blocked) return blocked;
  await settle();
  return lessonFile.writeLessonReport(tenant, lessonId, input, { name: store.fullName(user), instructorId }, now);
}

/** Codes: "introuvable", "non_effectuee", "bilan_vide", "deja_signe", "invalide" (signature). */
export async function signMyLessonReport(lessonId: string, drawing: unknown): Promise<ActionResult<{ published: boolean }>> {
  const { user, tenant, instructorId, now, blocked } = await writeContext();
  if (blocked) return blocked;
  await settle();
  return lessonFile.writeSignLesson(tenant, lessonId, { role: "instructor", id: instructorId, name: store.fullName(user) }, drawing, now);
}
