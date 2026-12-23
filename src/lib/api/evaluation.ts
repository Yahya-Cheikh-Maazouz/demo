// Starting evaluation API (« évaluation de départ », v3 of 22 Nov 2026): the student takes it,
// reads the locked result and signs the sheet (contract unlocked); the staff (gérant / assistante)
// validates it after the practical part, prepares the quote from it, or resets it; the instructor
// reads it on the lesson sheet (PWA moniteur), and validates it there when the gérant granted
// them "eleves.gerer".
// Today it reads the in-memory mock; tomorrow each function becomes an HTTP call to the backend
// with the session cookie. Keep signatures stable.
//
// Every function reads the session (cookies), so callers are dynamic: render them inside
// <Suspense>. Mutations are meant to be called from Server Actions. Like gestion.ts, staff reads
// throw on a missing permission (pages check it first and show an "accès refusé" state) and staff
// mutations return { ok: false, code: "interdit" }.

import { redirect } from "next/navigation";
import { connection } from "next/server";
import * as evaluation from "@/lib/mock/evaluation";
import * as instructorOffice from "@/lib/mock/instructor-office";
import * as store from "@/lib/mock/store";
import { can } from "@/lib/permissions";
import { withoutHealth } from "@/lib/school-grid";
import { requireInstructor, requireStaff, requireStudent } from "@/lib/session";
import { subscriptionBlock } from "./subscription-status";
import type {
  ActionResult,
  EvaluationBilan,
  EvaluationDraft,
  EvaluationQuoteSuggestion,
  EvaluationSignatureInput,
  EvaluationValidation,
  EvaluationValidationInput,
  EvaluationsOverview,
  InstructorEvaluation,
  Permission,
  StaffEvaluation,
  StartingEvaluation,
} from "@/lib/types";

const MUTATION_LATENCY_MS = 250;
const settle = () => new Promise((resolve) => setTimeout(resolve, MUTATION_LATENCY_MS));

type EvaluationPermission = Extract<Permission, "eleves.voir" | "eleves.gerer" | "evaluations.reinitialiser" | "administratif.gerer">;

const FORBIDDEN: Record<EvaluationPermission, string> = {
  "eleves.voir": "Vous n'avez pas accès aux dossiers élèves.",
  "eleves.gerer": "Vous n'avez pas le droit de valider une évaluation de départ.",
  "evaluations.reinitialiser": "Seul le gérant peut réinitialiser une évaluation de départ.",
  "administratif.gerer": "Vous n'avez pas accès aux devis et factures.",
};

function forbidden(permission: EvaluationPermission): { ok: false; code: string; error: string } {
  return { ok: false, code: "interdit", error: FORBIDDEN[permission] };
}

async function studentContext() {
  const user = await requireStudent();
  // Cookies alone can be resolved during a prerender; connection() makes "now" a request-time value.
  await connection();
  return { userId: user.id, tenant: user.tenantSlug, now: new Date() };
}

async function staffContext() {
  const user = await requireStaff();
  await connection();
  return { user, tenant: user.tenantSlug, now: new Date() };
}

async function staffReadContext(permission: EvaluationPermission) {
  const ctx = await staffContext();
  // Suspended school: only the gérant still signs in, and only to settle the subscription.
  if (store.readSubscriptionStatus(ctx.tenant, ctx.now) === "suspendu") redirect("/gestion/abonnement");
  if (!can(ctx.user, permission)) throw new Error(FORBIDDEN[permission]);
  return ctx;
}

// ---------------------------------------------------------------------------
// Student space

/**
 * The signed-in student's evaluation: the questionnaire (4 steps of 7 criteria, plus
 * « Accompagnement » for AAC / CS) while "a_realiser", then the locked result ("terminee": the
 * sheet to sign), then the signed sheet ("signee": contract unlocked, `sheetHref`), then the
 * school's validation ("validee").
 */
export async function getStartingEvaluation(): Promise<StartingEvaluation> {
  const { userId, now } = await studentContext();
  return evaluation.readStartingEvaluation(userId, now);
}

/**
 * The answers given so far, saved as the student goes and returned as `draft` on any device. Codes
 * "deja_terminee" (submitted meanwhile) and the read-only school codes.
 */
export async function saveStartingEvaluationDraft(draft: EvaluationDraft): Promise<ActionResult> {
  const { userId, tenant, now } = await studentContext();
  return subscriptionBlock(tenant, now) ?? evaluation.writeEvaluationDraft(userId, draft, now);
}

