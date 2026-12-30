import * as lessonReplacement from "@/lib/mock/lesson-replacement";
// Staff API (gérant / assistante). Today it reads the in-memory mock; tomorrow each function
// becomes an HTTP call to the backend with the session cookie. Keep signatures stable.
//
// Every function checks the caller's permission, like the real API will: hiding a button in the
// UI is never enough. Reads throw on a missing permission (pages check it first and show an
// "accès refusé" state); mutations return { ok: false, code: "interdit" }.
// All functions read the session (cookies): render their callers inside <Suspense>.

import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import * as administratif from "@/lib/mock/administratif";
import * as codeSessions from "@/lib/mock/code-sessions";
import * as imports from "@/lib/mock/imports";
import * as instructorOffice from "@/lib/mock/instructor-office";
import * as instructorSync from "@/lib/mock/instructor-sync";
import * as parcours from "@/lib/mock/parcours";
import * as parentSpace from "@/lib/mock/parent-space";
import * as planningBoard from "@/lib/mock/planning-board";
import * as planningStaff from "@/lib/mock/planning-staff";
import * as platform from "@/lib/mock/platform";
import * as settings from "@/lib/mock/settings";
import * as store from "@/lib/mock/store";
import { studentCalendarEvents } from "@/lib/mock/student-calendar";
import * as studentSpace from "@/lib/mock/student-space";
import { readStudentDirectory, readStudentDue } from "@/lib/mock/student-directory";
import * as dossier from "@/lib/mock/student-dossier";
import * as studentsAdmin from "@/lib/mock/students-admin";
import * as unavailability from "@/lib/mock/unavailability";
import { can } from "@/lib/permissions";
import { requireGestionUser, requireStaff } from "@/lib/session";
import { subscriptionBlock } from "./subscription-status";
import type {
  FieldCancellationNotice, FreeSlotQuery, FreeSlotResult,
  QuoteDraft,
  QuoteSignerRole,
} from "@/lib/types";
import type {
  ImpactedLesson,
  LessonDraft,
  LessonDraftCheck,
  LessonIcsFile,
  LessonSmsReminder,
  MeetingPlace,
  MeetingPlaceInput,
  PlanningPlace,
  PlanningResult,
  PlanningRoleMatrix,
  PlanningRoleMatrixInput,
  PlanningStudent,
  SavedLessons,
  StaffCancelReason,
  UnavailabilityPreview,
  UnavailabilityRule,
  UnavailabilityRuleInput,
} from "@/lib/types";
import type {
  SecretariatDecisionInput,
  SecretariatDecisionResult,
  SecretariatRequest,
  SecretariatRequestKind,
  StaffFieldRecord,
  SyncConflict,
  SyncConflictDecision,
} from "@/lib/types";
import type {
  CodeSessionAttendance,
  CodeSessionInput,
  CodeSessionsAdmin,
  LateCancellationReview,
  NoShowNotice,
  StaffCodeSession,
  StudentTheoryHistory,
} from "@/lib/types";
import type {
  BillingDocument,
  BillingDocumentInput,
  DepositOffer,
  BillingFormOptions,
  BillingList,
  BillingListQuery,
  CatalogueFormula,
  CatalogueFormulaInput,
  ContractDefaults,
  ContractDefaultsInput,
  SchoolCertification,
  SchoolCompliance,
  SchoolComplianceInput,
  SchoolIdentity,
  SchoolIdentityInput,
} from "@/lib/types";
import type {
  AccompagnateurInput,
  TrainingInput,
  TrainingStepId,
  TrainingTrack,
  ActionResult,
  AuditEntry,
  CashEntry,
  CashMethod,
  GuardianDecisions,
  HourPack,
  HourPackInput,
  ImportField,
  ImportFieldSpec,
  ImportMapping,
  ImportRow,
  ImportSession,
  Lesson,
  Message,
  NewStudentInput,
  PackageOffer,
  PackageOfferInput,
  Permission,
  Planning,
  PersonalCalendarEvent,
  PricingSettings,
  Quota,
  SchoolRules,
  SchoolRulesInput,
  StudentBookingControl,
  StudentFile,
  StudentFormOptions,
  StudentInput,
  StudentProfile,
  StudentRow,
  Subscription,
  SubscriptionOverview,
  SubscriptionStatus,
  TeamMember,
  TeamMemberInput,
  User,
  Vehicle,
} from "@/lib/types";

export type { LessonInput } from "@/lib/mock/store";
export type { BillingOperation } from "@/lib/mock/administratif";

const MUTATION_LATENCY_MS = 250;
const settle = () => new Promise((resolve) => setTimeout(resolve, MUTATION_LATENCY_MS));

const FORBIDDEN: Record<Permission, string> = {
  "planning.voir": "Vous n'avez pas accès au planning.",
  "planning.gerer": "Vous n'avez pas le droit de créer un rendez-vous.",
  "planning.modifier": "Vous n'avez pas le droit de modifier, déplacer ou replanifier un rendez-vous.",
  "planning.annuler": "Vous n'avez pas le droit d'annuler une séance.",
  "planning.supprimer": "Vous n'avez pas le droit de supprimer une séance.",
  "planning.presence": "Vous n'avez pas le droit de déclarer une séance effectuée ou une absence.",
  "planning.indisponibilites": "Vous n'avez pas le droit de gérer les indisponibilités.",
  "planning.exception": "Vous n'avez pas le droit d'autoriser une exception financière.",
  "planning.rdvpermis": "Vous n'avez pas accès aux fonctions RdvPermis.",
  "planning.exporter": "Vous n'avez pas le droit d'exporter un rendez-vous ni de préparer un rappel SMS.",
  "planning.forcer": "Seul le gérant peut forcer un RDV en conflit.",
  "eleves.voir": "Vous n'avez pas accès aux dossiers élèves.",
  "eleves.gerer": "Vous n'avez pas le droit de modifier les dossiers élèves.",
  "documents.valider": "Vous n'avez pas le droit de valider les documents.",
  "caisse.encaisser": "Vous n'avez pas le droit d'encaisser.",
  "caisse.valider": "Seul le gérant peut valider cet encaissement.",
  "finances.voir": "Vous n'avez pas accès aux chiffres.",
  "impayes.voir": "Vous n'avez pas accès aux impayés.",
  "comptabilite.voir": "Vous n'avez pas accès à l'espace Comptable.",
  "comptabilite.exporter": "L'export comptable n'est pas autorisé pour votre compte.",
  "tarifs.gerer": "Vous n'avez pas le droit de modifier les tarifs.",
  "regles.gerer": "Vous n'avez pas le droit de modifier les règles de l'auto-école.",
  "equipe.gerer": "Vous n'avez pas le droit de gérer l'équipe.",
  "abonnement.gerer": "Seul le gérant peut gérer l'abonnement.",
  "administratif.gerer": "Vous n'avez pas accès aux devis et factures.",
  "identite.gerer": "Seul le gérant peut modifier l'identité de l'auto-école.",
  "evaluations.reinitialiser": "Seul le gérant peut réinitialiser une évaluation de départ.",
  "contrats.gerer": "Vous n'avez pas accès aux contrats de formation.",
  "contrats.signer": "Seul le gérant (ou une personne qu'il autorise) signe les contrats pour l'établissement.",
};

function forbidden(permission: Permission): { ok: false; code: string; error: string } {
  return { ok: false, code: "interdit", error: FORBIDDEN[permission] };
}

async function context() {
  const user = await requireStaff();
  // Cookies alone can be resolved during a prerender; connection() makes "now" a request-time value.
  await connection();
  return { user, tenant: user.tenantSlug, now: new Date() };
}

