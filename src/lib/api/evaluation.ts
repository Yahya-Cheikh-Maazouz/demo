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
import * as settings from "@/lib/mock/settings";
import * as store from "@/lib/mock/store";
import { can } from "@/lib/permissions";
import { requireInstructor, requireStaff, requireStudent } from "@/lib/session";
import { subscriptionBlock } from "./subscription-status";
import type {
  ActionResult,
  BillingIssuer,
  EvaluationBilan,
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

/** The school's identity as printed on its documents (header and legal footer of the sheet). */
function schoolIssuer(tenant: string, now: Date): BillingIssuer {
  const identity = settings.readSchoolIdentity(tenant, now);
  return {
    legalName: identity.legalName,
    legalForm: identity.legalForm,
    shareCapital: identity.shareCapital,
    quality: identity.quality,
    registration: identity.registration,
    siret: identity.siret,
    vatNumber: identity.vatNumber,
    approvalNumber: identity.approvalNumber,
    address: { ...identity.address },
    email: identity.email,
    phone: identity.phone,
    logoUrl: identity.logoUrl,
    certifications: identity.certifications.map((c) => ({ ...c })),
    defaultVatRate: identity.defaultVatRate,
    footerText: identity.footerText,
  };
}

/** The printable sheet of an evaluation the student signed; null before ("a_realiser", "terminee"). */
function bilanOf(
  view: Pick<StartingEvaluation, "templateLabel" | "withAccompaniment" | "criteriaCount" | "result" | "studentSignature" | "validation">,
  profile: { firstName: string; lastName: string; birthDate: string; licence: string; office: string; enrolledAt: string },
  school: BillingIssuer,
): EvaluationBilan | null {
  if (!view.result || !view.studentSignature) return null;
  return {
    templateLabel: view.templateLabel,
    withAccompaniment: view.withAccompaniment,
    criteriaCount: view.criteriaCount,
    result: view.result,
    studentSignature: view.studentSignature,
    validation: view.validation,
    student: {
      firstName: profile.firstName,
      lastName: profile.lastName,
      birthDate: profile.birthDate,
      licence: profile.licence,
      office: profile.office,
      enrolledAt: profile.enrolledAt,
    },
    school,
  };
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
  const view = evaluation.readStartingEvaluation(userId, now);
  if (!view.studentSignature) return null;
  return bilanOf(view, store.readProfile(userId, now), schoolIssuer(tenant, now));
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
  return evaluation.readStaffEvaluation(tenant, studentId, user.permissions, now);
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
  const { user, tenant, now } = await staffReadContext("eleves.voir");
  const view = evaluation.readStaffEvaluation(tenant, studentId, user.permissions, now);
  if (!view || !view.studentSignature) return null;
  const file = store.readStudentFile(tenant, studentId, now);
  if (!file) return null;
  return bilanOf(view, file.profile, schoolIssuer(tenant, now));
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
 * « Valider la fiche » after the practical part, signed with the caller's name. Input: the 5
 * practical criteria (whole numbers 0 to 10: experience, habiletes, consignes, perception, emotions;
 * PRACTICAL_CRITERIA in src/lib/pedagogy.ts), the retained hours (propose preconisedHours(total,
 * evaluation.preconisationGearbox)), a comment. Needs "eleves.gerer". Codes "interdit",
 * "introuvable", "etat" (not "signee": not signed by the student yet, or already validated),
 * "invalide" (fieldErrors "practical.<id>", "finalHours", "comment": required when the hours differ
 * from the preconised ones), and the read-only school codes.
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

// ---------------------------------------------------------------------------
// Instructor (PWA moniteur)

/**
 * The starting evaluation of one of the instructor's lessons' student (lesson sheet): status,
 * estimate, the 4 dimensions, the attention points to check during the practical part, the
 * school's validation. Never the balance, the quote nor the answers in detail. `validationForm`
 * (practical rubrics, bounds of the retained hours) only for an instructor the gérant granted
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
 * as validateStudentEvaluation (5 criteria, preconised hours, comment when the hours differ). Needs
 * "eleves.gerer", which the gérant grants per instructor; code "introuvable" when the student is not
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
