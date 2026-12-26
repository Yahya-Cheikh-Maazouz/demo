// Mock of the backend for the school's settings: tariffs and packages, rules, team and rights,
// subscription to the platform, and the audit log of these sensitive changes.
// Rights are checked by src/lib/api/gestion.ts; this file validates the data like the API will.
// Every successful write adds an audit entry (logAudit in store.ts) describing the change in
// French, e.g. "Tarif horaire : 60 € → 62 €", "Lucie Bernard : droit « Valider la caisse » ouvert".

import { PAYMENT_CONTROL_LABELS } from "@/lib/contract-rules";
import { formatCurrency, formatHours } from "@/lib/format";
import type {
  ActionResult,
  AuditEntry,
  BookingRules,
  HourPack,
  HourPackInput,
  MeetingPlace,
  MeetingPlaceInput,
  PackageOffer,
  PackageOfferInput,
  PaymentControlRules,
  Permission,
  PlanningRoleMatrix,
  PlanningRoleMatrixInput,
  PricingSettings,
  SchoolRules,
  SchoolRulesInput,
  Subscription,
  TeamMember,
  TeamMemberInput,
  User,
} from "@/lib/types";
import * as platform from "./platform";
import { CONFIGURABLE_PLANNING_PERMISSIONS, ROLE_RIGHT_GROUPS } from "@/lib/permissions";
import { readReminderRules } from "./relances";
import { effectivePermissions, fullName, logAudit, nextId, officeMeetingPoint, roleDefaults, tenantState } from "./store";
import { ROLE_PERMISSIONS, USERS } from "./data";
import { relabelRulePlaces } from "./unavailability";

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
  const t = tenantState(tenantSlug, now);
  return structuredClone({ ...t.settings.rules, reminders: readReminderRules(t) });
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
    (a.booking.maxDrivingHoursPerDay ?? 2) !== (b.booking.maxDrivingHoursPerDay ?? 2)
      ? `Plafond de conduite par élève et par jour : ${formatHours(a.booking.maxDrivingHoursPerDay ?? 2)} → ${formatHours(b.booking.maxDrivingHoursPerDay ?? 2)}`
      : null,
  (a, b) =>
    a.lowBalanceThresholdHours !== b.lowBalanceThresholdHours
      ? `Seuil de solde bas : ${formatHours(a.lowBalanceThresholdHours)} → ${formatHours(b.lowBalanceThresholdHours)}`
      : null,
  (a, b) =>
    a.cashValidationThreshold !== b.cashValidationThreshold
      ? `Seuil de validation de la caisse : ${formatCurrency(a.cashValidationThreshold, { round: true })} → ${formatCurrency(b.cashValidationThreshold, { round: true })}`
      : null,
  (a, b) =>
    a.paymentControl.mode !== b.paymentControl.mode
      ? `Contrôle des réservations : ${PAYMENT_CONTROL_LABELS[a.paymentControl.mode]} → ${PAYMENT_CONTROL_LABELS[b.paymentControl.mode]}`
      : null,
  (a, b) =>
    a.paymentControl.blockAtZeroWhenPaymentDue !== b.paymentControl.blockAtZeroWhenPaymentDue
      ? `Blocage à 0 h si un paiement reste dû : ${yesNo(a.paymentControl.blockAtZeroWhenPaymentDue)} → ${yesNo(b.paymentControl.blockAtZeroWhenPaymentDue)}`
      : null,
  (a, b) =>
    a.paymentControl.allowManualUnblock !== b.paymentControl.allowManualUnblock
      ? `Déblocage manuel par le gérant : ${yesNo(a.paymentControl.allowManualUnblock)} → ${yesNo(b.paymentControl.allowManualUnblock)}`
      : null,
];

const PAYMENT_CONTROL_MODES: PaymentControlRules["mode"][] = ["controle_paiements", "sans_blocage"];

/**
 * Replaces the rules. Bounds: notice 0–168 h, free cancellation 0–168 h, 1–14 lessons and 1–40 h
 * a week, code unregistration 0–168 h, low balance 0–10 h, cash threshold 0–10 000 €. Code
 * "invalide" with fieldErrors keyed by dotted names ("booking.minNoticeHours",
 * "lowBalanceThresholdHours", "paymentControl.mode"…). New values apply to lessons booked from now
 * on (the free cancellation deadline of a lesson is frozen when it is booked). `paymentControl`
 * omitted: unchanged. One audit entry per changed rule.
 */