async function readContext(permission: Permission) {
  const ctx = await context();
  // Suspended school: only the gérant still signs in, and only to settle the subscription.
  if (store.readSubscriptionStatus(ctx.tenant, ctx.now) === "suspendu") redirect("/gestion/abonnement");
  if (!can(ctx.user, permission)) throw new Error(FORBIDDEN[permission]);
  return ctx;
}

/** A gérant or assistante for the existing staff pages and business APIs. */
export async function getStaffUser(): Promise<User> {
  return (await context()).user;
}

/** Gérant, assistante or Comptable for the shared gestion shell and dedicated accounting pages. */
export async function getGestionUser(): Promise<User> {
  return requireGestionUser();
}

/** Server time as ISO string, for components that need "today". */
export async function getStaffNow(): Promise<string> {
  return (await context()).now.toISOString();
}

/**
 * The staff planning board for [from, to) (P3–P4): lessons with their student summary and
 * alerts, unavailabilities, indicators (agency + `instructorId`), agency-wide alerts, the lessons
 * « À replanifier », places and rules. Lessons are never filtered by instructor.
 */
export async function getPlanning(fromIso: string, toIso: string, options: { instructorId?: string | null } = {}): Promise<Planning> {
  const { tenant, now } = await readContext("planning.voir");
  return planningBoard.readPlanningBoard(tenant, now, fromIso, toIso, { instructorId: options.instructorId ?? null });
}

/** Active students of the booking form with their balance pill (R02). Needs "planning.gerer" or "planning.modifier". */
export async function getPlanningStudents(): Promise<PlanningStudent[]> {
  const { user, tenant, now } = await readContext("planning.voir");
  if (!can(user, "planning.gerer") && !can(user, "planning.modifier")) throw new Error(FORBIDDEN["planning.gerer"]);
  return planningBoard.readPlanningStudents(tenant, now);
}

/**
 * "Trouver un créneau": free hourly slots (opening hours, leaves, lessons, vehicles and the
 * student's own lessons checked like a creation). `studentId` needs "eleves.voir" (ignored without).
 */
export async function findFreeSlots(query: FreeSlotQuery): Promise<FreeSlotResult> {
  const { user, tenant, now } = await readContext("planning.voir");
  const studentId = query.studentId && can(user, "eleves.voir") ? query.studentId : null;
  return store.readFreeSlots(tenant, { ...query, studentId }, now);
}

export async function getStudentRows(): Promise<StudentRow[]> {
  const { tenant, now } = await readContext("eleves.voir");
  return store.readStudentRows(tenant, now);
}

/** Read once per request: the list, the navigation count and the phone share it. */
export const getStudentDirectory = cache(async () => {
  const { user, tenant, now } = await readContext("eleves.voir");
  return readStudentDirectory(tenant, now, can(user, "finances.voir"));
});

/** Null when the student does not exist in this auto-école. */
export async function getStudentFile(studentId: string): Promise<StudentFile | null> {
  const { user, tenant, now } = await readContext("eleves.voir");
  const file = store.readStudentFile(tenant, studentId, now);
  if (file && !can(user, "eleves.gerer")) {
    file.internalNotes = [];
    if (file.profile.addressHidden) file.profile = { ...file.profile, address: { line1: "Adresse masquée", postalCode: "", city: "" } };
  }
  return file;
}

/** Read-only calendar shown from a student file, scoped to that school and student. */
export async function getStudentCalendar(studentId: string, fromIso: string, toIso: string): Promise<{ name: string; events: PersonalCalendarEvent[] } | null> {
  const { tenant, now } = await readContext("eleves.voir");
  const from = Date.parse(fromIso);
  const to = Date.parse(toIso);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || to - from > 40 * 24 * 60 * 60 * 1000) {
    throw new Error("Période de planning invalide.");
  }
  const file = store.readStudentFile(tenant, studentId, now);
  if (!file) return null;
  const code = codeSessions.readStudentCodeSessions(tenant, studentId, now);
  return {
    name: `${file.profile.firstName} ${file.profile.lastName}`.trim(),
    events: studentCalendarEvents([...file.upcoming, ...file.history], [...code.upcoming, ...code.history], fromIso, toIso),
  };
}

/** What the student still owes, in euros: the same figures as the list and the reminders. */
export async function getStudentDue(studentId: string): Promise<{ left: number; overdue: number }> {
  const { tenant, now } = await readContext("finances.voir");
  return readStudentDue(tenant, studentId, now);
}

/** Billing documents visible to this school's staff for one student; drafts are handled by the billing module's visibility rules. */
export async function getStudentBillingDocuments(studentId: string): Promise<import("@/lib/types").BillingDocument[]> {
  const { tenant, now } = await readContext("finances.voir");
  return administratif.readAllBillingDocuments(tenant, now)
    .filter((document) => document.client.kind === "eleve" && document.client.refId === studentId)
    .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt) || b.number.localeCompare(a.number));
}

/** A student's quotes, oldest first (« Devis » card of the file). */
export async function getStudentQuotes(studentId: string): Promise<import("@/lib/types").BillingDocument[]> {
  const { tenant, now } = await readContext("administratif.gerer");
  return administratif.readAllBillingDocuments(tenant, now)
    .filter((d) => d.kind === "devis" && d.client.kind === "eleve" && d.client.refId === studentId)
    .sort((a, b) => a.issuedAt.localeCompare(b.issuedAt));
}

/** Message to the student's in-app inbox. This does not send an external e-mail or SMS. */
export async function sendInternalStudentMessage(
  studentId: string,
  input: { subject: string; body: string },
): Promise<ActionResult<{ message: Message }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "eleves.gerer")) return forbidden("eleves.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return studentSpace.writeStaffMessageToStudent(tenant, studentId, input, now);
}

/** A private staff memo; requires edit rights and is never added to the student's inbox. */
export async function addStudentInternalNote(
  studentId: string,
  input: { body: string },
): Promise<ActionResult<{ note: import("@/lib/types").StudentInternalNote }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "eleves.gerer")) return forbidden("eleves.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return studentSpace.writeInternalStudentNote(tenant, studentId, `${user.firstName} ${user.lastName}`, input, now);
}

/**
 * Authorisations given by the legal guardian of a minor (parent space) and the answers to the
 * school's proposals, for the student's file. Null when the student is not a minor of this school.
 */
export async function getStudentGuardianDecisions(studentId: string): Promise<GuardianDecisions | null> {
  const { tenant, now } = await readContext("eleves.voir");
  return parentSpace.readGuardianDecisions(tenant, studentId, now);
}

/** Active students for the pickers of the planning and the cash register. */
export async function getStudentChoices(): Promise<Array<{ id: string; name: string; gearbox: Vehicle["gearbox"] }>> {
  const { tenant, now } = await readContext("eleves.voir");
  return store.readStudentChoices(tenant, now);
}

/** Unpaid instalments by student, the earliest first; none without "finances.voir". */
export async function getOpenInstallments(): Promise<Record<string, import("@/lib/types").Installment[]>> {
  const { user, tenant, now } = await context();
  return can(user, "caisse.encaisser") && can(user, "finances.voir") ? store.readOpenInstallments(tenant, now) : {};
}

/** Today's cash entries, the amount above which the gérant must validate, and the package hourly rate. */
export async function getCashDay(): Promise<{ now: string; threshold: number; hourlyRate: number; entries: CashEntry[] }> {
  const { tenant, now } = await readContext("caisse.encaisser");
  return store.readCashDay(tenant, now);
}

// ---------------------------------------------------------------------------
// Mutations

/**
 * Old creation form (kept for the instructor Bureau screens' API shape). Error code "conflit" lists
 * the conflicts in `error` (one per line). `force` needs "planning.forcer". The staff planning
 * uses createLessons.
 */
