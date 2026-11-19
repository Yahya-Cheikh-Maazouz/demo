// Mock of the backend for the school's settings: tariffs and packages, rules, team and rights,
// subscription to the platform, and the audit log of these sensitive changes.
// Rights are checked by src/lib/api/gestion.ts; this file validates the data like the API will.
// Every successful write adds an audit entry (logAudit in store.ts) describing the change in
// French, e.g. "Tarif horaire : 60 € → 62 €", "Lucie Bernard : droit « Valider la caisse » ouvert".

import { formatCurrency, formatHours } from "@/lib/format";
import type {
  ActionResult,
  AuditEntry,
  BookingRules,
  HourPack,
  HourPackInput,
  PackageOffer,
  PackageOfferInput,
  Permission,
  PricingSettings,
  SchoolRules,
  Subscription,
  TeamMember,
  TeamMemberInput,
  User,
} from "@/lib/types";
import * as platform from "./platform";
import { fullName, logAudit, tenantState } from "./store";

// ---------------------------------------------------------------------------
// Tariffs and packages

export function readPricing(tenantSlug: string, now: Date): PricingSettings {
  void tenantSlug;
  void now;
  throw new Error("Not implemented");
}

/** Amounts in euros, > 0 and ≤ 500 for the hourly rate, ≥ 0 and ≤ 1000 for the fee (code "invalide" + fieldErrors). */
export function writeRates(
  tenantSlug: string,
  actor: User,
  input: { hourlyRate: number; registrationFee: number },
  now: Date,
): ActionResult<{ pricing: PricingSettings }> {
  void tenantSlug;
  void actor;
  void input;
  void now;
  throw new Error("Not implemented");
}

/**
 * Creates (no id) or updates a package. Name unique in the school, 1–100 hours, price > 0.
 * Students already enrolled keep the package as it was when they enrolled.
 */
export function writePackageOffer(
  tenantSlug: string,
  actor: User,
  input: PackageOfferInput,
  now: Date,
): ActionResult<{ offer: PackageOffer }> {
  void tenantSlug;
  void actor;
  void input;
  void now;
  throw new Error("Not implemented");
}

/** At least one package must stay active (code "dernier_forfait"). */
export function writePackageOfferActive(
  tenantSlug: string,
  actor: User,
  offerId: string,
  active: boolean,
  now: Date,
): ActionResult<{ offer: PackageOffer }> {
  void tenantSlug;
  void actor;
  void offerId;
  void active;
  void now;
  throw new Error("Not implemented");
}

/** Creates or updates an hour pack sold online. At most one highlighted pack (highlighting one clears the others). */
export function writeHourPack(tenantSlug: string, actor: User, input: HourPackInput, now: Date): ActionResult<{ pack: HourPack }> {
  void tenantSlug;
  void actor;
  void input;
  void now;
  throw new Error("Not implemented");
}

export function writeDeleteHourPack(tenantSlug: string, actor: User, packId: string, now: Date): ActionResult {
  void tenantSlug;
  void actor;
  void packId;
  void now;
  throw new Error("Not implemented");
}

// ---------------------------------------------------------------------------
// Rules

export function readRules(tenantSlug: string, now: Date): SchoolRules {
  return structuredClone(tenantState(tenantSlug, now).settings.rules);
}

const yesNo = (value: boolean) => (value ? "oui" : "non");
const LATE_POLICY_LABELS: Record<BookingRules["lateCancellationPolicy"], string> = {
  blocage: "bloquée (contacter l'agence)",
  justificatif: "possible avec un justificatif",
};
const isWhole = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
/** A number of hours in half-hour steps. */
const isHalfHours = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max && Number.isInteger(value * 2);