/**
 * « Calculer mon estimation »: irreversible, every criterion must be answered (`answers`:
 * criterion id → level id "pas_encore" | "avec_aide" | "assez_bien" | "autonomie"). Codes
 * "incomplet" (fieldErrors keyed by the missing criterion ids; `error`: « Répondez encore à 2
 * questions (questions 15 et 19). »), "deja_terminee", and the read-only school codes.
 */
export async function submitStartingEvaluation(
  answers: Record<string, string>,
): Promise<ActionResult<{ evaluation: StartingEvaluation }>> {
  const { userId, tenant, now } = await studentContext();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return evaluation.writeSubmitEvaluation(userId, answers, now);
}

/**
 * « Signer et valider » the sheet: the typed full name (the student's first and last name; case,
 * accents and extra spaces ignored) and the acknowledgement. Timestamped; the contract is then
 * unlocked. Codes "etat" (not submitted yet), "deja_signee", "invalide" (fieldErrors "fullName",
 * "acknowledged"), and the read-only school codes.
 */
export async function signStartingEvaluation(
  input: EvaluationSignatureInput,
): Promise<ActionResult<{ evaluation: StartingEvaluation }>> {
  const { userId, tenant, now } = await studentContext();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return evaluation.writeSignEvaluation(userId, input, now);
}

/**
 * The signed-in student's printable sheet (/eleve/evaluation/bilan, « Générer la fiche PDF »):
 * the frozen result, the student's signature, the school's validation (null while pending), the
 * student's identity and the school's identity as printed on its documents. Null until the
 * student signed ("signee" or "validee").
 */
export async function getStartingEvaluationBilan(): Promise<EvaluationBilan | null> {
  const { userId, tenant, now } = await studentContext();
  return evaluation.readEvaluationBilan(tenant, store.readProfile(userId, now).id, now);
}

/**
 * The student opened their sheet ("vue") or asked for its PDF ("telechargee"), shown to the staff
 * as « Consultée le … » / « Téléchargée le … » (first time only). Nothing before the signature.
 */
export async function recordStartingEvaluationSheetEvent(event: "vue" | "telechargee"): Promise<void> {
  const { userId, now } = await studentContext();
  evaluation.writeEvaluationSheetEvent(userId, event, now);
}

// ---------------------------------------------------------------------------
// Staff (gérant / assistante)

/**
 * One student's evaluation for the student file: status, template, result, answers per criterion,
 * signatures, cancelled attempts, the student's quote (with "administratif.gerer") and what the
 * caller may do (`canValidate`, `canReset`, `canPrepareQuote`). Null when the student does not
 * exist in this auto-école. Needs "eleves.voir".
 */
export async function getStudentEvaluation(studentId: string): Promise<StaffEvaluation | null> {
  const { user, tenant, now } = await staffReadContext("eleves.voir");
  const view = evaluation.readStaffEvaluation(tenant, studentId, user.permissions, now);
  // Health data of the locked grid: the gérant only (the evaluator had them while filling it in).
  if (view && user.role !== "gerant") {
    for (const locked of [view.validation, view.lockedGrid]) if (locked) locked.grid = withoutHealth(locked.grid);
  }
  return view;
}

/** /gestion/evaluations: every active student's evaluation (to validate first) and the template library. Needs "eleves.voir". */
export async function getEvaluationsOverview(): Promise<EvaluationsOverview> {
  const { tenant, now } = await staffReadContext("eleves.voir");
  return evaluation.readEvaluationsOverview(tenant, now);
}

/**
 * A student's printable sheet, staff side (/gestion/evaluations/<id>/bilan): same content as the
 * student's. Null until the student signed (or when the student does not exist). Needs "eleves.voir".
 */
export async function getStudentEvaluationBilan(studentId: string): Promise<EvaluationBilan | null> {
  const { tenant, now } = await staffReadContext("eleves.voir");
  return evaluation.readEvaluationBilan(tenant, studentId, now, true);
}

/**
 * « Préparer le devis »: the catalogue formula to preselect in the quote form for this student
 * (licence + gearbox + hours of the package, or of the hours retained at validation; else the
 * closest one, `exact: false`). The gérant may pick another one. Null until the student signed
 * the sheet, or when the catalogue has no formula with driving lessons. Needs "administratif.gerer".
 */