export async function createLesson(
  input: store.LessonInput,
  options: { force?: boolean } = {},
): Promise<ActionResult<{ lesson: Lesson; pendingPayment: boolean }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "planning.gerer")) return forbidden("planning.gerer");
  if (options.force && !can(user, "planning.forcer")) return forbidden("planning.forcer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return store.writeCreateLesson(tenant, { ...input, createdBy: store.fullName(user) }, now, options);
}

// The staff planning has no generic status setter: a cancellation goes through
// cancelLessonByStaff (motif, never charged) and a presence through declarePresence (once started).
// store.writeLessonStatus stays for the instructor space's own flows.

/** Confirms ("accepte") or refuses a student's lesson request ("planning.gerer" or "planning.modifier"). */
export async function reviewLessonRequest(lessonId: string, decision: "accepte" | "refuse"): Promise<ActionResult<{ lesson: Lesson }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "planning.gerer") && !can(user, "planning.modifier")) return forbidden("planning.modifier");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  const result = store.writeReviewLessonRequest(tenant, lessonId, decision, now);
  if (result.ok) {
    const lesson = result.data.lesson;
    (lesson.history ??= []).push({
      at: now.toISOString(),
      by: store.fullName(user),
      action: decision === "accepte" ? "confirmation" : "refus",
      detail: decision === "accepte" ? "Demande de l'élève confirmée." : "Demande de l'élève refusée.",
    });
  }
  return result;
}

// ---------------------------------------------------------------------------
// Staff planning (spec of 2 Dec 2026): booking form, sheet actions, unavailability rules.
// Each function re-checks its right ("interdit" otherwise) and the subscription (read-only).

/**
 * « Vérifier la disponibilité » (read, nothing written; the form calls it on every change). Works
 * without a student. With `lessonId` (edit / replan) needs "planning.modifier", else "planning.gerer".
 */
export async function checkLessonDraft(draft: LessonDraft, options: { lessonId?: string } = {}): Promise<PlanningResult<LessonDraftCheck>> {
  const { user, tenant, now } = await context();
  const permission = options.lessonId ? "planning.modifier" : "planning.gerer";
  if (!can(user, permission)) return forbidden(permission);
  return planningStaff.checkLessonDraft(tenant, draft, { lessonId: options.lessonId, allowException: can(user, "planning.exception") }, now);
}

/**
 * « Enregistrer le RDV »: one appointment or a weekly series, atomically. A ticked financial
 * exception needs "planning.exception". Codes: "invalide" (fieldErrors keyed by LessonDraft's
 * names), "conflit" | "indisponibilite" | "plafond" | "qualification" | "financiere" (with
 * `issues`), "formation_suspendue", "interdit", "lecture_seule".
 */
export async function createLessons(draft: LessonDraft): Promise<PlanningResult<SavedLessons>> {
  const { user, tenant, now } = await context();
  if (!can(user, "planning.gerer")) return forbidden("planning.gerer");
  if (draft?.financialException && !can(user, "planning.exception")) return forbidden("planning.exception");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return planningStaff.writeCreateLessons(tenant, user, draft, { allowException: true }, now);
}

/**
 * « Enregistrer les modifications », « Remplacer le moniteur », « Replanifier » (a lesson « À
 * replanifier » goes back to « Confirmé »). Codes: createLessons's, "introuvable", "non_modifiable".
 */
export async function updateLesson(lessonId: string, draft: LessonDraft): Promise<PlanningResult<SavedLessons>> {
  const { user, tenant, now } = await context();
  if (!can(user, "planning.modifier")) return forbidden("planning.modifier");
  if (draft?.financialException && !can(user, "planning.exception")) return forbidden("planning.exception");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return planningStaff.writeUpdateLesson(tenant, user, lessonId, draft, { allowException: true }, now);
}

/**
 * Drag-and-drop to `start` (ISO) and, in the day view, an instructor column (`instructorId`
 * undefined keeps the instructor). Same checks as an edit; on a refusal the UI offers « Modifier le
 * rendez-vous ». Codes: updateLesson's.
 */
export async function moveLesson(lessonId: string, move: { start: string; instructorId?: string | null }): Promise<PlanningResult<SavedLessons>> {
  const { user, tenant, now } = await context();
  if (!can(user, "planning.modifier")) return forbidden("planning.modifier");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return planningStaff.writeMoveLessonByStaff(tenant, user, lessonId, move, now);
}

/** « Annuler la séance » with its motif: never charged, kept on the planning. Codes: "invalide", "deja_annulee", "non_modifiable", "introuvable". */
export async function cancelLessonByStaff(
  lessonId: string,
  reason: { kind: StaffCancelReason; comment: string },
): Promise<PlanningResult<{ message: string }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "planning.annuler")) return forbidden("planning.annuler");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return planningStaff.writeCancelLessonByStaff(tenant, user, lessonId, reason, now);
}

/** « Supprimer » (erreur de saisie): gone from every view, audited, charged hours re-credited. Codes: "introuvable", "non_modifiable". */
export async function deleteLesson(lessonId: string): Promise<PlanningResult<{ message: string }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "planning.supprimer")) return forbidden("planning.supprimer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return planningStaff.writeDeleteLesson(tenant, user, lessonId, now);
}

/**
 * « Confirmer la séance signée » ("signee"), « Marquer absent » ("absent"), « Corriger : présent »
 * ("corriger"); idempotent. `chargedHours`: debited (> 0) or re-credited (< 0). Codes:
 * "pas_commence", "a_confirmer", "non_modifiable", "modifie", "introuvable", "invalide".
 */
export async function declarePresence(
  lessonId: string,
  presence: "signee" | "absent" | "corriger" | "excusee",
  decision?: { reason?: string; seen?: string },
): Promise<PlanningResult<{ message: string; chargedHours: number }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "planning.presence")) return forbidden("planning.presence");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return planningStaff.writeDeclarePresence(tenant, user, lessonId, presence, now, decision);
}

/** « Préparer un rappel SMS » (nothing is sent). Null when the lesson does not exist. Needs "planning.exporter". */
export async function getLessonSmsText(lessonId: string): Promise<LessonSmsReminder | null> {
  const { tenant, now } = await readContext("planning.exporter");
  return planningStaff.readLessonSmsReminder(tenant, lessonId, now);
}

/** « Exporter vers l'agenda »: the .ics of one lesson. Null when it does not exist. Needs "planning.exporter". */
export async function getLessonIcs(lessonId: string): Promise<LessonIcsFile | null> {
  const { tenant, now } = await readContext("planning.exporter");
  return planningStaff.readLessonIcs(tenant, lessonId, now);
}

/** Every unavailability rule of the school, newest first. */
export async function getUnavailabilityRules(): Promise<UnavailabilityRule[]> {
  const { tenant, now } = await readContext("planning.voir");
  return unavailability.readUnavailabilityRules(tenant, now);
}

/** The summary sentence and the future active lessons the rule would move to « À replanifier » (read). */
export async function previewUnavailabilityRule(input: UnavailabilityRuleInput): Promise<PlanningResult<UnavailabilityPreview>> {
  const { user, tenant, now } = await context();
  if (!can(user, "planning.indisponibilites")) return forbidden("planning.indisponibilites");
  return unavailability.previewUnavailabilityRule(tenant, input, now);
}

type RuleSaved = { rule: UnavailabilityRule; displaced: ImpactedLesson[]; message: string };

/**
 * The confirmation of the impacted lessons (I03): `confirmedIds` are the lessons listed to the
 * person. A confirmation without them covers none: a rule that hits lessons asks again.
 */