export function writeRules(tenantSlug: string, actor: User, rules: SchoolRulesInput, now: Date): ActionResult<{ rules: SchoolRules }> {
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
  if (booking.maxDrivingHoursPerDay !== undefined && !isHalfHours(booking.maxDrivingHoursPerDay, 1, 8)) {
    fieldErrors["booking.maxDrivingHoursPerDay"] = "Indiquez entre 1 et 8 h de conduite par jour, par demi-heure.";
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
  const control = rules?.paymentControl ?? t.settings.rules.paymentControl;
  if (!PAYMENT_CONTROL_MODES.includes(control?.mode)) fieldErrors["paymentControl.mode"] = "Choisissez le contrôle des réservations.";
  if (typeof control?.blockAtZeroWhenPaymentDue !== "boolean") fieldErrors["paymentControl.blockAtZeroWhenPaymentDue"] = "Choisissez oui ou non.";
  if (typeof control?.allowManualUnblock !== "boolean") fieldErrors["paymentControl.allowManualUnblock"] = "Choisissez oui ou non.";
  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, code: "invalide", error: "Vérifiez les champs signalés.", fieldErrors };
  }

  // Only the known fields are kept (the input is validated above).
  const next: SchoolRules = {
    // Their own page writes them (relances.ts): this form never changes them.
    reminders: t.settings.rules.reminders,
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
      // Omitted by the rules form: unchanged (2 h when never set).
      maxDrivingHoursPerDay: booking.maxDrivingHoursPerDay ?? t.settings.rules.booking.maxDrivingHoursPerDay ?? 2,
    },
    lowBalanceThresholdHours: rules.lowBalanceThresholdHours,
    cashValidationThreshold: Math.round(rules.cashValidationThreshold * 100) / 100,
    paymentControl: {
      mode: control.mode,
      blockAtZeroWhenPaymentDue: control.blockAtZeroWhenPaymentDue,
      allowManualUnblock: control.allowManualUnblock,
    },
  };
  const before = t.settings.rules;
  const actorName = fullName(actor);
  for (const sentence of RULE_SENTENCES) {
    const summary = sentence(before, next);
    if (summary) logAudit(t, actorName, "regles", summary, now);
  }
  if (before.lowBalanceThresholdHours !== next.lowBalanceThresholdHours) {
    for (const student of t.students.values()) delete student.lowBalanceNotified;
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

/** Gérants first, then assistantes, Comptables and instructors; deactivated people last. */
export function readTeam(tenantSlug: string, actor: User, now: Date): TeamMember[] {
  const t = tenantState(tenantSlug, now);
  const order: Record<TeamMember["role"], number> = { gerant: 0, assistante: 1, comptable: 2, moniteur: 3 };
  return [...t.team.values()]
    .map((member): TeamMember => {
      const rolePermissions = roleDefaults(member.role, t.settings.rolePermissions);
      return {
        id: member.id,
        firstName: member.firstName,
        lastName: member.lastName,
        email: member.email,
        role: member.role,
        status: member.status,
        twoFactorEnabled: member.twoFactorEnabled,
        office: member.office,
        offices: [...(member.offices ?? [])],
        cabinet: member.cabinet ?? null,
        permissions: effectivePermissions(member.role, member.granted, member.revoked, t.settings.rolePermissions),
        rolePermissions,
        editable: member.role !== "gerant" && actor.id !== member.id,
        lastActiveAt: member.lastActiveAt,
        invitedAt: member.invitedAt,
      };
    })
    .sort((a, b) => Number(a.status === "desactive") - Number(b.status === "desactive") || order[a.role] - order[b.role] || a.lastName.localeCompare(b.lastName, "fr"));
}

/**
 * Creates a named accountant invitation in the local mock. Production account provisioning is disabled.
 */
export function writeInviteMember(
  tenantSlug: string,
  actor: User,
  input: TeamMemberInput,
  now: Date,
): ActionResult<{ member: TeamMember }> {
  const t = tenantState(tenantSlug, now);
  const firstName = input?.firstName?.trim();
  const lastName = input?.lastName?.trim();
  const email = input?.email?.trim().toLowerCase();
  if (!firstName || firstName.length > 60 || !lastName || lastName.length > 60 || !email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, code: "invalide", error: "Vérifiez le nom, le prénom et l’adresse e-mail." };
  }
  if (input.role !== "comptable") return { ok: false, code: "indisponible", error: "Cette invitation locale est réservée aux accès Comptable." };
  if (USERS.some((user) => user.tenantSlug === tenantSlug && user.email.toLowerCase() === email) || [...t.team.values()].some((member) => member.email.toLowerCase() === email)) {
    return { ok: false, code: "doublon", error: "Cette adresse e-mail est déjà utilisée dans l’équipe.", fieldErrors: { email: "Adresse déjà utilisée." } };
  }
  const offices = [...new Set((input.offices ?? (input.office ? [input.office] : [])).filter((office): office is string => typeof office === "string"))];
  if (offices.some((office) => !t.settings.offices.includes(office))) return { ok: false, code: "invalide", error: "Une agence sélectionnée n’existe pas dans cette auto-école." };
  if (input.role === "comptable" && process.env.NODE_ENV === "production") {
    return { ok: false, code: "indisponible", error: "La création des comptes Comptable attend le service d’invitation sécurisé." };
  }
  const id = nextId(t, input.role === "comptable" ? "comptable" : "membre");
  const member: import("./store").MemberRecord = {
    id,
    firstName,
    lastName,
    email,
    role: input.role,
    status: "invitation",
    twoFactorEnabled: false,
    office: input.role === "comptable" ? (offices.length === 1 ? offices[0] : null) : input.office,
    offices: input.role === "comptable" ? offices : [],
    cabinet: input.role === "comptable" ? (input.cabinet?.trim().slice(0, 120) || null) : null,
    granted: [],
    revoked: [],
    lastActiveAt: null,
    invitedAt: now.toISOString(),
  };
  t.team.set(id, member);
  if (process.env.NODE_ENV !== "production") {
    USERS.push({ id, tenantSlug, role: input.role, firstName, lastName, email, twoFactorEnabled: false, password: "demo1234" });
  }
  logAudit(t, fullName(actor), "equipe", `Accès ${input.role === "comptable" ? "Comptable" : input.role === "assistante" ? "Assistante" : "Moniteur"} créé pour ${firstName} ${lastName}${offices.length ? ` · ${offices.join(", ")}` : " · sans agence autorisée"}`, now);
  const created = readTeam(tenantSlug, actor, now).find((row) => row.id === id)!;
  return { ok: true, data: { member: created } };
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
  access: { permissions: Permission[]; office: string | null; offices?: string[] },
  now: Date,
): ActionResult<{ member: TeamMember }> {
  const t = tenantState(tenantSlug, now);
  const member = t.team.get(memberId);
  if (!member || member.role !== "comptable" || member.id === actor.id) return { ok: false, code: "interdit", error: "Cette action concerne uniquement un accès Comptable que vous êtes autorisé à gérer." };
  const valid = new Set(Object.values(ROLE_PERMISSIONS).flat());
  if (!Array.isArray(access?.permissions) || access.permissions.some((permission) => !valid.has(permission))) return { ok: false, code: "invalide", error: "La liste des permissions est invalide." };
  const roleBase = roleDefaults(member.role, t.settings.rolePermissions);
  const permitted = member.role === "comptable" ? new Set(["comptabilite.voir", "comptabilite.exporter"]) : valid;
  if (access.permissions.some((permission) => !permitted.has(permission))) return { ok: false, code: "invalide", error: "Ce rôle ne peut pas recevoir cette permission." };
  const offices = [...new Set((access.offices ?? (access.office ? [access.office] : [])).filter((office): office is string => typeof office === "string"))];
  if (offices.some((office) => !t.settings.offices.includes(office))) return { ok: false, code: "invalide", error: "Une agence sélectionnée n’existe pas dans cette auto-école." };
  const next = [...new Set(access.permissions)];
  member.granted = next.filter((permission) => !roleBase.includes(permission));
  member.revoked = roleBase.filter((permission) => !next.includes(permission));
  if (member.role === "comptable") {
    member.offices = offices;
    member.office = offices.length === 1 ? offices[0] : null;
  } else {
    member.office = access.office;
  }
  const actorName = fullName(actor);
  logAudit(t, actorName, "equipe", `${fullName(member)} : accès Comptable ${member.role === "comptable" ? `agences ${offices.length ? offices.join(", ") : "aucune"}, export ${next.includes("comptabilite.exporter") ? "autorisé" : "désactivé"}` : "mis à jour"}`, now);
  return { ok: true, data: { member: readTeam(tenantSlug, actor, now).find((row) => row.id === memberId)! } };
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
  const t = tenantState(tenantSlug, now);
  const member = t.team.get(memberId);
  if (!member || member.role !== "comptable" || member.id === actor.id) return { ok: false, code: "interdit", error: "Cette action concerne uniquement un accès Comptable que vous êtes autorisé à gérer." };
  member.status = status;
  logAudit(t, fullName(actor), "equipe", `${fullName(member)} : accès ${status === "desactive" ? "révoqué" : "réactivé"}`, now);
  return { ok: true, data: { member: readTeam(tenantSlug, actor, now).find((row) => row.id === memberId)! } };
}