/** One French sentence per changed rule, for the audit journal. */
const RULE_SENTENCES: Array<(before: SchoolRules, after: SchoolRules) => string | null> = [
  (a, b) => (a.booking.minNoticeHours !== b.booking.minNoticeHours ? `Délai minimum de réservation : ${a.booking.minNoticeHours} h → ${b.booking.minNoticeHours} h` : null),
  (a, b) =>
    a.booking.freeCancellationHours !== b.booking.freeCancellationHours
      ? `Délai d'annulation gratuite : ${a.booking.freeCancellationHours} h → ${b.booking.freeCancellationHours} h`
      : null,
  (a, b) => (a.booking.maxLessonsPerWeek !== b.booking.maxLessonsPerWeek ? `Rendez-vous par semaine : ${a.booking.maxLessonsPerWeek} → ${b.booking.maxLessonsPerWeek}` : null),
  (a, b) =>
    a.booking.maxHoursPerWeek !== b.booking.maxHoursPerWeek
      ? `Heures par semaine : ${formatHours(a.booking.maxHoursPerWeek)} → ${formatHours(b.booking.maxHoursPerWeek)}`
      : null,
  (a, b) =>
    a.booking.lateCancellationCharged !== b.booking.lateCancellationCharged
      ? `Annulation tardive par l'agence décomptée : ${yesNo(a.booking.lateCancellationCharged)} → ${yesNo(b.booking.lateCancellationCharged)}`
      : null,
  (a, b) =>
    a.booking.restrictedToReferent !== b.booking.restrictedToReferent
      ? `Réservation limitée au moniteur référent : ${yesNo(a.booking.restrictedToReferent)} → ${yesNo(b.booking.restrictedToReferent)}`
      : null,
  (a, b) =>
    a.booking.requireInstructorConfirmation !== b.booking.requireInstructorConfirmation
      ? `Confirmation du moniteur pour les réservations : ${yesNo(a.booking.requireInstructorConfirmation)} → ${yesNo(b.booking.requireInstructorConfirmation)}`
      : null,
  (a, b) =>
    a.booking.lateCancellationPolicy !== b.booking.lateCancellationPolicy
      ? `Annulation tardive par l'élève : ${LATE_POLICY_LABELS[a.booking.lateCancellationPolicy]} → ${LATE_POLICY_LABELS[b.booking.lateCancellationPolicy]}`
      : null,
  (a, b) =>
    a.booking.requireValidatedEvaluation !== b.booking.requireValidatedEvaluation
      ? `Évaluation de départ validée exigée pour réserver : ${yesNo(a.booking.requireValidatedEvaluation)} → ${yesNo(b.booking.requireValidatedEvaluation)}`
      : null,
  (a, b) =>
    a.booking.requireTheoryExam !== b.booking.requireTheoryExam
      ? `Code obtenu exigé pour réserver la conduite : ${yesNo(a.booking.requireTheoryExam)} → ${yesNo(b.booking.requireTheoryExam)}`
      : null,
  (a, b) =>
    a.booking.codeUnregisterHours !== b.booking.codeUnregisterHours
      ? `Désinscription des cours de code : jusqu'à ${a.booking.codeUnregisterHours} h → ${b.booking.codeUnregisterHours} h avant la séance`
      : null,
  (a, b) =>
    a.lowBalanceThresholdHours !== b.lowBalanceThresholdHours
      ? `Seuil de solde bas : ${formatHours(a.lowBalanceThresholdHours)} → ${formatHours(b.lowBalanceThresholdHours)}`
      : null,
  (a, b) =>
    a.cashValidationThreshold !== b.cashValidationThreshold
      ? `Seuil de validation de la caisse : ${formatCurrency(a.cashValidationThreshold, { round: true })} → ${formatCurrency(b.cashValidationThreshold, { round: true })}`
      : null,
];

/**
 * Replaces the rules. Bounds: notice 0–168 h, free cancellation 0–168 h, 1–14 lessons and 1–40 h
 * a week, code unregistration 0–168 h, low balance 0–10 h, cash threshold 0–10 000 €. Code
 * "invalide" with fieldErrors keyed by dotted names ("booking.minNoticeHours",
 * "lowBalanceThresholdHours"…). New values apply to lessons booked from now on (the free
 * cancellation deadline of a lesson is frozen when it is booked). One audit entry per changed rule.
 */
export function writeRules(tenantSlug: string, actor: User, rules: SchoolRules, now: Date): ActionResult<{ rules: SchoolRules }> {
  const t = tenantState(tenantSlug, now);
  const booking: Partial<BookingRules> = rules?.booking ?? {};
  const fieldErrors: Record<string, string> = {};
  if (!isWhole(booking.minNoticeHours, 0, 168)) fieldErrors["booking.minNoticeHours"] = "Indiquez un délai entre 0 et 168 h (7 jours).";
  if (!isWhole(booking.freeCancellationHours, 0, 168)) {
    fieldErrors["booking.freeCancellationHours"] = "Indiquez un délai entre 0 et 168 h (7 jours).";
  }
  if (!isWhole(booking.maxLessonsPerWeek, 1, 14)) fieldErrors["booking.maxLessonsPerWeek"] = "Indiquez entre 1 et 14 rendez-vous par semaine.";
  if (!isHalfHours(booking.maxHoursPerWeek, 1, 40)) {
    fieldErrors["booking.maxHoursPerWeek"] = "Indiquez entre 1 et 40 h par semaine, par demi-heure.";
  }
  if (!isWhole(booking.codeUnregisterHours, 0, 168)) {
    fieldErrors["booking.codeUnregisterHours"] = "Indiquez un délai entre 0 et 168 h (7 jours).";
  }
  if (booking.lateCancellationPolicy !== "blocage" && booking.lateCancellationPolicy !== "justificatif") {
    fieldErrors["booking.lateCancellationPolicy"] = "Choisissez ce que l'élève peut faire après le délai d'annulation.";
  }
  for (const key of [
    "lateCancellationCharged",
    "restrictedToReferent",
    "requireInstructorConfirmation",
    "requireValidatedEvaluation",
    "requireTheoryExam",
  ] as const) {
    if (typeof booking[key] !== "boolean") fieldErrors[`booking.${key}`] = "Choisissez oui ou non.";
  }
  if (!isHalfHours(rules?.lowBalanceThresholdHours, 0, 10)) {
    fieldErrors.lowBalanceThresholdHours = "Indiquez un seuil entre 0 et 10 h, par demi-heure.";
  }
  const cash = rules?.cashValidationThreshold;
  if (typeof cash !== "number" || !Number.isFinite(cash) || cash < 0 || cash > 10_000) {
    fieldErrors.cashValidationThreshold = "Indiquez un montant entre 0 et 10 000 €.";
  }
  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, code: "invalide", error: "Vérifiez les champs signalés.", fieldErrors };
  }

  // Only the known fields are kept (the input is validated above).
  const next: SchoolRules = {
    booking: {
      minNoticeHours: booking.minNoticeHours!,
      freeCancellationHours: booking.freeCancellationHours!,
      maxLessonsPerWeek: booking.maxLessonsPerWeek!,
      maxHoursPerWeek: booking.maxHoursPerWeek!,
      lateCancellationCharged: booking.lateCancellationCharged!,
      restrictedToReferent: booking.restrictedToReferent!,
      requireInstructorConfirmation: booking.requireInstructorConfirmation!,
      lateCancellationPolicy: booking.lateCancellationPolicy!,
      requireValidatedEvaluation: booking.requireValidatedEvaluation!,
      requireTheoryExam: booking.requireTheoryExam!,
      codeUnregisterHours: booking.codeUnregisterHours!,
    },
    lowBalanceThresholdHours: rules.lowBalanceThresholdHours,
    cashValidationThreshold: Math.round(rules.cashValidationThreshold * 100) / 100,
  };
  const before = t.settings.rules;
  const actorName = fullName(actor);
  for (const sentence of RULE_SENTENCES) {
    const summary = sentence(before, next);
    if (summary) logAudit(t, actorName, "regles", summary, now);
  }
  t.settings.rules = next;
  return { ok: true, data: { rules: structuredClone(next) } };
}