type RuleConfirmationInput = { confirm: boolean; confirmedIds?: string[]; defer?: boolean };

const confirmationOf = (options: RuleConfirmationInput) => ({
  confirm: options.confirm === true,
  defer: options.defer === true,
  confirmedIds: options.confirm === true ? (options.confirmedIds ?? []) : undefined,
});

/**
 * Creates (no `id`) or updates a rule. Future active lessons it hits: code "confirmation_requise"
 * with `impacted` until confirmed with their ids (a lesson booked meanwhile asks again with the new
 * list); then they move to « À replanifier » and `message` says « Indisponibilité enregistrée. 1
 * RDV à replanifier. ». Codes: "invalide", "introuvable".
 */
export async function saveUnavailabilityRule(input: UnavailabilityRuleInput, options: RuleConfirmationInput): Promise<PlanningResult<RuleSaved>> {
  const { user, tenant, now } = await context();
  if (!can(user, "planning.indisponibilites")) return forbidden("planning.indisponibilites");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return unavailability.writeUnavailabilityRule(tenant, user, input, confirmationOf(options), now);
}

/** « Désactiver » / « Réactiver » (reactivating asks for confirmation like a creation). */
export async function setUnavailabilityRuleActive(ruleId: string, active: boolean, options: RuleConfirmationInput): Promise<PlanningResult<RuleSaved>> {
  const { user, tenant, now } = await context();
  if (!can(user, "planning.indisponibilites")) return forbidden("planning.indisponibilites");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return unavailability.writeUnavailabilityRuleActive(tenant, user, ruleId, active, confirmationOf(options), now);
}

/** « Supprimer la règle »: audited; the lessons it displaced stay « À replanifier ». */
export async function deleteUnavailabilityRule(ruleId: string): Promise<PlanningResult<{ message: string }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "planning.indisponibilites")) return forbidden("planning.indisponibilites");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return unavailability.writeDeleteUnavailabilityRule(tenant, user, ruleId, now);
}

/** Réglages → Rôles et permissions: planning rights and dashboard money rights, grouped (needs "equipe.gerer"). */
export async function getRolePermissions(): Promise<PlanningRoleMatrix> {
  const { tenant, now } = await readContext("equipe.gerer");
  return settings.readRolePermissions(tenant, now);
}

/** « Enregistrer » the configurable rights (planning, dashboard money rights) of the Gérant and Assistante roles; audited. Code "invalide". */
export async function saveRolePermissions(input: PlanningRoleMatrixInput): Promise<ActionResult<{ matrix: PlanningRoleMatrix; message: string }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "equipe.gerer")) return forbidden("equipe.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return settings.writeRolePermissions(tenant, user, input, now);
}

/** Réglages → Lieux de rendez-vous: the saved places (the agencies are always there, not in this list). */
export async function getMeetingPlaces(): Promise<MeetingPlace[]> {
  const { tenant, now } = await readContext("regles.gerer");
  return settings.readMeetingPlaces(tenant, now);
}

/** Réglages → Lieux de rendez-vous: each office's agency, the default place (not deletable, not in the list). */
export async function getAgencyPlaces(): Promise<PlanningPlace[]> {
  const { tenant, now } = await readContext("regles.gerer");
  return planningBoard.readAgencyPlaces(tenant, now);
}

/** Replaces the saved places (no `id`: new). Audited. Code "invalide" (fieldErrors "places.<i>.label"…). */
export async function saveMeetingPlaces(places: MeetingPlaceInput[]): Promise<ActionResult<{ places: MeetingPlace[]; message: string }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "regles.gerer")) return forbidden("regles.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return settings.writeMeetingPlaces(tenant, user, places, now);
}

// ---------------------------------------------------------------------------
// Late cancellations with a proof and no-shows (« À traiter »)
//
// Rights: deciding re-credits (or not) hours of the student's balance and is logged in the
// students' audit journal (category "eleves"), so it needs "eleves.gerer" like every other change
// of a student's file; reading needs "eleves.voir".

/** Late cancellations declared with a proof: waiting for a decision first, then the latest decided. */
export async function getLateCancellationReviews(): Promise<LateCancellationReview[]> {
  const { tenant, now } = await readContext("eleves.voir");
  return store.readLateCancellationReviews(tenant, now);
}

/**
 * Accepts the proof (the charged hours are re-credited) or refuses it (they stay due). Logged in
 * the audit journal. Codes: "interdit", "introuvable", "deja_traitee", "invalide", "lecture_seule".
 */
export async function reviewLateCancellation(
  lessonId: string,
  decision: "acceptee" | "refusee",
): Promise<ActionResult<{ review: LateCancellationReview }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "eleves.gerer")) return forbidden("eleves.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return store.writeReviewLateCancellation(tenant, lessonId, decision, store.fullName(user), now);
}

/** No-shows recorded over the last 7 days (instructor's émargement or agency), latest first. */
export async function getRecentNoShows(): Promise<NoShowNotice[]> {
  const { tenant, now } = await readContext("eleves.voir");
  return store.readRecentNoShows(tenant, now);
}

// ---------------------------------------------------------------------------
// Code sessions (cours de code en salle): "planning.voir" to see them, "planning.gerer" to create
// one and to fill in the attendance sheet

/** /gestion/cours-code: upcoming and past sessions with their attendance sheet, and the form's choices. */
export async function getCodeSessionsAdmin(): Promise<CodeSessionsAdmin> {
  const { tenant, now } = await readContext("planning.voir");
  return codeSessions.readCodeSessionsAdmin(tenant, now);
}

/**
 * « Nouvelle séance ». Codes: "invalide" (fieldErrors keyed by CodeSessionInput names), "conflit"
 * (the instructor has a lesson, a leave or another session then, or the room is taken; one reason
 * per line), "interdit", "lecture_seule".
 */
export async function createCodeSession(input: CodeSessionInput): Promise<ActionResult<{ session: StaffCodeSession }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "planning.gerer")) return forbidden("planning.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return codeSessions.writeCreateCodeSession(tenant, input, store.fullName(user), now);
}

/** Émargement of one registered student, once the session has started. Codes: "introuvable", "pas_commence", "invalide", "interdit". */
export async function setCodeAttendance(
  sessionId: string,
  studentId: string,
  attendance: CodeSessionAttendance,
): Promise<ActionResult<{ session: StaffCodeSession }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "planning.gerer")) return forbidden("planning.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return codeSessions.writeCodeAttendance(tenant, sessionId, studentId, attendance, now);
}

/** « Formation théorique » of the student's file: sessions registered to (latest first) and the official themes. Null for an unknown student. */
export async function getStudentTheoryHistory(studentId: string): Promise<StudentTheoryHistory | null> {
  const { tenant, now } = await readContext("eleves.voir");
  return codeSessions.readStudentTheoryHistory(tenant, studentId, now);
}

export async function setStudentArchived(studentId: string, archived: boolean): Promise<ActionResult> {
  const { user, tenant, now } = await context();
  if (!can(user, "eleves.gerer")) return forbidden("eleves.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return dossier.writeArchived(tenant, store.fullName(user), studentId, archived, now);
}

/** Above the threshold, without "caisse.valider", the entry waits for the gérant. */
export async function recordCashEntry(input: {
  studentId: string;
  amount: number;
  method: CashMethod;
  hours: number;
  /** Codes with it: "echeance" (settled meanwhile, or less left than the amount). */
  installmentId?: string;
  note?: string;
}): Promise<ActionResult<{ entry: CashEntry }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "caisse.encaisser")) return forbidden("caisse.encaisser");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return store.writeCashEntry(tenant, user, input, now);
}