/** Sends the invitation again (status "invitation" only). */
export function writeResendInvitation(tenantSlug: string, actor: User, memberId: string, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const member = t.team.get(memberId);
  if (!member || member.role !== "comptable" || member.status !== "invitation") return { ok: false, code: "introuvable", error: "Invitation Comptable introuvable." };
  member.invitedAt = now.toISOString();
  logAudit(t, fullName(actor), "equipe", `Invitation de ${fullName(member)} actualisée`, now);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Configurable rights per role (Réglages → Rôles et permissions): « Planning » (P2) and « Tableau de
// bord et finances » (finances.voir, impayes.voir, D20)

/** One row per configurable right, grouped (planning first), with the Gérant and Assistante columns of this school. */
export function readRolePermissions(tenantSlug: string, now: Date): PlanningRoleMatrix {
  const t = tenantState(tenantSlug, now);
  const roleRights = t.settings.rolePermissions;
  const gerant = roleDefaults("gerant", roleRights);
  const assistante = roleDefaults("assistante", roleRights);
  return {
    rows: ROLE_RIGHT_GROUPS.flatMap(({ group, rights }) =>
      rights.map((p) => ({ ...p, group, gerant: gerant.includes(p.key), assistante: assistante.includes(p.key) })),
    ),
    updatedBy: roleRights?.updatedBy ?? null,
    updatedAt: roleRights?.updatedAt ?? null,
  };
}

/**
 * « Enregistrer »: the configurable rights of each role, planning and dashboard money rights (the
 * other rights are not changed). The gérant always keeps « Consulter » and the right to come back
 * here is not part of it (equipe.gerer). Takes effect at once for everyone of the role (per-person
 * overrides still apply). One audit entry per change (category « equipe »). The message names the
 * groups changed (« Droits du planning enregistrés. » when only planning rights changed). Code "invalide".
 */
export function writeRolePermissions(
  tenantSlug: string,
  actor: User,
  input: PlanningRoleMatrixInput,
  now: Date,
): ActionResult<{ matrix: PlanningRoleMatrix; message: string }> {
  const t = tenantState(tenantSlug, now);
  const clean = (list: unknown): Permission[] | null =>
    Array.isArray(list) && list.every((p) => CONFIGURABLE_PLANNING_PERMISSIONS.includes(p as Permission))
      ? CONFIGURABLE_PLANNING_PERMISSIONS.filter((p) => list.includes(p))
      : null;
  const gerant = clean(input?.gerant);
  const assistante = clean(input?.assistante);
  if (!gerant || !assistante) return { ok: false, code: "invalide", error: "Cette liste de droits n'est pas valide." };
  if (!gerant.includes("planning.voir")) {
    return { ok: false, code: "invalide", error: "Le gérant garde toujours l'accès au planning.", fieldErrors: { "gerant.planning.voir": "Le gérant garde toujours l'accès au planning." } };
  }
  const before = readRolePermissions(tenantSlug, now);
  const actorName = fullName(actor);
  const changes: string[] = [];
  const groups = new Set<string>();
  for (const row of before.rows) {
    for (const [role, label, list] of [
      ["gerant", "Gérant", gerant],
      ["assistante", "Assistante", assistante],
    ] as const) {
      const had = row[role];
      const has = list.includes(row.key);
      if (had !== has) {
        changes.push(`${label} : droit « ${row.label} » ${has ? "ouvert" : "fermé"}`);
        groups.add(row.group);
      }
    }
  }
  if (changes.length === 0) return { ok: true, data: { matrix: before, message: "Aucun changement." } };
  t.settings.rolePermissions = { gerant, assistante, updatedBy: actorName, updatedAt: now.toISOString() };
  for (const change of changes) logAudit(t, actorName, "equipe", change, now);
  const message = !groups.has("finances")
    ? "Droits du planning enregistrés."
    : !groups.has("planning")
      ? "Droits du tableau de bord enregistrés."
      : "Droits du planning et du tableau de bord enregistrés.";
  return { ok: true, data: { matrix: readRolePermissions(tenantSlug, now), message } };
}

// ---------------------------------------------------------------------------
// Meeting places (Réglages → Lieux de rendez-vous): the frequent departures besides the agency

const PLACE_LABEL_MAX = 80;
const PLACE_ADDRESS_MAX = 160;
const PLACES_MAX = 30;

/** The school's saved places (the agencies, always the default place, are not part of it). */
export function readMeetingPlaces(tenantSlug: string, now: Date): MeetingPlace[] {
  return structuredClone(tenantState(tenantSlug, now).settings.meetingPlaces ?? []);
}

/**
 * Replaces the list (a place without `id` is new; a missing one is removed — past lessons keep
 * their place as text). A renamed place keeps working: the lessons to come and the unavailability
 * rules' « Lieu autorisé » follow the new label; a removed one leaves the rules (relabelRulePlaces,
 * logged). Labels unique (and not an agency's), 80 characters; address optional. One audit entry
 * per change (category « regles »). Code "invalide" with fieldErrors "places.<i>.label".
 */
export function writeMeetingPlaces(
  tenantSlug: string,
  actor: User,
  input: MeetingPlaceInput[],
  now: Date,
): ActionResult<{ places: MeetingPlace[]; message: string }> {
  const t = tenantState(tenantSlug, now);
  if (!Array.isArray(input) || input.length > PLACES_MAX) {
    return { ok: false, code: "invalide", error: `Enregistrez ${PLACES_MAX} lieux au plus.` };
  }
  const fieldErrors: Record<string, string> = {};
  const agencies = new Set(t.settings.offices.map((o) => officeMeetingPoint(t, o).toLowerCase()));
  const seen = new Set<string>();
  const before = t.settings.meetingPlaces ?? [];
  const next: MeetingPlace[] = input.map((p, i) => {
    const label = typeof p?.label === "string" ? p.label.replace(/\s+/g, " ").trim() : "";
    const address = typeof p?.address === "string" ? p.address.replace(/\s+/g, " ").trim() : "";
    const office = typeof p?.office === "string" && p.office ? p.office : null;
    if (!label) fieldErrors[`places.${i}.label`] = "Indiquez le nom du lieu.";
    else if (label.length > PLACE_LABEL_MAX) fieldErrors[`places.${i}.label`] = `Le nom fait ${PLACE_LABEL_MAX} caractères au plus.`;
    else if (seen.has(label.toLowerCase()) || agencies.has(label.toLowerCase())) fieldErrors[`places.${i}.label`] = "Ce lieu existe déjà.";
    seen.add(label.toLowerCase());
    if (address.length > PLACE_ADDRESS_MAX) fieldErrors[`places.${i}.address`] = `L'adresse fait ${PLACE_ADDRESS_MAX} caractères au plus.`;
    if (office !== null && !t.settings.offices.includes(office)) fieldErrors[`places.${i}.office`] = "Choisissez une agence de la liste.";
    const known = p?.id ? before.find((b) => b.id === p.id) : undefined;
    return { id: known?.id ?? "", label, address: address || null, office };
  });
  if (Object.keys(fieldErrors).length > 0) return { ok: false, code: "invalide", error: "Vérifiez les champs signalés.", fieldErrors };
  for (const place of next) if (!place.id) place.id = nextId(t, "lieu");
  const actorName = fullName(actor);
  for (const place of next) {
    const old = before.find((b) => b.id === place.id);
    if (!old) logAudit(t, actorName, "regles", `Lieu de rendez-vous ajouté : ${place.label}`, now);
    else if (old.label !== place.label || old.address !== place.address || old.office !== place.office) {
      logAudit(t, actorName, "regles", `Lieu de rendez-vous modifié : ${old.label}${old.label !== place.label ? ` → ${place.label}` : ""}`, now);
    }
  }
  for (const old of before) if (!next.some((p) => p.id === old.id)) logAudit(t, actorName, "regles", `Lieu de rendez-vous retiré : ${old.label}`, now);

  // Lessons and the rules' « Lieu autorisé » name a place by its label. A renamed place stays the
  // same place: carry the new label to the lessons to come (past ones keep their history) and to
  // the rules. A removed one leaves the rules (a label still used by another place is kept).
  const labels = new Set(next.map((p) => p.label));
  const relabel = new Map<string, string | null>();
  for (const old of before) {
    const place = next.find((p) => p.id === old.id);
    if (place && place.label !== old.label) relabel.set(old.label, place.label);
    else if (!place && !labels.has(old.label)) relabel.set(old.label, null);
  }
  if (relabel.size > 0) {
    const nowIso = now.toISOString();
    for (const lesson of t.lessons) {
      const to = relabel.get(lesson.meetingPoint);
      if (to && lesson.start > nowIso && lesson.status !== "annule" && lesson.status !== "effectue") lesson.meetingPoint = to;
    }
    relabelRulePlaces(t, relabel, actorName, now);
  }
  t.settings.meetingPlaces = next;
  return { ok: true, data: { places: structuredClone(next), message: "Lieux de rendez-vous enregistrés." } };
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
