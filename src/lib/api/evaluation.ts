// Starting evaluation API (« évaluation de départ »): the student takes it and reads the locked
// synthesis; the staff (gérant / assistante) reviews, validates and signs it, or resets it.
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
import * as settings from "@/lib/mock/settings";
import * as store from "@/lib/mock/store";
import { can } from "@/lib/permissions";
import { requireStaff, requireStudent } from "@/lib/session";
import { subscriptionBlock } from "./subscription-status";
import type {
  ActionResult,
  EvaluationBilan,
  EvaluationTemplate,
  EvaluationValidation,
  EvaluationValidationInput,
  EvaluationsOverview,
  Permission,
  StaffEvaluation,
  StartingEvaluation,
} from "@/lib/types";

const MUTATION_LATENCY_MS = 250;
const settle = () => new Promise((resolve) => setTimeout(resolve, MUTATION_LATENCY_MS));

type EvaluationPermission = Extract<Permission, "eleves.voir" | "eleves.gerer" | "evaluations.reinitialiser">;

const FORBIDDEN: Record<EvaluationPermission, string> = {
  "eleves.voir": "Vous n'avez pas accès aux dossiers élèves.",
  "eleves.gerer": "Vous n'avez pas le droit de valider une évaluation de départ.",
  "evaluations.reinitialiser": "Seul le gérant peut réinitialiser une évaluation de départ.",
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
 * The signed-in student's evaluation: the questionnaire of their template while "a_realiser"
 * (never the correct answers), then the locked synthesis ("terminee"), then the validated and
 * signed bilan ("validee", with `bilanHref`).
 */
export async function getStartingEvaluation(): Promise<StartingEvaluation> {
  const { userId, now } = await studentContext();
  return evaluation.readStartingEvaluation(userId, now);
}

/**
 * « Terminer mon évaluation »: irreversible, every question must be answered (`answers`: question
 * id → option id). Codes "incomplet" (fieldErrors keyed by question id; `error` names the
 * question numbers), "deja_terminee", and the read-only school codes.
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
 * The signed-in student's printable bilan (/eleve/evaluation/bilan): the frozen result, the
 * school's validation, the student's identity and the school's identity as printed on its
 * documents. Null until the evaluation is "validee".
 */
export async function getStartingEvaluationBilan(): Promise<EvaluationBilan | null> {
  const { userId, tenant, now } = await studentContext();
  const view = evaluation.readStartingEvaluation(userId, now);
  if (view.status !== "validee" || !view.result || !view.validation) return null;
  const profile = store.readProfile(userId, now);
  const identity = settings.readSchoolIdentity(tenant, now);
  return {
    templateLabel: view.templateLabel,
    withAccompaniment: view.withAccompaniment,
    questionCount: view.questionCount,
    result: view.result,
    validation: view.validation,
    student: {
      firstName: profile.firstName,
      lastName: profile.lastName,
      birthDate: profile.birthDate,
      licence: profile.licence,
      office: profile.office,
      enrolledAt: profile.enrolledAt,
    },
    school: {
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
    },
  };
}

// ---------------------------------------------------------------------------
// Staff (gérant / assistante)

/**
 * One student's evaluation for the student file: status, template, rubric grid, answers with the
 * correct ones, cancelled attempts, and what the caller may do (`canValidate`, `canReset`).
 * Null when the student does not exist in this auto-école. Needs "eleves.voir".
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

/** The template library alone (read-only). Needs "eleves.voir". */
export async function getEvaluationTemplates(): Promise<EvaluationTemplate[]> {
  await staffReadContext("eleves.voir");
  return evaluation.readEvaluationTemplates();
}

/**
 * A student's printable bilan, staff side (/gestion/evaluations/<id>/bilan): same content as the
 * student's. Null unless the evaluation is "validee" (or the student does not exist). Needs "eleves.voir".
 */
export async function getStudentEvaluationBilan(studentId: string): Promise<EvaluationBilan | null> {
  const { user, tenant, now } = await staffReadContext("eleves.voir");
  const view = evaluation.readStaffEvaluation(tenant, studentId, user.permissions, now);
  if (!view || view.status !== "validee" || !view.result || !view.validation) return null;
  const file = store.readStudentFile(tenant, studentId, now);
  if (!file) return null;
  const { profile } = file;
  const identity = settings.readSchoolIdentity(tenant, now);
  return {
    templateLabel: view.templateLabel,
    withAccompaniment: view.withAccompaniment,
    questionCount: view.questionCount,
    result: view.result,
    validation: view.validation,
    student: {
      firstName: profile.firstName,
      lastName: profile.lastName,
      birthDate: profile.birthDate,
      licence: profile.licence,
      office: profile.office,
      enrolledAt: profile.enrolledAt,
    },
    school: {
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
    },
  };
}

/**
 * « Valider et signer », signed with the caller's name. Needs "eleves.gerer". Codes "interdit",
 * "introuvable", "etat" (not "terminee"), "invalide" (fieldErrors "practical.habiletes",
 * "practical.emotivite", "finalHours", "comment"), and the read-only school codes.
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
 * « Réinitialiser l'évaluation » with a mandatory reason (5 to 500 characters), logged in the
 * audit journal; the cancelled attempt stays visible to the staff. Needs
 * "evaluations.reinitialiser" (gérant by default). Codes "interdit", "introuvable", "etat"
 * ("a_realiser": nothing to reset), "invalide" (fieldErrors "reason"), and the read-only school codes.
 */
export async function resetStudentEvaluation(studentId: string, reason: string): Promise<ActionResult> {
  const { user, tenant, now } = await staffContext();
  if (!can(user, "evaluations.reinitialiser")) return forbidden("evaluations.reinitialiser");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return evaluation.writeResetEvaluation(tenant, studentId, reason, `${user.firstName} ${user.lastName}`, now);
}