export async function reviewCashEntry(entryId: string, decision: "valide" | "refuse"): Promise<ActionResult<{ entry: CashEntry }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "caisse.valider")) return forbidden("caisse.valider");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return store.writeReviewCashEntry(tenant, user, entryId, decision, now);
}

// ---------------------------------------------------------------------------
// Enrolment and student file

/** Usage of the plan's limits (active students, instructors, offices), for every staff member. */
export async function getQuotas(): Promise<Quota[]> {
  const { tenant, now } = await context();
  return store.readQuotas(tenant, now);
}

/** Offices (sites) of the auto-école. */
export async function getOffices(): Promise<string[]> {
  const { tenant, now } = await context();
  return store.readOffices(tenant, now);
}

/** Choices of the enrolment and edition forms, with the active students quota. */
export async function getStudentFormOptions(): Promise<StudentFormOptions> {
  const { tenant, now } = await readContext("eleves.gerer");
  return studentsAdmin.readStudentFormOptions(tenant, now);
}

/** Codes: "quota_atteint", "invalide" and "doublon" (with `fieldErrors`). */
export async function createStudent(input: NewStudentInput, prospectId?: string): Promise<ActionResult<{ studentId: string }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "eleves.gerer")) return { ok: false, code: "interdit", error: "Votre compte ne possède pas le droit de créer un élève." };
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  const created = studentsAdmin.writeCreateStudent(tenant, user, input, now);
  if (created.ok && prospectId) administratif.writeProspectEnrolled(tenant, prospectId, created.data.studentId, now);
  return created;
}

/** « Prospect » of the list, to enrol. Null when unknown in this school, or enrolled since. */
export async function getProspect(prospectId: string) {
  const { tenant, now } = await readContext("eleves.gerer");
  return administratif.readProspects(tenant, now).find((p) => p.id === prospectId) ?? null;
}

/** Only the fields present in `patch` change. Codes: "introuvable", "invalide", "doublon". */
export async function updateStudent(
  studentId: string,
  patch: Partial<StudentInput>,
): Promise<ActionResult<{ profile: StudentProfile }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "eleves.gerer")) return forbidden("eleves.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return studentsAdmin.writeUpdateStudent(tenant, user, studentId, patch, now);
}

// ---------------------------------------------------------------------------
// Import of students (CSV / Excel)

export const IMPORT_MAX_BYTES = imports.IMPORT_MAX_BYTES;

export async function getImportFields(): Promise<ImportFieldSpec[]> {
  await readContext("eleves.gerer");
  return imports.IMPORT_FIELDS;
}

/** The template file to download (served by a route handler of the import page). */
export async function getImportTemplate(): Promise<{ fileName: string; contentType: string; content: string }> {
  await readContext("eleves.gerer");
  return imports.readImportTemplate();
}

export async function getImportHistory(): Promise<ImportSession[]> {
  const { tenant, now } = await readContext("eleves.gerer");
  return imports.readImportHistory(tenant, now);
}

/** Null when the session does not exist in this auto-école (or was discarded). */
export async function getImportSession(importId: string): Promise<ImportSession | null> {
  const { tenant, now } = await readContext("eleves.gerer");
  return imports.readImportSession(tenant, importId, now);
}

/** Codes: "format", "trop_lourd", "vide". */
export async function uploadImport(file: {
  name: string;
  type: string;
  bytes: Uint8Array;
}): Promise<ActionResult<{ session: ImportSession }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "eleves.gerer")) return forbidden("eleves.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return imports.writeUploadImport(tenant, user, file, now);
}

/** Codes: "introuvable", "etape" (wrong status), "invalide" (with `fieldErrors` keyed by field). */
export async function mapImportColumns(importId: string, mapping: ImportMapping): Promise<ActionResult<{ session: ImportSession }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "eleves.gerer")) return forbidden("eleves.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return imports.writeMapImport(tenant, user, importId, mapping, now);
}

export async function updateImportRow(
  importId: string,
  line: number,
  values: Partial<Record<ImportField, string>>,
): Promise<ActionResult<{ row: ImportRow }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "eleves.gerer")) return forbidden("eleves.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return imports.writeUpdateImportRow(tenant, user, importId, line, values, now);
}

export async function commitImport(importId: string): Promise<ActionResult<{ session: ImportSession }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "eleves.gerer")) return forbidden("eleves.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return imports.writeCommitImport(tenant, user, importId, now);
}

/** Code "annulation_impossible" once an imported student has lessons or payments. */
export async function undoImport(importId: string): Promise<ActionResult<{ session: ImportSession }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "eleves.gerer")) return forbidden("eleves.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return imports.writeUndoImport(tenant, user, importId, now);
}

export async function discardImport(importId: string): Promise<ActionResult> {
  const { user, tenant, now } = await context();
  if (!can(user, "eleves.gerer")) return forbidden("eleves.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return imports.writeDiscardImport(tenant, user, importId, now);
}

// ---------------------------------------------------------------------------
// Settings: tariffs, rules, audit log

export async function getPricing(): Promise<PricingSettings> {
  const { tenant, now } = await readContext("tarifs.gerer");
  return settings.readPricing(tenant, now);
}

export async function updateRates(input: { hourlyRate: number; registrationFee: number }): Promise<ActionResult<{ pricing: PricingSettings }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "tarifs.gerer")) return forbidden("tarifs.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return settings.writeRates(tenant, user, input, now);
}

/** Creates the package without `id`, updates it otherwise. */
export async function savePackageOffer(input: PackageOfferInput): Promise<ActionResult<{ offer: PackageOffer }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "tarifs.gerer")) return forbidden("tarifs.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return settings.writePackageOffer(tenant, user, input, now);
}

/** Code "dernier_forfait": at least one package stays active. */
export async function setPackageOfferActive(offerId: string, active: boolean): Promise<ActionResult<{ offer: PackageOffer }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "tarifs.gerer")) return forbidden("tarifs.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return settings.writePackageOfferActive(tenant, user, offerId, active, now);
}

export async function saveHourPack(input: HourPackInput): Promise<ActionResult<{ pack: HourPack }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "tarifs.gerer")) return forbidden("tarifs.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return settings.writeHourPack(tenant, user, input, now);
}

export async function deleteHourPack(packId: string): Promise<ActionResult> {
  const { user, tenant, now } = await context();
  if (!can(user, "tarifs.gerer")) return forbidden("tarifs.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return settings.writeDeleteHourPack(tenant, user, packId, now);
}

export async function getRules(): Promise<SchoolRules> {
  const { tenant, now } = await readContext("regles.gerer");
  return settings.readRules(tenant, now);
}

/**
 * Replaces the rules. `paymentControl` (« Contrôle selon les paiements », C13) omitted: unchanged.
 * Codes "invalide" (fieldErrors "booking.*", "lowBalanceThresholdHours", "paymentControl.*").
 */
export async function updateRules(rules: SchoolRulesInput): Promise<ActionResult<{ rules: SchoolRules }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "regles.gerer")) return forbidden("regles.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return settings.writeRules(tenant, user, rules, now);
}

const AUDIT_PERMISSION: Record<AuditEntry["category"], Permission> = {
  tarifs: "tarifs.gerer",
  regles: "regles.gerer",
  equipe: "equipe.gerer",
  abonnement: "abonnement.gerer",
  import: "eleves.gerer",
  eleves: "eleves.gerer",
  planning: "planning.gerer",
  contrats: "contrats.gerer",
  export: "comptabilite.exporter",
};