/** Entries of these categories, newest first, at most 50. */
export function readAuditLog(tenantSlug: string, categories: AuditEntry["category"][], now: Date): AuditEntry[] {
  return tenantState(tenantSlug, now)
    .audit.filter((entry) => categories.includes(entry.category))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 50);
}

// ---------------------------------------------------------------------------
// Team and rights

/** Gérants first, then assistantes, then instructors; deactivated people last. */
export function readTeam(tenantSlug: string, actor: User, now: Date): TeamMember[] {
  void tenantSlug;
  void actor;
  void now;
  throw new Error("Not implemented");
}

/**
 * Invites an assistante or an instructor (status "invitation", e-mail sent by the API). E-mail
 * unique among the team; instructors count in the plan's quota (code "quota_atteint").
 */
export function writeInviteMember(
  tenantSlug: string,
  actor: User,
  input: TeamMemberInput,
  now: Date,
): ActionResult<{ member: TeamMember }> {
  void tenantSlug;
  void actor;
  void input;
  void now;
  throw new Error("Not implemented");
}

/**
 * Sets the effective rights and the office of a person: stored as overrides of the role defaults
 * (granted / revoked), so the person's next request already uses them. Refused for oneself and
 * for gérants (code "interdit").
 */
export function writeMemberAccess(
  tenantSlug: string,
  actor: User,
  memberId: string,
  access: { permissions: Permission[]; office: string | null },
  now: Date,
): ActionResult<{ member: TeamMember }> {
  void tenantSlug;
  void actor;
  void memberId;
  void access;
  void now;
  throw new Error("Not implemented");
}

/**
 * Deactivates (their session stops at once, nothing is deleted) or reactivates a person.
 * Refused for oneself and for gérants; reactivating an instructor counts in the quota.
 */
export function writeMemberStatus(
  tenantSlug: string,
  actor: User,
  memberId: string,
  status: "actif" | "desactive",
  now: Date,
): ActionResult<{ member: TeamMember }> {
  void tenantSlug;
  void actor;
  void memberId;
  void status;
  void now;
  throw new Error("Not implemented");
}

/** Sends the invitation again (status "invitation" only). */
export function writeResendInvitation(tenantSlug: string, actor: User, memberId: string, now: Date): ActionResult {
  void tenantSlug;
  void actor;
  void memberId;
  void now;
  throw new Error("Not implemented");
}

// ---------------------------------------------------------------------------
// Subscription

export function readSubscription(tenantSlug: string, now: Date): Subscription {
  return platform.readGerantSubscription(tenantSlug, now);
}

/**
 * Changes the plan at once (the real API goes through Stripe Billing). A smaller plan is refused
 * while the usage exceeds one of its limits (code "quota_depasse", the error names the limits).
 */
export function writeChangePlan(tenantSlug: string, actor: User, planId: string, now: Date): ActionResult<{ subscription: Subscription }> {
  // The plan is the school's subscription to the platform: platform.ts holds it (and its journal).
  return platform.writeGerantPlan(actor, tenantSlug, planId, now);
}

// ---------------------------------------------------------------------------
// Legal identity (printed on the documents), logo, labels and formula catalogue

export * from "./school-identity";