export async function getEvaluationQuoteSuggestion(studentId: string): Promise<EvaluationQuoteSuggestion | null> {
  const { tenant, now } = await staffReadContext("administratif.gerer");
  return evaluation.readEvaluationQuoteSuggestion(tenant, studentId, now);
}

/**
 * « Brouillon enregistré »: the school's grid as typed so far, kept on the student's evaluation
 * until « Valider et verrouiller » (it may be started before the student signs). Needs
 * "eleves.gerer". Codes "interdit", "introuvable", "etat" (locked), and the read-only school codes.
 */
export async function saveStudentEvaluationGridDraft(studentId: string, input: unknown): Promise<ActionResult> {
  const { user, tenant, now } = await staffContext();
  if (!can(user, "eleves.gerer")) return forbidden("eleves.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  return evaluation.writeGridDraft(tenant, studentId, input, now);
}

/** « Effacer le brouillon ». Needs "eleves.gerer". Codes "interdit", "introuvable", "etat" (no draft), and the read-only school codes. */
export async function eraseStudentEvaluationGridDraft(studentId: string): Promise<ActionResult> {
  const { user, tenant, now } = await staffContext();
  if (!can(user, "eleves.gerer")) return forbidden("eleves.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return evaluation.writeEraseGridDraft(tenant, studentId, now);
}

/**
 * « Valider et verrouiller » the school's grid (8 domains, src/lib/school-grid.ts), signed with the
 * caller's name; before the student's signature, the locked grid waits for it. Needs "eleves.gerer".
 * Codes "interdit", "introuvable", "etat" (already locked), "invalide" (fieldErrors keyed as checkGrid:
 * "general.phone", "scores.<item>", "qcm.q4", "decision.hours"…), and the read-only school codes.
 */
export async function validateStudentEvaluation(
  studentId: string,
  input: EvaluationValidationInput,
): Promise<ActionResult<{ validation: EvaluationValidation }>> {
  const { user, tenant, now } = await staffContext();
  if (!can(user, "eleves.gerer")) return forbidden("eleves.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return evaluation.writeValidateEvaluation(tenant, studentId, input, `${user.firstName} ${user.lastName}`, now);
}

/**
 * « Réinitialiser l'évaluation » (from "terminee", "signee" or "validee") with a mandatory reason
 * (5 to 500 characters), logged in the audit journal; the cancelled attempt stays visible to the
 * staff. Needs "evaluations.reinitialiser" (gérant by default). Codes "interdit", "introuvable",
 * "etat" ("a_realiser": nothing to reset), "invalide" (fieldErrors "reason"), and the read-only
 * school codes.
 */
export async function resetStudentEvaluation(studentId: string, reason: string): Promise<ActionResult> {
  const { user, tenant, now } = await staffContext();
  if (!can(user, "evaluations.reinitialiser")) return forbidden("evaluations.reinitialiser");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return evaluation.writeResetEvaluation(tenant, studentId, reason, `${user.firstName} ${user.lastName}`, now);
}

const CANNOT_SEND = { ok: false as const, code: "interdit", error: "Vous n'avez pas le droit d'envoyer une évaluation de départ." };

/**
 * « Envoyer le questionnaire » / « Relancer » while "a_realiser": a message in the student's
 * mailbox, never a second attempt. Needs "eleves.gerer". Codes "interdit", "introuvable", "etat"
 * (already taken), and the read-only school codes.
 */
export async function inviteStudentEvaluation(studentId: string): Promise<ActionResult<{ reminded: boolean }>> {
  const { user, tenant, now } = await staffContext();
  if (!can(user, "eleves.gerer")) return CANNOT_SEND;
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return evaluation.writeInviteEvaluation(tenant, studentId, `${user.firstName} ${user.lastName}`, now);
}

/**
 * « Envoyer à l'élève » / « Renvoyer à l'élève » once "validee": the sheet, already in the
 * student's « Mes documents », announced by a message. Needs "eleves.gerer". Codes "interdit",
 * "introuvable", "etat" (not validated), and the read-only school codes.
 */
export async function sendStudentEvaluationSheet(studentId: string): Promise<ActionResult<{ resent: boolean }>> {
  const { user, tenant, now } = await staffContext();
  if (!can(user, "eleves.gerer")) return CANNOT_SEND;
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return evaluation.writeSendEvaluationSheet(tenant, studentId, `${user.firstName} ${user.lastName}`, now);
}

// ---------------------------------------------------------------------------
// Instructor (PWA moniteur)

/**
 * The starting evaluation of one of the instructor's lessons' student (lesson sheet): status,
 * estimate, the 4 dimensions, the attention points to check during the practical part, the
 * school's validation. Never the balance, the quote nor the answers in detail. `validationForm`
 * (the school's grid to fill in) only for an instructor the gérant granted
 * "eleves.gerer", once the student signed. Null when the lesson is not the instructor's. Needs
 * "planning.voir" (the instructor's space), like every read of the lesson sheet.
 */
export async function getInstructorEvaluation(lessonId: string): Promise<InstructorEvaluation | null> {
  const user = await requireInstructor();
  await connection();
  if (!can(user, "planning.voir")) throw new Error("Vous n'avez pas accès à votre planning. Voyez avec l'accueil.");
  return evaluation.readInstructorEvaluation(user.tenantSlug, user.id, lessonId, user.permissions, new Date());
}

/**
 * « Valider après le bilan pratique » from the lesson sheet (the instructor did the practical
 * part in the car), signed with the instructor's name: same rules and codes as
 * validateStudentEvaluation. Needs "eleves.gerer", which the gérant grants per instructor; code
 * "introuvable" when the lesson is not the instructor's.
 */
export async function validateLessonStudentEvaluation(
  lessonId: string,
  input: EvaluationValidationInput,
): Promise<ActionResult<{ validation: EvaluationValidation }>> {
  const user = await requireInstructor();
  await connection();
  const now = new Date();
  // The whole instructor space needs "planning.voir" (closed by the gérant: nothing here either).
  if (!can(user, "planning.voir")) return { ok: false, code: "interdit", error: "Vous n'avez pas accès à votre planning. Voyez avec l'accueil." };
  if (!can(user, "eleves.gerer")) return forbidden("eleves.gerer");
  const blocked = subscriptionBlock(user.tenantSlug, now);
  if (blocked) return blocked;
  const studentId = evaluation.readInstructorLessonStudentId(user.tenantSlug, user.id, lessonId, now);
  if (!studentId) return { ok: false, code: "introuvable", error: "Cette leçon n'est pas dans votre planning." };
  await settle();
  return evaluation.writeValidateEvaluation(user.tenantSlug, studentId, input, `${user.firstName} ${user.lastName}`, now);
}

/**
 * The starting evaluation of one of the instructor's ACTIVE students, from the Bureau (« Mes
 * élèves »): same view as getInstructorEvaluation. Null when the student is not one of the
 * instructor's active students. Needs "planning.voir".
 */
export async function getInstructorStudentEvaluation(studentId: string): Promise<InstructorEvaluation | null> {
  const user = await requireInstructor();
  await connection();
  if (!can(user, "planning.voir")) throw new Error("Vous n'avez pas accès à votre planning. Voyez avec l'accueil.");
  const now = new Date();
  const { t } = instructorOffice.officeContext(user.tenantSlug, now);
  if (!instructorOffice.activeStudentOf(t, user.id, studentId, now)) return null;
  return evaluation.readInstructorStudentEvaluation(user.tenantSlug, studentId, user.permissions, now);
}

/**
 * « Valider et fixer N h au dossier » from the Bureau for an active student: same rules and codes
 * as validateStudentEvaluation. Needs "eleves.gerer", which the gérant grants per instructor; code "introuvable" when the student is not
 * one of the instructor's active students.
 */
export async function validateAssignedStudentEvaluation(
  studentId: string,
  input: EvaluationValidationInput,
): Promise<ActionResult<{ validation: EvaluationValidation }>> {
  const user = await requireInstructor();
  await connection();
  const now = new Date();
  // The whole instructor space needs "planning.voir" (closed by the gérant: nothing here either).
  if (!can(user, "planning.voir")) return { ok: false, code: "interdit", error: "Vous n'avez pas accès à votre planning. Voyez avec l'accueil." };
  if (!can(user, "eleves.gerer")) return forbidden("eleves.gerer");
  const blocked = subscriptionBlock(user.tenantSlug, now);
  if (blocked) return blocked;
  const { t } = instructorOffice.officeContext(user.tenantSlug, now);
  if (!instructorOffice.activeStudentOf(t, user.id, studentId, now)) {
    return { ok: false, code: "introuvable", error: "Cet élève ne fait pas partie de vos élèves actifs." };
  }
  await settle();
  return evaluation.writeValidateEvaluation(user.tenantSlug, studentId, input, `${user.firstName} ${user.lastName}`, now);
}