/** Journal of sensitive changes, limited to the categories the person manages. */
export async function getAuditLog(categories: AuditEntry["category"][]): Promise<AuditEntry[]> {
  const { user, tenant, now } = await context();
  const allowed = categories.filter((c) => can(user, AUDIT_PERMISSION[c]));
  return allowed.length > 0 ? settings.readAuditLog(tenant, allowed, now) : [];
}

// ---------------------------------------------------------------------------
// Team and rights

export async function getTeam(): Promise<TeamMember[]> {
  const { user, tenant, now } = await readContext("equipe.gerer");
  return settings.readTeam(tenant, user, now);
}

/** Codes: "invalide", "doublon" (with `fieldErrors`), "quota_atteint" (instructors). */
export async function inviteTeamMember(input: TeamMemberInput): Promise<ActionResult<{ member: TeamMember; provisionalPassword: string }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "equipe.gerer")) return forbidden("equipe.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return settings.writeInviteMember(tenant, user, input, now);
}

/** Refused (code "interdit") for oneself and for gérants. */
export async function updateMemberAccess(
  memberId: string,
  access: { permissions: Permission[]; office: string | null; offices?: string[] },
): Promise<ActionResult<{ member: TeamMember }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "equipe.gerer")) return forbidden("equipe.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return settings.writeMemberAccess(tenant, user, memberId, access, now);
}

export async function setMemberStatus(memberId: string, status: "actif" | "desactive"): Promise<ActionResult<{ member: TeamMember }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "equipe.gerer")) return forbidden("equipe.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return settings.writeMemberStatus(tenant, user, memberId, status, now);
}

export async function resendInvitation(memberId: string): Promise<ActionResult> {
  const { user, tenant, now } = await context();
  if (!can(user, "equipe.gerer")) return forbidden("equipe.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return settings.writeResendInvitation(tenant, user, memberId, now);
}

// ---------------------------------------------------------------------------
// Subscription of the school to the platform

export async function getSubscription(): Promise<Subscription> {
  const { tenant, now } = await readContext("abonnement.gerer");
  return settings.readSubscription(tenant, now);
}

/** Code "quota_depasse" when the usage exceeds a limit of the smaller plan. */
export async function changePlan(planId: string): Promise<ActionResult<{ subscription: Subscription }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "abonnement.gerer")) return forbidden("abonnement.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return settings.writeChangePlan(tenant, user, planId, now);
}

/**
 * Plan, status (with the grace period and trial dates) and quota usage, for /gestion/abonnement.
 * Readable even while the school is suspended: it is the page where the gérant settles it.
 */
export async function getSubscriptionOverview(): Promise<SubscriptionOverview> {
  const { user, tenant, now } = await context();
  if (!can(user, "abonnement.gerer")) throw new Error(FORBIDDEN["abonnement.gerer"]);
  return platform.readSubscriptionOverview(tenant, now);
}

/**
 * "Mettre à jour le moyen de paiement" of an unpaid, read-only or suspended school. Mock of Stripe:
 * the new card is charged at once and the subscription is active again. Not subject to
 * subscriptionBlock (it is the way out). Code "rien_a_regulariser" when nothing is unpaid.
 */
export async function regularizeSubscription(): Promise<ActionResult<{ status: SubscriptionStatus }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "abonnement.gerer")) return forbidden("abonnement.gerer");
  await settle();
  return platform.writeRegularize(user, tenant, now);
}

// ---------------------------------------------------------------------------
// Training profile (B / AAC / CS): profile, gearbox, code (ETG), accompagnateurs

/** The student's training and, for AAC / CS, where they stand before the AFFI. Null when the student does not exist here. */
export async function getStudentTraining(
  studentId: string,
): Promise<ReturnType<typeof parcours.readStaffTraining>> {
  const { tenant, now } = await readContext("eleves.voir");
  return parcours.readStaffTraining(tenant, studentId, now);
}

/** « Demander un bilan » de fin de formation to the student's instructors. Codes: "introuvable", "archive", "profil", "deja", "deja_validee". */
export async function requestTrainingReview(studentId: string): Promise<ActionResult> {
  const { user, tenant, now } = await context();
  if (!can(user, "eleves.gerer")) return forbidden("eleves.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return parcours.writeRequestReview(tenant, user, studentId, now);
}

/** The kept attestation; `version` null: the current one. */
export async function getStudentAffi(studentId: string, version: number | null): Promise<parcours.AffiDocument | null> {
  const { tenant, now } = await readContext("eleves.voir");
  return parcours.readStaffAffi(tenant, studentId, version, now);
}

/** Relationships offered for an accompagnateur (pass them to the form). */
export async function getAccompagnateurRelationships(): Promise<string[]> {
  await readContext("eleves.gerer");
  return [...parcours.RELATIONSHIPS];
}

/** Codes: "introuvable", "invalide" (fieldErrors profile, gearbox, codeObtainedAt). */
export async function updateStudentTraining(
  studentId: string,
  input: TrainingInput,
): Promise<ActionResult<{ track: TrainingTrack; changed: boolean }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "eleves.gerer")) return forbidden("eleves.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return parcours.writeTraining(tenant, user, studentId, input, now);
}

/** Saves a target date for one eligible milestone in the staff-side student livret. */
export async function updateStudentTrainingStepDate(
  studentId: string,
  stepId: TrainingStepId,
  targetDate: string | null,
): Promise<ActionResult<{ changed: boolean }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "eleves.gerer")) return forbidden("eleves.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return parcours.writeTrainingStepDate(tenant, user, studentId, stepId, targetDate, now);
}

/** Codes: "introuvable", "profil", "limite", "invalide" (fieldErrors name, relationship, phone), "doublon". */
export async function addAccompagnateur(
  studentId: string,
  input: AccompagnateurInput,
): Promise<ActionResult<{ track: TrainingTrack }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "eleves.gerer")) return forbidden("eleves.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return parcours.writeAddAccompagnateur(tenant, user, studentId, input, now);
}

export async function removeAccompagnateur(studentId: string, accompagnateurId: string): Promise<ActionResult<{ track: TrainingTrack }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "eleves.gerer")) return forbidden("eleves.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return parcours.writeRemoveAccompagnateur(tenant, user, studentId, accompagnateurId, now);
}

// ---------------------------------------------------------------------------
// Administratif: the school's legal identity (Réglages), the formula catalogue, quotes and invoices

/** Identity printed on every document. Read and written by the people with "identite.gerer" (gérant). */
export async function getSchoolIdentity(): Promise<SchoolIdentity> {
  const { tenant, now } = await readContext("identite.gerer");
  return settings.readSchoolIdentity(tenant, now);
}

/** The school as printed on a student's statement: what every invoice already shows, so seeing the finances is enough. */
export async function getStatementIssuer(): Promise<import("@/lib/types").BillingIssuer> {
  const { tenant, now } = await readContext("finances.voir");
  return settings.readSchoolIdentity(tenant, now);
}

/** Code "invalide" with `fieldErrors` ("siret", "address.postalCode"…). */
export async function updateSchoolIdentity(input: SchoolIdentityInput): Promise<ActionResult<{ identity: SchoolIdentity }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "identite.gerer")) return forbidden("identite.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return settings.writeSchoolIdentity(tenant, user, input, now);
}

/** PNG, JPG or WebP of 500 Ko at most (code "fichier"); `null` removes the logo. */
export async function updateSchoolLogo(bytes: Uint8Array | null): Promise<ActionResult<{ identity: SchoolIdentity }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "identite.gerer")) return forbidden("identite.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return settings.writeSchoolLogo(tenant, user, bytes, now);
}

/** Codes: "invalide" (label, image of 300 Ko at most), "limite" (8 labels). */
export async function addSchoolCertification(input: {
  label: string;
  image: Uint8Array | null;
}): Promise<ActionResult<{ certification: SchoolCertification }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "identite.gerer")) return forbidden("identite.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return settings.writeAddCertification(tenant, user, input, now);
}

export async function removeSchoolCertification(id: string): Promise<ActionResult> {
  const { user, tenant, now } = await context();
  if (!can(user, "identite.gerer")) return forbidden("identite.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return settings.writeRemoveCertification(tenant, user, id, now);
}

/** Formulas of the catalogue ("Ajouter une formule"), managed with the tariffs. */
export async function getFormulaCatalogue(): Promise<{
  formulas: CatalogueFormula[];
  packages: Array<{ id: string; name: string; active: boolean }>;
  defaultVatRate: number;
}> {
  const { tenant, now } = await readContext("tarifs.gerer");
  return {
    formulas: settings.readFormulaCatalogue(tenant, now),
    packages: settings.readPackageChoices(tenant, now),
    defaultVatRate: settings.readSchoolIdentity(tenant, now).defaultVatRate,
  };
}

/** Creates the formula without `id`, updates it otherwise. Codes: "invalide", "introuvable", "limite". */
export async function saveFormula(input: CatalogueFormulaInput): Promise<ActionResult<{ formula: CatalogueFormula }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "tarifs.gerer")) return forbidden("tarifs.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return settings.writeFormula(tenant, user, input, now);
}

/** « Dupliquer »: a copy « … (copie) » placed after the original. Codes "introuvable", "limite". */
export async function duplicateFormula(id: string): Promise<ActionResult<{ formula: CatalogueFormula }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "tarifs.gerer")) return forbidden("tarifs.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return settings.writeDuplicateFormula(tenant, user, id, now);
}

/** « Désactiver » / « Réactiver »: an inactive formula is no longer proposed for new quotes and contracts. Code "introuvable". */
export async function setFormulaActive(id: string, active: boolean): Promise<ActionResult<{ formula: CatalogueFormula }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "tarifs.gerer")) return forbidden("tarifs.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return settings.writeFormulaActive(tenant, user, id, active, now);
}

export async function deleteFormula(id: string): Promise<ActionResult> {
  const { user, tenant, now } = await context();
  if (!can(user, "tarifs.gerer")) return forbidden("tarifs.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return settings.writeDeleteFormula(tenant, user, id, now);
}

/**
 * Quotes, invoices (those generated by payments included) and credit notes of the period,
 * filtered like the list (type, search, cancelled ones), latest first. Also used by the export.
 */
export async function getBillingList(query: BillingListQuery): Promise<BillingList> {
  const { user, tenant, now } = await readContext("administratif.gerer");
  const list = administratif.readBillingList(tenant, query, now);
  return can(user, "finances.voir") ? list : { ...list, summary: null };
}

/** Null when the number does not exist in this auto-école. */
export async function getBillingDocument(number: string): Promise<BillingDocument | null> {
  const { tenant, now } = await readContext("administratif.gerer");
  return administratif.readBillingDocument(tenant, number, now);
}

/** Clients (students, then prospects), catalogue and defaults of the form. */
export async function getBillingFormOptions(): Promise<BillingFormOptions> {
  const { tenant, now } = await readContext("administratif.gerer");
  return administratif.readBillingFormOptions(tenant, now);
}

/** Invoices only: a quote is created by saveQuote, with the checks of its editor. Codes: "invalide" (with `fieldErrors`), "identite_incomplete". */
export async function createBillingDocument(input: BillingDocumentInput & { kind: "facture" }): Promise<ActionResult<{ document: BillingDocument }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "administratif.gerer")) return forbidden("administratif.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  if (input.kind !== "facture") return { ok: false, code: "invalide", error: "Un devis se crée depuis son éditeur." };
  await settle();
  return administratif.writeCreateBillingDocument(tenant, user, input, now);
}

/** The draft of a quote, as the editor left it (rebuilt from the document for an older one). Null: not a draft of this school. */
export async function getQuoteDraft(number: string): Promise<QuoteDraft | null> {
  const { tenant, now } = await readContext("administratif.gerer");
  return administratif.readQuoteDraftOf(tenant, number, now);
}

/** « Brouillon » and « Créer le devis » of the editor. Codes of writeSaveQuote, "interdit", "lecture_seule". */
export async function saveQuote(input: { number: string | null; draft: unknown; intent: "brouillon" | "creer"; requestId: string }): Promise<ActionResult<{ document: BillingDocument }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "administratif.gerer")) return forbidden("administratif.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return administratif.writeSaveQuote(tenant, user, input, now);
}

/** « Signer sur place »: one signer, on the school's device. Codes of writeSignQuoteOnSite. */
export async function signQuoteOnSite(
  number: string,
  input: { role: QuoteSignerRole; signature: unknown; acknowledged: boolean; device?: string; version: number },
): Promise<ActionResult<{ document: BillingDocument }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "administratif.gerer")) return forbidden("administratif.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return administratif.writeSignQuoteOnSite(tenant, number, input, now);
}

/** « Envoyer pour signature »: the secret link of one signer. Codes of writeInviteQuoteSigner. */
export async function inviteQuoteSigner(number: string, input: Parameters<typeof administratif.writeInviteQuoteSigner>[2]): Promise<ActionResult<{ email: string }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "administratif.gerer")) return forbidden("administratif.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return administratif.writeInviteQuoteSigner(tenant, number, input, now);
}

/** « Facture d'acompte »: the instalment it would ask for, or why none can be issued. Codes "introuvable", "deja_emise", "deja_regle", "contrat", "avenant". */
export async function getDepositOffer(studentId: string): Promise<ActionResult<DepositOffer>> {
  const { tenant, now } = await readContext("administratif.gerer");
  return administratif.readDepositOffer(tenant, studentId, now);
}

/** `amount` in cents, TTC. Codes of getDepositOffer, "invalide", "identite_incomplete". */
export async function issueDepositInvoice(studentId: string, amount: number): Promise<ActionResult<{ document: BillingDocument }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "administratif.gerer")) return forbidden("administratif.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return administratif.writeIssueDeposit(tenant, user, studentId, amount, now);
}

/**
 * Send, finalize, sign (paper signature at the agency), refuse, convert into an invoice, mark as
 * paid, cancel by a credit note. Codes: "introuvable", "etat", "sans_espace", "paiement", "invalide".
 */
export async function applyBillingOperation(
  number: string,
  operation: administratif.BillingOperation,
): Promise<ActionResult<{ document: BillingDocument }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "administratif.gerer")) return forbidden("administratif.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return administratif.writeBillingOperation(tenant, user, number, operation, now);
}

/** After « Inscrire puis créer le contrat »: the prospect's quote follows the new student. Codes "introuvable", "etat". */
export async function attachQuoteToStudent(number: string, studentId: string): Promise<ActionResult> {
  const { user, tenant, now } = await context();
  if (!can(user, "administratif.gerer")) return forbidden("administratif.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  return administratif.writeAttachQuote(tenant, number, studentId, now);
}

// ---------------------------------------------------------------------------
// Instructors' « Bureau » and tablet (client feedback of 23 Nov 2026, M8 and M14): requests to the
// secretariat, conflicts of the tablets' sync (« À traiter »), the student file's « Suivi terrain ».
// Reading needs "planning.voir" (requests, conflicts) or "eleves.voir" (student file). Deciding
// needs the planning right of what the decision does (P2: each right governs its action wherever
// it is done): a slot "planning.gerer" (and "planning.forcer" despite a conflict), an
// unavailability "planning.indisponibilites", a tablet's closing or absence "planning.presence",
// its cancellation "planning.annuler", « Marquer comme traitée » "planning.modifier".

/** The planning right that decides an instructor's request (validate or refuse). */
export const SECRETARIAT_REQUEST_RIGHT: Record<SecretariatRequestKind, Permission> = {
  creneau_eleve: "planning.gerer",
  indisponibilite: "planning.indisponibilites",
};

/** The right « Marquer comme traitée » needs (the slot was freed or rescheduled). */
export const FIELD_CANCELLATION_RIGHT: Permission = "planning.modifier";

/** « Demandes des moniteurs »: every request, pending first (oldest first), then the latest decided. */
export async function getSecretariatRequests(): Promise<{ now: string; requests: SecretariatRequest[] }> {
  const { tenant, now } = await readContext("planning.voir");
  return { now: now.toISOString(), requests: instructorOffice.readSecretariatRequests(tenant, now) };
}

/**
 * Validates or refuses an instructor's request (a comment is required to refuse). A validated slot
 * creates the driving lesson with the planning's rules (code "conflit": the conflicts, one per
 * line; `force` saves anyway and needs "planning.forcer"); a validated unavailability creates the
 * leave and returns `lessonsToMove` (its lessons, for the secretary to move). Logged in the audit
 * journal (category "planning"). Codes "interdit", "introuvable", "deja_traitee", "invalide"
 * (fieldErrors comment), "chevauchement", "conflit", "date_passee", "lecture_seule", "suspendu".
 */
export async function decideSecretariatRequest(
  requestId: string,
  input: SecretariatDecisionInput,
): Promise<ActionResult<SecretariatDecisionResult>> {
  const { user, tenant, now } = await context();
  const request = instructorOffice.readSecretariatRequests(tenant, now).find((r) => r.id === requestId);
  const right = SECRETARIAT_REQUEST_RIGHT[request?.kind ?? "creneau_eleve"];
  if (!can(user, right)) return forbidden(right);
  if (input?.force && !can(user, "planning.forcer")) return forbidden("planning.forcer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return instructorOffice.writeDecideSecretariatRequest(tenant, store.fullName(user), requestId, input, now);
}

/**
 * « Annulations terrain »: cancellations and absences reported from the instructors' tablets over
 * the last 14 days, the ones to handle first: reason, the instructor's comment, charged hours.
 */
export async function getFieldCancellations(): Promise<{ now: string; notices: FieldCancellationNotice[] }> {
  const { tenant, now } = await readContext("planning.voir");
  return { now: now.toISOString(), notices: instructorOffice.readFieldCancellations(tenant, now) };
}

/** « Marquer comme traitée » (slot freed or rescheduled). Codes "interdit", "introuvable", "deja_traitee", "lecture_seule", "suspendu". */
export async function handleFieldCancellation(lessonId: string): Promise<ActionResult<{ notice: FieldCancellationNotice }>> {
  const { user, tenant, now } = await context();
  if (!can(user, FIELD_CANCELLATION_RIGHT)) return forbidden(FIELD_CANCELLATION_RIGHT);
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return instructorOffice.writeHandleFieldCancellation(tenant, store.fullName(user), lessonId, now);
}

/** « Conflits de synchronisation »: open ones first (oldest first), then the resolved ones. */
export async function getSyncConflicts(): Promise<{ now: string; conflicts: SyncConflict[] }> {
  const { tenant, now } = await readContext("planning.voir");
  return { now: now.toISOString(), conflicts: instructorOffice.readSyncConflicts(tenant, now) };
}

/**
 * « Garder la version du bureau » ("garder_bureau") or « Accepter la version de la tablette »
 * ("accepter_tablette": the tablet's operation is applied: real duration and proof of a closing,
 * a field cancellation and its hour rule, REMC levels). Logged in the audit journal. Codes
 * "interdit", "introuvable", "deja_traitee", "invalide", "lecture_seule", "suspendu".
 */
export async function resolveSyncConflict(conflictId: string, decision: SyncConflictDecision): Promise<ActionResult<{ conflict: SyncConflict }>> {
  const { user, tenant, now } = await context();
  // Either decision settles what the tablet did: its right (SyncConflict.decisionRight).
  const conflict = instructorOffice.readSyncConflicts(tenant, now).find((c) => c.id === conflictId);
  const right = conflict?.decisionRight ?? "planning.gerer";
  if (!can(user, right)) return forbidden(right);
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return instructorSync.writeResolveSyncConflict(tenant, store.fullName(user), conflictId, decision, now);
}

/**
 * « Suivi terrain » of the student file: REMC grid (sub-competencies), hours réalisées / évaluées,
 * schemas, every observation (private ones included), mock exams, the proofs of the closed lessons,
 * open conflicts. Null for an unknown student.
 */
export async function getStudentFieldRecord(studentId: string): Promise<StaffFieldRecord | null> {
  const { tenant, now } = await readContext("eleves.voir");
  return instructorOffice.readStaffFieldRecord(tenant, studentId, now);
}

// ---------------------------------------------------------------------------
// Réglages for the training contracts (C8 / C12): « Conformité » (identite.gerer) and « Tarifs hors
// forfait et contrat » (tarifs.gerer). Contract-completeness checks: they never change
// SchoolIdentity.complete (quotes and invoices keep working).

/** Representative, approval validity, RC insurance, financial guarantee, mediator; `missing` lists what the contracts still need. */
export async function getSchoolCompliance(): Promise<SchoolCompliance> {
  const { tenant, now } = await readContext("identite.gerer");
  return settings.readSchoolCompliance(tenant, now);
}

/** Empty fields allowed (listed in `missing`). Code "invalide" (fieldErrors keyed like SchoolComplianceInput). */
export async function updateSchoolCompliance(input: SchoolComplianceInput): Promise<ActionResult<{ compliance: SchoolCompliance }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "identite.gerer")) return forbidden("identite.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return settings.writeSchoolCompliance(tenant, user, input, now);
}

/** Unit prices outside the package (heure de conduite, heure d'évaluation, accompagnement à l'examen) and the contract's default duration. */
export async function getContractDefaults(): Promise<ContractDefaults> {
  const { tenant, now } = await readContext("tarifs.gerer");
  return settings.readContractDefaults(tenant, now);
}

/** Code "invalide" (fieldErrors "unitPrices.<kind>", "durationMonths"). New contracts copy them; existing ones keep theirs. */
export async function updateContractDefaults(input: ContractDefaultsInput): Promise<ActionResult<{ defaults: ContractDefaults }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "tarifs.gerer")) return forbidden("tarifs.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return settings.writeContractDefaults(tenant, user, input, now);
}

/**
 * « Débloquer l'élève » despite the payment control (C13), or « Retirer le déblocage ». Right
 * "regles.gerer" (the gérant by default). Codes "introuvable", "deblocage_desactive" (the school's
 * rules do not allow it), "interdit", "lecture_seule", "suspendu".
 */
export async function setStudentBookingUnblock(studentId: string, unblocked: boolean): Promise<ActionResult<{ control: StudentBookingControl }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "regles.gerer")) return forbidden("regles.gerer");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return store.writeBookingUnblock(tenant, user, studentId, unblocked, now);
}

export async function getLessonReplacements(lessonId: string, input: UnavailabilityRuleInput) {
  const { user, tenant, now } = await context();
  if (!can(user, "planning.modifier")) return forbidden("planning.modifier");
  return lessonReplacement.readLessonReplacements(tenant, lessonId, input, now);
}

export async function replaceLessonResource(lessonId: string, input: UnavailabilityRuleInput, optionId: string) {
  const { user, tenant, now } = await context();
  if (!can(user, "planning.modifier")) return forbidden("planning.modifier");
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return lessonReplacement.writeLessonReplacement(tenant, user, lessonId, input, optionId, now);
}
