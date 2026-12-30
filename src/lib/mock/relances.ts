// Mock of the backend for the reminders: the queue of the day (« Automatique »), the internal
// messages written one by one (« Manuel »), payments reported before being recorded, replies.
// Pages go through src/lib/api/relances.ts, never this file.
//
// Nothing leaves by itself: the queue only proposes. A step counts once someone confirmed the real
// transmission; drafts, openings, postponements and simulations never do.

import { dayKey, formatCurrency, formatDateShort, formatHours, formatMonthLong, formatTime } from "@/lib/format";
import { parisTime } from "@/lib/paris-time";
import {
  DELIVERY_LABELS,
  isEffectiveContact,
  isPieceRequest,
  MIN_GAP_DAYS,
  nextAllowedSlot,
  nextDaySlot,
  nextReminderStep,
  normalizeReminderRules,
  reminderGroupOf,
  reminderLabels,
  reminderReasons,
  reminderRulesErrors,
  reminderTones,
  renderReminder,
  stepLabel,
  addressesOf,
  type JournalEntry,
  type ManualReminderDraft,
  type NextStep,
  type PieceRequest,
  type ReminderDelay,
  type ReminderGroup,
  type ReminderPreparation,
  type ReminderQueueItem,
  type ReminderReason,
  type ReminderRecipient,
  type ReminderReply,
  type ReminderRhythm,
  type ReminderRules,
  type RemindersDay,
  type ReminderSimulation,
  type StudentFollowUp,
} from "@/lib/student-reminders";
import { acceptsChannel } from "@/lib/student-contact";
import { allPieces, CLAIM_CHANNEL_LABELS, claimContent, DEPOSIT_DAYS, publicPieceLabel, requestWording, type ClaimChannel } from "@/lib/student-dossier";
import type { ActionResult, Balance, BillingDocument } from "@/lib/types";
import { readAllBillingDocuments } from "./administratif";
import { readStudentContractSummary } from "./contracts";
import { DEFAULT_TENANT_SLUG } from "./data";
import { readDashboardOverdueInvoices } from "./dashboard";
import { readEvaluationStatus, readPaperEvaluation, readQuotableEvaluationAttempt } from "./evaluation";
import { linkedParentId, pushGuardianMessage } from "./parent-space";
import { ageAt, computeBalance, findTenantBySlug, findUserById, fullName, isActive, logAudit, nextId, tenantState, type StudentRecord, type TenantState } from "./store";
import { writeStaffMessageToStudent } from "./student-space";
import { normalizePhone } from "./validators";

// ---------------------------------------------------------------------------
// State

type Draft = {
  id: string;
  subject: string;
  body: string;
  delivery: "a_transmettre" | "ouvert" | "echec";
  by: string;
  at: string;
  /** What the message was written about: another amount or another list of documents makes it stale. */
  facts: string;
  error?: string;
  /** Direct sending in progress since: a second click must not send twice. */
  sendingAt?: string;
};

type Case = {
  studentId: string;
  group: ReminderGroup;
  openedAt: string;
  sent: Array<{ at: string; draftId: string }>;
  draft?: Draft;
  postponedUntil?: string;
  callDoneAt?: string;
  reportedPaid?: { by: string; at: string; amount: number; reference: string | null };
  stoppedAt?: string;
};

type InboundReply = { id: string; studentId: string; from: string; at: string; subject: string; body: string };

/** Optional on TenantState: states saved before this module simply have none. */
export type RemindersState = {
  cases: Record<string, Case>;
  handled: Record<string, { at: string; by: string }>;
  inbound: InboundReply[];
  /** « Régler ma messagerie »: the school's Gmail address, used to open the right account. */
  mailAddress?: string;
};

const stateOf = (t: TenantState): RemindersState => (t.reminders ??= { cases: {}, handled: {}, inbound: [] });

const NOT_FOUND = { ok: false as const, code: "introuvable", error: "Cet élève n'est pas disponible." };
const OUTDATED = { ok: false as const, code: "perimee", error: "Cette relance n'est plus d'actualité : le dossier a changé. Rechargez la page." };
const MANUAL_MODE = { ok: false as const, code: "mode_manuel", error: "Les relances automatiques sont suspendues." };

const euros = (amount: number) => formatCurrency(amount, { round: true });
const cents = (amount: number) => Math.round(amount * 100) / 100;
const later = (iso: string, days: number, hour: number) => parisTime(new Date(iso), days, hour);

export function readReminderRules(t: TenantState): ReminderRules {
  const saved = t.settings.rules.reminders;
  const rules = normalizeReminderRules(saved);
  // The demo school opens with the queue already running; the others start in manual mode.
  if (!saved) rules.enabled = t.slug === DEFAULT_TENANT_SLUG;
  if (saved !== rules) t.settings.rules.reminders = rules;
  return rules;
}

/** Hours left on the formula (« 8 / 20 h »), null without a formula in hours. */
export function hoursLeftOf(balance: Balance): number | null {
  const total = Math.max(balance.packageHours, balance.paidHours);
  return total > 0 ? Math.round((total - balance.consumedHours) * 100) / 100 : null;
}

// ---------------------------------------------------------------------------
// Reasons, read from the current file

type Motive = {
  reason: ReminderReason;
  /** « Impayé · 340 € », « 3 pièces manquantes ». */
  label: string;
  triggerAt: Date;
  /** What the message lists. */
  elements: string[];
  /** The documents it asks for, by id. */
  pieces?: string[];
  amount?: number;
  date?: string;
  hours?: number;
  reference?: string | null;
  /** Tells apart two instalments, or two quotes: each has its own calendar. */
  ref?: string;
  /** « Encaissement manuel »: listed for the staff, never sent by itself. */
  manual?: boolean;
};

type Facts = { t: TenantState; now: Date; overdue: Map<string, { amount: number; since: string; reference: string | null }>; quotes: Map<string, BillingDocument[]> };

function factsOf(t: TenantState, now: Date): Facts {
  const overdue: Facts["overdue"] = new Map();
  for (const item of readDashboardOverdueInvoices(t.slug, now)) {
    if (!item.studentId) continue;
    const known = overdue.get(item.studentId);
    overdue.set(item.studentId, {
      amount: cents((known?.amount ?? 0) + item.left),
      since: known && known.since < item.dueAt ? known.since : item.dueAt,
      reference: known?.reference ?? (item.kind === "facture" ? item.reference : null),
    });
  }
  const quotes: Facts["quotes"] = new Map();
  for (const doc of readAllBillingDocuments(t.slug, now)) {
    if (doc.kind !== "devis" || doc.status !== "a_signer" || doc.client.kind !== "eleve" || !doc.client.refId) continue;
    quotes.set(doc.client.refId, [...(quotes.get(doc.client.refId) ?? []), doc]);
  }
  return { t, now, overdue, quotes };
}

const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

/** Every reason of the file, whether its rule is active or not, highest priority first. */
function motivesOf({ t, now, overdue, quotes }: Facts, s: StudentRecord, rules: ReminderRules): Motive[] {
  const { id, enrolledAt } = s.profile;
  const { fromHour } = rules;
  const days = (reason: ReminderReason) => rules.rules[reason].days;
  const found: Motive[] = [];

  const debt = overdue.get(id);
  if (debt && debt.amount >= rules.minAmount) {
    found.push({
      reason: "impaye", label: `Impayé · ${euros(debt.amount)}`, elements: [`Paiement en retard de ${euros(debt.amount)}`],
      triggerAt: later(debt.since, days("impaye"), fromHour), amount: debt.amount, date: debt.since, reference: debt.reference,
      manual: s.installments.some((x) => x.manual && x.status !== "payee" && Date.parse(x.dueAt) <= now.getTime()),
    });
  }
  const instalment = s.installments
    .filter((x) => x.status === "a_venir" && Date.parse(x.dueAt) > now.getTime())
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt))[0];
  if (instalment) {
    found.push({
      reason: "echeance", label: `Échéance à venir · ${euros(instalment.amount)}`, elements: [`Échéance de ${euros(instalment.amount)} le ${formatDateShort(instalment.dueAt)}`],
      triggerAt: later(instalment.dueAt, -days("echeance"), fromHour), amount: instalment.amount, date: instalment.dueAt, ref: instalment.id, manual: instalment.manual,
    });
  }

  const lessons = t.lessons.filter((l) => l.studentId === id);
  const lastDone = lessons.filter((l) => l.status === "effectue").reduce<string | null>((last, l) => (last && last > l.end ? last : l.end), null);
  const left = hoursLeftOf(computeBalance(t, id, now));
  if (left !== null && lastDone) {
    if (left <= 0) found.push({ reason: "epuise", label: "Forfait épuisé", elements: ["Forfait d'heures épuisé"], triggerAt: new Date(lastDone) });
    else if (left <= rules.maxHours) {
      found.push({ reason: "heures", label: `Forfait bientôt épuisé · ${formatHours(left)}`, elements: [`Forfait bientôt épuisé (${formatHours(left)})`], triggerAt: new Date(lastDone), hours: left });
    }
  }

  const documents = s.requiredDocuments.filter((d) => d.status === "manquant" || d.status === "refuse");
  if (documents.length > 0) {
    const since = documents.map((d) => d.checkedAt ?? d.requestedAt ?? enrolledAt).sort()[0];
    found.push({
      reason: "pieces", label: plural(documents.length, "pièce manquante", "pièces manquantes"),
      elements: documents.map((d) => (d.status === "refuse" ? `${publicPieceLabel(d)} (à corriger)` : publicPieceLabel(d))), pieces: documents.map((d) => d.id), triggerAt: later(since, days("pieces"), fromHour),
    });
  }
  if (!s.profile.neph) found.push({ reason: "neph", label: "NEPH manquant", elements: ["Numéro NEPH"], triggerAt: later(enrolledAt, days("neph"), fromHour) });
  const contract = readStudentContractSummary(t, id, now);
  if (contract.state === "a_signer") {
    found.push({ reason: "contrat", label: "Contrat à signer", elements: ["Contrat à signer"], triggerAt: later(contract.submittedAt ?? enrolledAt, days("contrat"), fromHour) });
  }
  if (contract.pendingAmendment?.status === "a_signer") {
    found.push({ reason: "avenant", label: "Avenant à signer", elements: ["Avenant à signer"], triggerAt: later(contract.pendingAmendment.submittedAt ?? enrolledAt, days("avenant"), fromHour) });
  }

  const evaluation = readEvaluationStatus(t.slug, id, now);
  if ((evaluation === "terminee" || evaluation === "signee") && !readPaperEvaluation(t.slug, id, now)) {
    const since = readQuotableEvaluationAttempt(t.slug, id, now) ?? enrolledAt;
    found.push({ reason: "evaluation", label: "Évaluation à finaliser", elements: ["Évaluation à finaliser"], triggerAt: later(since, days("evaluation"), fromHour) });
  }
  for (const quote of quotes.get(id) ?? []) {
    found.push({ reason: "devis", label: "Devis sans réponse", elements: [quote.number], triggerAt: later(quote.sentAt ?? quote.issuedAt, days("devis"), fromHour), ref: quote.number });
  }
  const upcoming = lessons.some((l) => isActive(l) && Date.parse(l.start) > now.getTime());
  if (!upcoming && lastDone && later(lastDone, days("inactivite"), 0) <= now) {
    found.push({ reason: "inactivite", label: "Élève inactif", elements: ["Aucune leçon récente ni prévue"], triggerAt: later(lastDone, days("inactivite"), fromHour) });
  }
  return found.sort((a, b) => reminderReasons.indexOf(a.reason) - reminderReasons.indexOf(b.reason));
}

// ---------------------------------------------------------------------------
// Recipients

/** Placeholder domains nobody reads (RFC 2606 and usual fillers). exemple.fr is where the demo people live. */
const FICTITIOUS = /@(example\.(com|org|net)|test\.\w+|[\w.-]+\.(invalid|test|local|example))$|^(sans-?e?mail|no-?e?mail|no-?reply|inconnu|aucun)@/i;

const TEST_ADDRESS = "Adresse e-mail fictive";
function emailProblem(email: string | null | undefined): string | null {
  if (!email?.trim()) return "Adresse e-mail manquante";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return "Adresse e-mail invalide";
  return FICTITIOUS.test(email) ? TEST_ADDRESS : null;
}

const phoneProblem = (phone: string | null | undefined): string | null =>
  !phone?.trim() ? "Numéro de téléphone manquant" : normalizePhone(phone) ? null : "Numéro de téléphone invalide";

/**
 * Who receives the message. A minor's reminders go to the student and the legal guardian; what only
 * the guardian may sign (contract, avenant, quote) goes to the guardian alone. Someone who cannot
 * be reached stays in the list with the reason: never replaced silently, never counted as sent.
 * `byHand`: a person reviews and sends this message, so a test address is only pointed out.
 */
export function recipientsOf(t: TenantState, s: StudentRecord, reasons: ReminderReason[], channel: "interne" | ClaimChannel, now: Date, byHand = false): { recipients: ReminderRecipient[]; problem: string | null } {
  const { profile: p } = s;
  const refused = (c: ClaimChannel, label: string) => (acceptsChannel(p, c) ? null : `${label} par l’élève : canal à modifier dans sa fiche`);
  const reach = (x: { email: string; phone: string }): Pick<ReminderRecipient, "address" | "problem" | "test"> => {
    if (channel === "sms") return { address: x.phone || null, problem: phoneProblem(x.phone) };
    const problem = emailProblem(x.email);
    return byHand && problem === TEST_ADDRESS ? { address: x.email, problem: null, test: true } : { address: x.email || null, problem };
  };
  const student: ReminderRecipient = {
    role: "eleve", name: fullName(p),
    ...(channel === "interne" ? { address: null, problem: p.email ? null : "Compte élève non relié : adresse e-mail manquante" } : reach(p)),
  };
  // Their own choice, not their guardian's. A message inside the student's space is not a push notification: never refused.
  if (channel !== "interne") student.problem ??= channel === "sms" ? refused("sms", "SMS refusé") : refused("email", "E-mail refusé");
  if (!/^\d{4}-\d{2}-\d{2}/.test(p.birthDate ?? "")) return { recipients: [], problem: "Date de naissance à renseigner : elle détermine les destinataires." };
  let recipients = [student];
  if (ageAt(p.birthDate, now) < 18) {
    const g = p.legalGuardian;
    const guardian: ReminderRecipient = {
      role: "representant_legal", name: g?.name || "Représentant légal",
      ...(!g ? { address: null, problem: "Représentant légal à renseigner" } : channel === "interne" ? { address: null, problem: linkedParentId(t.slug, s, now) ? null : "Compte parent non relié" } : reach(g)),
    };
    const guardianOnly = reasons.length > 0 && reasons.every((r) => r === "contrat" || r === "avenant" || r === "devis");
    const sameAddress = guardian.address !== null && guardian.address.toLowerCase() === student.address?.toLowerCase();
    recipients = guardianOnly || sameAddress ? [guardian] : [student, guardian];
  }
  return { recipients, problem: recipients.every((r) => r.problem) ? recipients.map((r) => r.problem).join(" · ") : null };
}

// ---------------------------------------------------------------------------
// The day's plan (reads only: also used by « Tester sans envoyer »)

type Scenario = {
  caseId: string;
  s: StudentRecord;
  group: ReminderGroup;
  motives: Motive[];
  rhythm: ReminderRhythm;
  record: Case | null;
  step: NextStep | null;
  state: "a_envoyer" | "appel" | "decision" | "reportee" | "plus_tard" | "paiement_signale" | "terminee";
  problem: string | null;
};

const summaryOf = (x: Pick<Scenario, "motives">) => x.motives.map((m) => m.label).join(" + ");
const toneOf = (x: Pick<Scenario, "motives">) => reminderTones[x.motives[0].reason];
const actionOf = (x: Scenario) =>
  x.group === "evaluation" ? "Finaliser l'évaluation" : x.state === "decision" ? x.problem! : x.step ? stepLabel(x.step, x.rhythm) : "Séquence terminée";

export const lastContactOf = (s: StudentRecord): JournalEntry | null =>
  (s.journal ?? []).filter((e) => e.category === "Relance" && isEffectiveContact(e)).reduce<JournalEntry | null>((last, e) => (last && last.date > e.date ? last : e), null);

/** The student's scenarios, the one to do today first. `endOfDay`: end of the day being prepared. */
function scenariosOf(facts: Facts, s: StudentRecord, rules: ReminderRules, slot: Date): Scenario[] {
  const { t, now } = facts;
  if (s.profile.archived) return [];
  const byCase = new Map<string, Motive[]>();
  for (const motive of motivesOf(facts, s, rules)) {
    if (!rules.rules[motive.reason].active) continue;
    const key = [s.profile.id, reminderGroupOf(motive.reason), ...(motive.ref ? [motive.ref] : [])].join(":");
    byCase.set(key, [...(byCase.get(key) ?? []), motive]);
  }
  const endOfDay = parisTime(slot, 1, 0);
  const lastContact = lastContactOf(s);
  let emailToday = false;
  return [...byCase].map(([caseId, motives]): Scenario => {
    const group = reminderGroupOf(motives[0].reason);
    const lead = motives.reduce((first, m) => (m.triggerAt < first.triggerAt ? m : first));
    const { rhythm } = rules.rules[lead.reason];
    const saved = t.reminders?.cases[caseId];
    const record = saved && !saved.stoppedAt ? saved : null;
    const postponedUntil = record?.postponedUntil ? new Date(record.postponedUntil) : null;
    const step = nextReminderStep(rules, rhythm, {
      triggerAt: lead.triggerAt, sentAt: record?.sent.map((x) => new Date(x.at)) ?? [], postponedUntil,
      // The evaluation is a task of the office: no message, so no minimum gap.
      lastAnySentAt: lastContact && group !== "evaluation" ? new Date(lastContact.date) : null, callDone: Boolean(record?.callDoneAt),
    });
    const base = { caseId, s, group, motives, rhythm, record, step, problem: null };
    if (record?.reportedPaid) return { ...base, state: "paiement_signale" };
    if (!step) return { ...base, state: "terminee" };
    if (step.at >= endOfDay) return { ...base, state: postponedUntil && step.at <= nextDaySlot(rules, slot) ? "reportee" : "plus_tard" };
    if (group === "evaluation") return { ...base, state: "decision", problem: "Évaluation" };
    // A minor's call goes to the guardian.
    if (step.kind === "appel" && !acceptsChannel(s.profile, "telephone") && ageAt(s.profile.birthDate, now) >= 18) return { ...base, state: "decision", problem: "Appel refusé par l’élève" };
    if (step.kind === "appel") return { ...base, state: "appel" };
    if (motives.some((m) => m.manual)) return { ...base, state: "decision", problem: "Encaissement manuel : à suivre avec l’élève" };
    if (emailToday) return { ...base, state: "reportee" };
    emailToday = true;
    const { problem } = recipientsOf(t, s, motives.map((m) => m.reason), "email", now);
    return { ...base, state: problem ? "decision" : "a_envoyer", problem };
  });
}

function planOf(t: TenantState, rules: ReminderRules, now: Date): { slot: Date; active: Scenario[]; paused: Scenario[] } {
  const facts = factsOf(t, now);
  const slot = nextAllowedSlot(rules, now);
  const students = [...t.students.values()].sort((a, b) => fullName(a.profile).localeCompare(fullName(b.profile), "fr"));
  const all = students.flatMap((s) => scenariosOf(facts, s, rules, slot));
  const priority = (x: Scenario) => reminderReasons.indexOf(x.motives[0].reason);
  all.sort((a, b) => priority(a) - priority(b));
  return { slot, active: all.filter((x) => !x.s.remindersPaused), paused: all.filter((x) => x.s.remindersPaused) };
}

/** « demain », « lundi 28 déc. »… */
function whenLabel(at: Date, now: Date): string {
  const iso = at.toISOString();
  if (dayKey(iso) === dayKey(now.toISOString())) return "aujourd'hui";
  if (dayKey(iso) === dayKey(parisTime(now, 1, 12).toISOString())) return "demain";
  return `le ${formatDateShort(iso)}`;
}

/**
 * Brings the open scenarios in line with the files: a reason that is gone ends its scenario, a
 * payment recorded since it was reported clears the wait (the rest due goes back in the queue).
 */
function reconcile(t: TenantState, rules: ReminderRules, now: Date): ReturnType<typeof planOf> {
  const state = stateOf(t);
  const nowIso = now.toISOString();
  let plan = planOf(t, rules, now);
  const current = new Map([...plan.active, ...plan.paused].map((x) => [x.caseId, x]));
  let replan = false;
  for (const [caseId, record] of Object.entries(state.cases)) {
    if (record.stoppedAt) continue;
    const scenario = current.get(caseId);
    if (!scenario) {
      record.stoppedAt = nowIso;
      const s = t.students.get(record.studentId);
      if (s && (record.sent.length > 0 || record.draft || record.reportedPaid)) {
        journalOf(s).unshift({
          id: nextId(t, "relance"), date: nowIso, category: "Relance", origin: "automatique", label: "Relance arrêtée", channel: "AutoZen", author: "AutoZen",
          result: "Arrêtée", message: s.profile.archived ? "Le dossier est archivé." : "Le motif n'est plus présent dans le dossier.",
        });
      }
      if (record.draft) dropDraft(s, record);
      delete record.reportedPaid;
      continue;
    }
    if (record.reportedPaid && (scenario.motives[0].amount ?? 0) < record.reportedPaid.amount) {
      delete record.reportedPaid;
      replan = true;
    }
    if (record.draft && record.draft.delivery !== "ouvert" && record.draft.facts !== summaryOf(scenario)) {
      dropDraft(t.students.get(record.studentId), record);
      replan = true;
    }
  }
  if (rules.enabled) {
    for (const x of plan.active) {
      if (x.record || x.state === "plus_tard" || x.state === "terminee") continue;
      state.cases[x.caseId] = x.record = { studentId: x.s.profile.id, group: x.group, openedAt: nowIso, sent: [] };
    }
  }
  if (replan) plan = planOf(t, rules, now);
  return plan;
}

const journalOf = (s: StudentRecord): JournalEntry[] => (s.journal ??= []);

/** A stale draft never left: it goes away with its journal line. Opened with a deposit link, it may have: the link stays. */
function dropDraft(s: StudentRecord | undefined, record: Case): void {
  if (s?.journal) s.journal = s.journal.filter((e) => e.id !== record.draft!.id || isEffectiveContact(e) || (e.delivery === "ouvert" && e.request?.deposit));
  delete record.draft;
}

// ---------------------------------------------------------------------------
// Reads

function repliesOf(t: TenantState): ReminderReply[] {
  const { handled, inbound } = stateOf(t);
  const replies: ReminderReply[] = [];
  const reminderBefore = (s: StudentRecord, at: string, internal: boolean) =>
    (s.journal ?? [])
      .filter((e) => e.category === "Relance" && isEffectiveContact(e) && e.date <= at && (e.channel === "Messagerie interne") === internal)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
  const describe = (e: JournalEntry) => `${e.label} · ${formatDateShort(e.date)}`;
  for (const s of t.students.values()) {
    const written = [
      ...(s.messages ?? []).filter((m) => m.correspondent.kind === "ecole").map((m) => ({ m, from: fullName(s.profile) })),
      ...(s.guardianMessages ?? []).map((m) => ({ m, from: s.profile.legalGuardian?.name ?? "Représentant légal" })),
    ];
    for (const { m, from } of written) {
      const reminder = m.direction === "envoye" ? reminderBefore(s, m.sentAt, true) : undefined;
      if (!reminder) continue;
      replies.push({
        id: m.id, studentId: s.profile.id, name: fullName(s.profile), from, at: m.sentAt, channel: "Messagerie interne", subject: m.subject, body: m.body,
        reminder: describe(reminder), address: null, handled: handled[m.id] ?? null,
      });
    }
  }
  for (const x of inbound) {
    const s = t.students.get(x.studentId);
    const reminder = s && reminderBefore(s, x.at, false);
    if (!s || !reminder) continue;
    replies.push({
      id: x.id, studentId: x.studentId, name: fullName(s.profile), from: x.from, at: x.at, channel: "E-mail", subject: x.subject, body: x.body,
      reminder: describe(reminder), address: x.from, handled: handled[x.id] ?? null,
    });
  }
  return replies.sort((a, b) => b.at.localeCompare(a.at));
}

export function readReminderReplies(tenantSlug: string, now: Date, studentId?: string): ReminderReply[] {
  return repliesOf(tenantState(tenantSlug, now)).filter((r) => !studentId || r.studentId === studentId);
}

export function readRemindersDay(tenantSlug: string, now: Date): RemindersDay {
  const t = tenantState(tenantSlug, now);
  const rules = readReminderRules(t);
  const { slot, active, paused } = reconcile(t, rules, now);
  const { cases } = stateOf(t);
  const base = (x: Scenario) => ({ studentId: x.s.profile.id, name: fullName(x.s.profile), summary: summaryOf(x), tone: toneOf(x) });
  const tomorrow = whenLabel(nextDaySlot(rules, slot), now);
  const postponedTo = tomorrow === "demain" ? "reportée à demain" : `reportée ${tomorrow}`;
  const item = (x: Scenario): ReminderQueueItem => {
    const others = active.filter((o) => o.s === x.s && o !== x && o.state === "reportee" && !o.record?.postponedUntil);
    const draft = x.record?.draft;
    return {
      ...base(x), caseId: x.caseId, group: x.group, action: actionOf(x),
      others: others.length > 0 ? `${others.map((o) => o.motives.map((m) => reminderLabels[m.reason]).join(", ")).join(", ")} : ${postponedTo}` : null,
      draft: draft ? { delivery: draft.delivery, by: draft.by, at: draft.at } : null,
    };
  };
  const nowIso = now.toISOString();
  const on = rules.enabled ? active : [];
  const stopped = Object.entries(cases).filter(([, c]) => c.stoppedAt && dayKey(c.stoppedAt) === dayKey(nowIso));
  return {
    now: nowIso,
    enabled: rules.enabled,
    nextSlotAt: slot > now ? slot.toISOString() : null,
    queue: on.filter((x) => x.state === "a_envoyer").map(item),
    toHandle: on.flatMap((x) => (x.state === "appel" || x.state === "decision" ? [{ ...item(x), kind: x.state }] : [])),
    postponed: on.filter((x) => x.state === "reportee").length,
    stoppedToday: rules.enabled ? stopped.length : 0,
    payments: Object.entries(cases).flatMap(([caseId, c]) => {
      const s = t.students.get(c.studentId);
      return c.reportedPaid && !c.stoppedAt && s ? [{ caseId, studentId: c.studentId, name: fullName(s.profile), ...c.reportedPaid }] : [];
    }),
    later: [
      ...paused.map((x) => ({ ...base(x), key: x.caseId, next: "Suspendue dans la liste des élèves" })),
      ...on.flatMap((x) => {
        if (x.state === "reportee") return [{ ...base(x), key: x.caseId, next: `${actionOf(x)} · ${postponedTo}` }];
        if (x.state === "terminee") return [{ ...base(x), key: x.caseId, next: "Séquence terminée" }];
        if (x.state !== "plus_tard") return [];
        const reason = x.step!.shift && x.step!.shift !== "Reportée" ? ` (${x.step!.shift.toLocaleLowerCase("fr")})` : "";
        return [{ ...base(x), key: x.caseId, next: `${actionOf(x)} · ${whenLabel(x.step!.at, now)}${reason}` }];
      }),
      ...(rules.enabled ? stopped : []).flatMap(([key, c]) => {
        const s = t.students.get(c.studentId);
        return s ? [{ key, studentId: c.studentId, name: fullName(s.profile), summary: c.group === "dossier" ? "Dossier" : reminderLabels[c.group], tone: "neutral" as const, next: "Arrêtée aujourd'hui : motif résolu" }] : [];
      }),
    ],
    replies: repliesOf(t),
  };
}

/** « Tester sans envoyer »: what the rules being edited would propose today. Writes nothing. */
export function simulateReminders(tenantSlug: string, rules: ReminderRules, now: Date): ActionResult<{ simulation: ReminderSimulation }> {
  const fieldErrors = reminderRulesErrors(rules);
  if (Object.keys(fieldErrors).length > 0) return { ok: false, code: "invalide", error: "Vérifiez les champs signalés.", fieldErrors };
  const { active } = planOf(tenantState(tenantSlug, now), rules, now);
  const today = active.filter((x) => ["a_envoyer", "appel", "decision", "reportee"].includes(x.state));
  return {
    ok: true,
    data: {
      simulation: reminderReasons.filter((r) => rules.rules[r].active).map((reason) => ({
        reason,
        students: today.flatMap((x) => {
          const motive = x.motives.find((m) => m.reason === reason);
          return motive ? [{ studentId: x.s.profile.id, name: fullName(x.s.profile), summary: motive.label, action: x.state === "reportee" ? "Reportée à demain" : actionOf(x) }] : [];
        }),
      })),
    },
  };
}

/** Follow-up of every student, for the list and the file. */
export function readFollowUps(tenantSlug: string, now: Date): Map<string, StudentFollowUp> {
  const t = tenantState(tenantSlug, now);
  const rules = readReminderRules(t);
  const { active } = reconcile(t, rules, now);
  const facts = factsOf(t, now);
  const next = new Map<string, string>();
  if (rules.enabled) {
    for (const x of [...active].sort((a, b) => (a.step?.at.getTime() ?? Infinity) - (b.step?.at.getTime() ?? Infinity))) {
      if (!x.step || x.state === "paiement_signale" || next.has(x.s.profile.id)) continue;
      next.set(x.s.profile.id, `${actionOf(x)} · ${x.step.at <= now ? "aujourd'hui" : whenLabel(x.step.at, now)}`);
    }
  }
  return new Map(
    [...t.students.values()].map((s) => {
      // A coming instalment only matters once its reminder is due; the office's own tasks are not the student's.
      const motives = s.profile.archived ? [] : motivesOf(facts, s, rules).filter((m) => m.reason !== "evaluation" && (m.reason !== "echeance" || m.triggerAt <= now));
      return [s.profile.id, {
        motives: motives.map(({ reason, label }) => ({ reason, label })), paused: Boolean(s.remindersPaused), next: next.get(s.profile.id) ?? null,
        // A request for documents declared « non envoyée » is no reminder: the one before it stays.
        last: (s.journal ?? []).filter((e) => e.category === "Relance" && e.request?.external !== "non_transmis").sort((a, b) => b.date.localeCompare(a.date))[0] ?? null,
      }];
    }),
  );
}

// ---------------------------------------------------------------------------
// Rules and mode

export function writeReminderRules(tenantSlug: string, actor: string, input: ReminderRules, now: Date): ActionResult<{ rules: ReminderRules }> {
  const t = tenantState(tenantSlug, now);
  const fieldErrors = reminderRulesErrors(input);
  if (Object.keys(fieldErrors).length > 0) return { ok: false, code: "invalide", error: "Vérifiez les champs signalés.", fieldErrors };
  const before = readReminderRules(t);
  const next: ReminderRules = {
    version: 2, enabled: before.enabled, minAmount: cents(input.minAmount), maxHours: input.maxHours, fromHour: input.fromHour, toHour: input.toHour,
    sendDays: [...new Set(input.sendDays)].sort(),
    rules: Object.fromEntries(reminderReasons.map((r) => {
      const { active, rhythm, days } = input.rules[r];
      return [r, { active, rhythm: r === "echeance" ? "une_fois" : rhythm, days }];
    })) as ReminderRules["rules"],
    templates: Object.fromEntries(Object.keys(before.templates).map((g) => {
      const { subject, message } = input.templates[g as ReminderGroup];
      return [g, { subject: subject.trim(), message: message.trim() }];
    })) as ReminderRules["templates"],
  };
  for (const r of reminderReasons) {
    if (JSON.stringify(before.rules[r]) !== JSON.stringify(next.rules[r])) {
      logAudit(t, actor, "regles", `Relance « ${reminderLabels[r]} » · ${next.rules[r].active ? "active" : "inactive"} · ${next.rules[r].days} j · ${next.rules[r].rhythm}`, now);
    }
  }
  if (JSON.stringify({ ...before, rules: null }) !== JSON.stringify({ ...next, rules: null })) logAudit(t, actor, "regles", "Seuils, messages ou horaires des relances modifiés", now);
  t.settings.rules.reminders = next;
  return { ok: true, data: { rules: structuredClone(next) } };
}

/** The single switch, shared by « Élèves » and « Automatisations ». Rules, pauses and history stay. */
export function writeReminderMode(tenantSlug: string, actor: string, enabled: boolean, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const rules = readReminderRules(t);
  if (rules.enabled === enabled) return { ok: true };
  t.settings.rules.reminders = { ...rules, enabled };
  logAudit(t, actor, "regles", enabled ? "Relances automatiques activées" : "Relances suspendues (mode manuel)", now);
  return { ok: true };
}

export function writeMailAddress(tenantSlug: string, actor: string, address: string, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const clean = address.trim().toLowerCase();
  const problem = clean ? emailProblem(clean) : null;
  if (problem) return { ok: false, code: "invalide", error: problem, fieldErrors: { address: `${problem}.` } };
  stateOf(t).mailAddress = clean || undefined;
  logAudit(t, actor, "regles", clean ? "Messagerie des relances renseignée" : "Messagerie des relances retirée", now);
  return { ok: true };
}

export function readMailAddress(tenantSlug: string, now: Date): string | null {
  return stateOf(tenantState(tenantSlug, now)).mailAddress ?? null;
}

// ---------------------------------------------------------------------------
// Automatique: prepare, open, confirm

type Found = { t: TenantState; rules: ReminderRules; scenario: Scenario; record: Case };

/** The scenario as it stands now: mode, reason, pause and recipients are checked again on every write. */
function findCase(tenantSlug: string, caseId: string, now: Date): Found | { ok: false; code: string; error: string } {
  const t = tenantState(tenantSlug, now);
  const rules = readReminderRules(t);
  if (!rules.enabled) return MANUAL_MODE;
  const { active, paused } = reconcile(t, rules, now);
  if (paused.some((x) => x.caseId === caseId)) return { ok: false, code: "en_pause", error: "Les relances de cet élève sont suspendues. Reprenez-les d'abord." };
  const scenario = active.find((x) => x.caseId === caseId);
  if (!scenario) return OUTDATED;
  const record = (stateOf(t).cases[caseId] ??= { studentId: scenario.s.profile.id, group: scenario.group, openedAt: now.toISOString(), sent: [] });
  return { t, rules, scenario, record };
}

function waitOf({ rules, scenario }: Found, now: Date): string | null {
  const last = lastContactOf(scenario.s);
  if (last) {
    const free = later(last.date, MIN_GAP_DAYS, rules.fromHour);
    if (free > now) return `Dernier message le ${formatDateShort(last.date)} : ${MIN_GAP_DAYS} jours minimum entre deux relances. Envoi possible le ${formatDateShort(free.toISOString())}.`;
  }
  const slot = nextAllowedSlot(rules, now);
  return slot > now ? `Hors jours et heures d'envoi. Prochain créneau : ${whenLabel(slot, now)} à ${rules.fromHour} h.` : null;
}

/** « Forcer l'envoi »: the student's first scenario (with `about`: the one of this reason), due or not. Still a draft to read again. */
export function readForcedCaseId(tenantSlug: string, studentId: string, now: Date, about?: ReminderReason): ActionResult<{ caseId: string }> {
  const t = tenantState(tenantSlug, now);
  const rules = readReminderRules(t);
  if (!rules.enabled) return MANUAL_MODE;
  const { active, paused } = reconcile(t, rules, now);
  const mine = active.filter((x) => x.s.profile.id === studentId && x.group !== "evaluation" && x.step?.kind === "email" && x.state !== "paiement_signale" && (!about || x.motives.some((m) => m.reason === about)));
  if (mine.length > 0) return { ok: true, data: { caseId: mine[0].caseId } };
  return paused.some((x) => x.s.profile.id === studentId)
    ? { ok: false, code: "en_pause", error: "Les relances de cet élève sont suspendues. Reprenez-les d'abord." }
    : { ok: false, code: "sans_motif", error: "Aucun motif de relance actif pour cet élève." };
}

export function readPreparation(tenantSlug: string, caseId: string, now: Date): ActionResult<{ preparation: ReminderPreparation }> {
  const found = findCase(tenantSlug, caseId, now);
  if ("ok" in found) return found;
  const { t, rules, scenario, record } = found;
  const { s, motives, group } = scenario;
  if (record.reportedPaid) return { ok: false, code: "paiement_signale", error: "Ce paiement est signalé comme reçu. Annulez le signalement pour relancer." };
  if (scenario.step?.kind !== "email" || group === "evaluation") return OUTDATED;
  const reasons = motives.map((m) => m.reason);
  const { recipients, problem } = recipientsOf(t, s, reasons, "email", now);
  const guardianOnly = recipients.length === 1 && recipients[0].role === "representant_legal";
  const [first] = motives;
  const elements = motives.flatMap((m) => (m.pieces ? [] : m.elements)).map((e) => e.replace(/^\p{Lu}(?!\p{Lu})/u, (letter) => letter.toLocaleLowerCase("fr"))).join(", ");
  // Documents go one per line under the sentence, as in a request from « Dossier »: the e-mail turns the list into its table.
  const pieces = motives.flatMap((m) => m.pieces ?? []);
  const { count, list } = claimContent("email", allPieces.flatMap(({ id }) => s.requiredDocuments.filter((d) => d.id === id && pieces.includes(id))), null, "");
  const { subject, message } = rules.templates[group];
  const text = renderReminder({ subject, message: pieces.length > 0 ? message.replace(/^.*\{elements\}.*$/m, (line) => `${line}\n\n${list}`) : message }, {
    prenom: guardianOnly ? recipients[0].name : s.profile.firstName,
    montant: first.amount === undefined ? undefined : euros(first.amount),
    date: first.date ? `${Number(dayKey(first.date).slice(8))} ${formatMonthLong(first.date)}` : undefined,
    heures: first.hours === undefined ? undefined : formatHours(first.hours),
    elements: pieces.length > 0 ? `${elements && `${elements} et `}${count}` : elements,
    ecole: findTenantBySlug(t.slug)?.name ?? "de l'auto-école",
  });
  const last = lastContactOf(s);
  const { draft } = record;
  return {
    ok: true,
    data: {
      preparation: {
        caseId, studentId: s.profile.id, name: fullName(s.profile), group, summary: summaryOf(scenario), tone: toneOf(scenario), action: actionOf({ ...scenario, state: "a_envoyer" }),
        amount: group === "impaye" ? (first.amount ?? null) : null, recipients, problem,
        subject: draft?.subject ?? text.subject,
        body: draft?.body ?? (guardianOnly ? text.message.replace("\n\n", `\n\nÉlève concerné : ${fullName(s.profile)}.\n\n`) : text.message),
        draft: draft ? { id: draft.id, delivery: draft.delivery, by: draft.by, at: draft.at, error: draft.error ?? null } : null,
        lastContact: last ? { date: last.date, channel: last.channel } : null, wait: waitOf(found, now),
        pieces,
      },
    },
  };
}

/**
 * Saves the message as reviewed (one draft per scenario, taken over by whoever opens it next).
 * `deposit`: the secret of the link written in it, kept as long as the draft lives.
 */
export function writeDraft(
  tenantSlug: string,
  caseId: string,
  actor: string,
  input: { subject: string; body: string; opened: boolean; deposit?: string | null },
  now: Date,
): ActionResult<{ draftId: string; to: string[] }> {
  const found = findCase(tenantSlug, caseId, now);
  if ("ok" in found) return found;
  const { t, scenario, record } = found;
  const { s, motives } = scenario;
  if (record.reportedPaid || scenario.step?.kind !== "email") return OUTDATED;
  const subject = input.subject.trim();
  const body = input.body.trim();
  const fieldErrors: Record<string, string> = {};
  if (!subject || subject.length > 120 || /[\r\n]/.test(subject)) fieldErrors.subject = "L'objet doit contenir de 1 à 120 caractères.";
  if (!body || body.length > 2000) fieldErrors.body = "Le message doit contenir de 1 à 2 000 caractères.";
  if (Object.keys(fieldErrors).length > 0) return { ok: false, code: "invalide", error: "Vérifiez les champs signalés.", fieldErrors };
  const { recipients, problem } = recipientsOf(t, s, motives.map((m) => m.reason), "email", now);
  if (input.opened) {
    if (problem) return { ok: false, code: "destinataire", error: problem };
    const wait = waitOf(found, now);
    if (wait) return { ok: false, code: "attente", error: wait };
  }
  const journal = journalOf(s);
  const known = journal.findIndex((e) => e.id === record.draft?.id);
  const link = input.deposit && input.deposit !== journal[known]?.request?.deposit?.token ? newDeposit(t, input.deposit, now) : journal[known]?.request?.deposit;
  if (link === null) return { ok: false, code: "invalide", error: "Rechargez la page avant de préparer la relance." };
  const id = record.draft?.id ?? nextId(t, "relance");
  const delivery = input.opened ? "ouvert" : "a_transmettre";
  record.draft = { id, subject, body, delivery, by: actor, at: now.toISOString(), facts: summaryOf(scenario) };
  const entry: JournalEntry = {
    id, date: now.toISOString(), category: "Relance", reason: motives[0].reason, origin: "automatique", label: summaryOf(scenario), channel: "E-mail", author: actor,
    result: DELIVERY_LABELS[delivery], delivery, message: `${subject}\n\n${body}`, recipients: recipients.map((r) => ({ ...r, result: r.problem ?? "À transmettre" })),
  };
  const pieces = motives.flatMap((m) => m.pieces ?? []);
  if (pieces.length > 0) entry.request = { pieces, channel: entry.channel, external: "a_confirmer", published: false, remindAt: null, ...(link && { deposit: link }) };
  if (known >= 0) journal[known] = entry;
  else journal.unshift(entry);
  return { ok: true, data: { draftId: id, to: recipients.flatMap((r) => (r.problem ? [] : [r.address!])) } };
}

/**
 * The message really left: confirmed by the person who sent it from their mail software, or by the
 * direct sending (`via`). Repeating it changes nothing. A reason resolved in the meantime does not
 * refuse it: what was sent was sent.
 */
export function writeTransmitted(tenantSlug: string, studentId: string, draftId: string, actor: string, now: Date, via?: string): ActionResult {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  const entry = s?.journal?.find((e) => e.id === draftId);
  if (!s || !entry) return OUTDATED;
  if (isEffectiveContact(entry)) return { ok: true };
  if (isPieceRequest(entry) && !isPendingRequest(entry)) return { ok: false, code: "perimee", error: "Cette demande est notée « Non envoyée ». Préparez-en une nouvelle." };
  if (entry.delivery !== "ouvert") return { ok: false, code: "non_ouvert", error: "Ouvrez d'abord le message dans votre messagerie." };
  const missed = entry.recipients?.some((r) => r.problem) ?? false;
  const prepared = `Préparée le ${stamp(entry.date)} par ${entry.author}.`;
  entry.delivery = missed ? "partiel" : "transmis";
  entry.result = DELIVERY_LABELS[entry.delivery];
  entry.date = now.toISOString();
  entry.author = actor;
  entry.comment = via ?? "Confirmé par l'expéditeur";
  entry.recipients = entry.recipients?.map((r) => ({ ...r, result: r.problem ? `Non transmis · ${r.problem}` : "Transmis" }));
  const { request } = entry;
  if (request) {
    request.external = "transmis";
    entry.channel = request.channel;
  }
  if (request && isPieceRequest(entry)) {
    const { label, result } = requestWording(request);
    entry.label = label;
    if (!via) entry.result = missed ? `${result} en partie` : result;
    entry.comment = `${prepared} ${via ?? `Envoi déclaré le ${stamp(entry.date)} par ${actor}.`}`;
    request.remindAt = request.remindIn ? reminderDay(now, request.remindIn) : null;
    if (!request.published) request.published = publishRequest(t, s, entry, now);
  }
  const record = Object.values(stateOf(t).cases).find((c) => c.draft?.id === draftId);
  if (record) {
    record.sent.push({ at: entry.date, draftId });
    delete record.draft;
    delete record.postponedUntil;
  }
  logAudit(t, actor, "eleves", `Relance transmise à ${fullName(s.profile)} · ${entry.label} · ${entry.channel}`, now);
  return { ok: true };
}

/**
 * « Non, pas envoyé » puts the draft back; `error` records a failure. Either way nothing is counted:
 * a request for documents keeps a trace, its deposit link closes, and earlier requests stay as they were.
 */
export function writeNotTransmitted(tenantSlug: string, studentId: string, draftId: string, actor: string, error: string | null, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const entry = t.students.get(studentId)?.journal?.find((e) => e.id === draftId);
  const record = Object.values(stateOf(t).cases).find((c) => c.draft?.id === draftId);
  if (entry?.request && isPieceRequest(entry) && !isEffectiveContact(entry)) {
    if (!isPendingRequest(entry)) return { ok: true };
    entry.request.external = "non_transmis";
    if (entry.request.deposit) entry.request.deposit.revokedAt ??= now.toISOString();
    const { label, result } = requestWording(entry.request);
    Object.assign(entry, { delivery: "echec", label, result: error ? DELIVERY_LABELS.echec : result, comment: error ?? `Déclarée non envoyée le ${stamp(now.toISOString())} par ${actor}.` });
    return { ok: true };
  }
  if (!entry || !record?.draft || isEffectiveContact(entry)) return OUTDATED;
  record.draft.delivery = entry.delivery = error ? "echec" : "a_transmettre";
  record.draft.error = entry.comment = error ?? undefined;
  delete record.draft.sendingAt;
  entry.result = DELIVERY_LABELS[entry.delivery];
  return { ok: true };
}

/** Direct sending: reserves the opened draft so that two clicks, or two people, send one message. */
export function claimDirectSend(tenantSlug: string, draftId: string, now: Date): boolean {
  const record = Object.values(stateOf(tenantState(tenantSlug, now)).cases).find((c) => c.draft?.id === draftId);
  if (!record?.draft || record.draft.delivery !== "ouvert") return false;
  if (record.draft.sendingAt && now.getTime() - Date.parse(record.draft.sendingAt) < 60_000) return false;
  record.draft.sendingAt = now.toISOString();
  return true;
}

export function writePostponed(tenantSlug: string, caseId: string, now: Date): ActionResult {
  const found = findCase(tenantSlug, caseId, now);
  if ("ok" in found) return found;
  // From the day being prepared: on Saturday evening, « Demain » is Tuesday, after Monday's queue.
  found.record.postponedUntil = nextDaySlot(found.rules, nextAllowedSlot(found.rules, now)).toISOString();
  return { ok: true };
}

export function writeCallDone(tenantSlug: string, caseId: string, actor: string, note: string, now: Date): ActionResult {
  const found = findCase(tenantSlug, caseId, now);
  if ("ok" in found) return found;
  const { t, scenario, record } = found;
  if (scenario.step?.kind !== "appel") return OUTDATED;
  if (note.length > 500) return { ok: false, code: "invalide", error: "La note est limitée à 500 caractères." };
  record.callDoneAt = now.toISOString();
  journalOf(scenario.s).unshift({
    id: nextId(t, "relance"), date: now.toISOString(), category: "Contact", reason: scenario.motives[0].reason, label: `Appel · ${summaryOf(scenario)}`, channel: "Téléphone",
    author: actor, result: "Appel effectué", message: note.trim() || "Appel du bureau après les relances.",
  });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// « Avez-vous reçu le paiement ? »

/** « Oui, il est payé »: waits for the real entry in the books. Creates no invoice and no payment. */
export function writeReportedPaid(tenantSlug: string, caseId: string, actor: string, now: Date): ActionResult {
  const found = findCase(tenantSlug, caseId, now);
  if ("ok" in found) return found;
  const { t, scenario, record } = found;
  if (scenario.group !== "impaye") return OUTDATED;
  if (record.reportedPaid) return { ok: true };
  const { amount = 0, reference = null } = scenario.motives[0];
  if (record.draft) dropDraft(scenario.s, record);
  record.reportedPaid = { by: actor, at: now.toISOString(), amount, reference };
  journalOf(scenario.s).unshift({
    id: nextId(t, "relance"), date: now.toISOString(), category: "Relance", reason: "impaye", label: `Paiement signalé reçu · ${euros(amount)}`, channel: "AutoZen", author: actor,
    result: "À enregistrer", message: "La relance attend la saisie du règlement. Le solde n'a pas changé.",
  });
  return { ok: true };
}

/** « Pas payé »: back to the rules. The reminder comes back in the queue, nothing is sent. */
export function writeNotPaid(tenantSlug: string, caseId: string, actor: string, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const record = stateOf(t).cases[caseId];
  const s = record && t.students.get(record.studentId);
  if (!record?.reportedPaid || !s) return OUTDATED;
  const { amount } = record.reportedPaid;
  delete record.reportedPaid;
  journalOf(s).unshift({
    id: nextId(t, "relance"), date: now.toISOString(), category: "Relance", reason: "impaye", label: `Signalement de paiement annulé · ${euros(amount)}`, channel: "AutoZen", author: actor,
    result: "Pas payé", message: "La relance de l'impayé reprend selon les règles.",
  });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Pause, manual reminder, replies

export function writePause(tenantSlug: string, studentId: string, actor: string, paused: boolean, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s || s.profile.archived) return NOT_FOUND;
  if (Boolean(s.remindersPaused) === paused) return { ok: true };
  if (paused) s.remindersPaused = { by: actor, at: now.toISOString() };
  else delete s.remindersPaused;
  logAudit(t, actor, "eleves", `Relances ${paused ? "suspendues" : "reprises"} pour ${fullName(s.profile)}`, now);
  return { ok: true };
}

/** `about`: this reason only. */
export function readManualDraft(tenantSlug: string, studentId: string, now: Date, about?: ReminderReason): ManualReminderDraft | null {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s || s.profile.archived) return null;
  const motives = motivesOf(factsOf(t, now), s, readReminderRules(t)).filter((m) => (about ? m.reason === about : m.reason !== "evaluation") && (m.reason !== "echeance" || m.triggerAt <= now));
  const reasons = motives.map((m) => m.reason);
  const { recipients, problem } = recipientsOf(t, s, reasons, "interne", now);
  const name = recipients.length === 1 ? recipients[0].name : fullName(s.profile);
  const lines = motives.map((m) => `• ${m.reason === "devis" ? `Devis ${m.elements[0]} à signer` : m.reason === "neph" ? "Numéro NEPH à transmettre" : m.elements.join("\n• ")}`);
  const topic = recipients[0]?.role === "representant_legal" ? `le dossier de ${fullName(s.profile)}` : "votre dossier";
  return {
    studentId, name: fullName(s.profile), recipients, problem, reasons,
    body: `Bonjour ${name},\n${lines.length > 0 ? `Voici les points à vérifier dans ${topic} :\n${lines.join("\n")}` : "Nous faisons le point sur votre formation. Contactez-nous si vous avez une question."}`,
  };
}

/**
 * « Envoyer une relance manuelle »: a real message in the internal mailbox of the student (and of
 * the guardian of a minor), never an e-mail nor an SMS. `requestId` comes from the form: sending it
 * again after a lost answer finds the message already written.
 */
export function writeManualReminder(tenantSlug: string, studentId: string, actor: string, input: { message: string; requestId: string }, now: Date, about?: ReminderReason): ActionResult<{ entry: JournalEntry }> {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  const draft = readManualDraft(tenantSlug, studentId, now, about);
  if (!s || !draft) return NOT_FOUND;
  if (!/^[\w-]{8,64}$/.test(input.requestId)) return { ok: false, code: "invalide", error: "Rechargez la page avant d'envoyer." };
  const id = `relance-${input.requestId}`;
  const known = s.journal?.find((e) => e.id === id);
  if (known) return { ok: true, data: { entry: known } };
  const message = input.message.trim().replace(/\r\n?/g, "\n");
  if (!message || message.length > 2000) {
    return { ok: false, code: "invalide", error: "Le message doit contenir de 1 à 2 000 caractères.", fieldErrors: { message: "Écrivez un message de 2 000 caractères maximum." } };
  }
  if (draft.problem) return { ok: false, code: "destinataire", error: draft.problem };
  const subject = draft.reasons.length === 1 && draft.reasons[0] === "impaye" ? "Votre paiement" : "Votre dossier est à compléter";
  for (const r of draft.recipients) {
    if (r.problem) continue;
    if (r.role === "representant_legal") pushGuardianMessage(t, s, { subject, body: message, direction: "recu" }, now);
    else {
      const sent = writeStaffMessageToStudent(tenantSlug, studentId, { subject, body: message }, now);
      if (!sent.ok) return sent;
    }
  }
  const delivery = draft.recipients.some((r) => r.problem) ? "partiel" : "transmis";
  const entry: JournalEntry = {
    id, date: now.toISOString(), category: "Relance", reason: draft.reasons[0], origin: "manuelle", label: "Relance manuelle", channel: "Messagerie interne", author: actor,
    result: DELIVERY_LABELS[delivery], delivery, message, recipients: draft.recipients.map((r) => ({ ...r, result: r.problem ? `Non transmis · ${r.problem}` : "Transmis" })),
  };
  if (draft.reasons.includes("pieces")) {
    const pieces = s.requiredDocuments.filter((d) => d.status === "manquant" || d.status === "refuse").map((d) => d.id);
    entry.request = { pieces, channel: entry.channel, external: "transmis", published: true, remindAt: null };
  }
  journalOf(s).unshift(entry);
  logAudit(t, actor, "eleves", `Relance manuelle transmise à ${fullName(s.profile)} · Messagerie interne`, now);
  return { ok: true, data: { entry } };
}

// ---------------------------------------------------------------------------
// « Réclamer » from the administrative file

const stamp = (iso: string) => `${formatDateShort(iso)} à ${formatTime(iso)}`;
/** « J+3 », in the morning. */
const reminderDay = (now: Date, days: ReminderDelay) => parisTime(now, days, 9).toISOString();
const isPendingRequest = (e: JournalEntry) => isPieceRequest(e) && e.request?.external === "a_confirmer";
export const pendingRequestOf = (s: StudentRecord): JournalEntry | null => s.journal?.find(isPendingRequest) ?? null;

/** The journal keeps an e-mail as « subject, blank line, body »; an SMS has no subject. */
export function splitMessage({ channel, message }: Pick<JournalEntry, "channel" | "message">): { subject: string; message: string } {
  const cut = channel === CLAIM_CHANNEL_LABELS.email ? message.indexOf("\n\n") : -1;
  return cut < 0 ? { subject: "", message } : { subject: message.slice(0, cut), message: message.slice(cut + 2) };
}

/** A request really sent also shows in the space of the student, and of the linked guardian. */
function publishRequest(t: TenantState, s: StudentRecord, entry: JournalEntry, now: Date): boolean {
  const { subject, message: body } = splitMessage(entry);
  const message = { subject: subject || "Pièces à transmettre", body };
  const toStudent = Boolean(findUserById(s.profile.id)) && writeStaffMessageToStudent(t.slug, s.profile.id, message, now).ok;
  if (!linkedParentId(t.slug, s, now)) return toStudent;
  pushGuardianMessage(t, s, { ...message, direction: "recu" }, now);
  return true;
}

export type PieceRequestInput = {
  requestId: string;
  channel: ClaimChannel;
  pieces: string[];
  subject: string;
  message: string;
  remindIn: ReminderDelay | null;
  /** The secret of the deposit link, drawn by the browser so that the message shown is the one sent. Null: no link. */
  deposit: string | null;
};
const DEPOSIT_TOKEN = /^[\w-]{32}$/;
/** A link never used before, open until the end of the day written in the message. Null: the secret is not one. */
const newDeposit = (t: TenantState, token: string, now: Date): PieceRequest["deposit"] | null =>
  DEPOSIT_TOKEN.test(token) && !requestOfDeposit(t, token) ? { token, expiresAt: parisTime(now, DEPOSIT_DAYS, 23, 59).toISOString(), revokedAt: null } : null;

/** The latest deposit link that still opens something. */
export function depositOf(s: StudentRecord, now: Date): { requestId: string; path: string; expiresAt: string } | null {
  for (const { id, request } of s.journal ?? []) {
    const deposit = request?.deposit;
    if (deposit && !deposit.revokedAt && deposit.expiresAt > now.toISOString()) return { requestId: id, path: `/depot/${deposit.token}`, expiresAt: deposit.expiresAt };
  }
  return null;
}

/** The request a deposit link belongs to, in this school only. */
export function requestOfDeposit(t: TenantState, token: string): { s: StudentRecord; request: PieceRequest & { deposit: NonNullable<PieceRequest["deposit"]> } } | null {
  if (!DEPOSIT_TOKEN.test(token)) return null;
  for (const s of t.students.values()) {
    const request = s.journal?.find((e) => e.request?.deposit?.token === token)?.request;
    if (request?.deposit) return { s, request: { ...request, deposit: request.deposit } };
  }
  return null;
}

/**
 * « Préparer »: writes the request and leaves the SMS or the e-mail to be confirmed by whoever sends
 * it; until then nothing reads as asked for. The documents are checked again here: only what is
 * still awaited can be asked for. The same `requestId` never writes twice.
 */
export function writePieceRequest(tenantSlug: string, studentId: string, actor: string, input: PieceRequestInput, now: Date): ActionResult<{ entryId: string; created: boolean; to: string[] }> {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s || s.profile.archived) return NOT_FOUND;
  const unreadable = { ok: false as const, code: "invalide", error: "Rechargez la page avant de préparer la demande." };
  if (!/^[\w-]{8,64}$/.test(input.requestId) || !(input.channel in CLAIM_CHANNEL_LABELS) || !Array.isArray(input.pieces)) return unreadable;
  const id = `demande-${input.requestId}`;
  const recorded = s.journal?.find((e) => e.id === id);
  if (recorded) return { ok: true, data: { entryId: id, created: false, to: addressesOf(recorded.recipients ?? []) } };
  if (pendingRequestOf(s)) return { ok: false, code: "en_attente", error: "Une demande attend votre réponse : indiquez d'abord si elle est partie." };
  const deposit = input.deposit === null ? undefined : newDeposit(t, input.deposit, now);
  if (deposit === null) return unreadable;
  const asked = s.requiredDocuments.filter((d) => input.pieces.includes(d.id) && (d.status === "manquant" || d.status === "refuse"));
  if (asked.length === 0 || asked.length !== new Set(input.pieces).size) return { ok: false, code: "perimee", error: "La liste des pièces a changé. Vérifiez le message, puis recommencez." };
  const message = input.message.trim().replace(/\r\n?/g, "\n");
  const subject = input.subject.trim();
  if (!message || message.length > 2000) return { ok: false, code: "invalide", error: "Le message doit contenir de 1 à 2 000 caractères." };
  if (!subject || subject.length > 120 || /[\r\n]/.test(subject)) return { ok: false, code: "invalide", error: "L'objet doit contenir de 1 à 120 caractères." };
  const { recipients, problem } = recipientsOf(t, s, ["pieces"], input.channel, now, true);
  if (problem) return { ok: false, code: "destinataire", error: problem };

  const channel = CLAIM_CHANNEL_LABELS[input.channel];
  const request: PieceRequest = {
    pieces: asked.map((d) => d.id), channel, external: "a_confirmer", published: false, remindAt: null, ...(input.remindIn && { remindIn: input.remindIn }),
    ...(deposit && { deposit }),
  };
  journalOf(s).unshift({
    id, date: now.toISOString(), category: "Relance", reason: "pieces", origin: "manuelle", author: actor, message: input.channel === "email" ? `${subject}\n\n${message}` : message,
    ...requestWording(request), channel, delivery: "ouvert", recipients: recipients.map((r) => ({ ...r, result: r.problem ?? "À transmettre" })), request,
  });
  logAudit(t, actor, "eleves", `${fullName(s.profile)} · Demande de pièces préparée · ${channel}`, now);
  return { ok: true, data: { entryId: id, created: true, to: addressesOf(recipients) } };
}

/** « Désactiver le lien »: at once and for good. What was already received stays in the file. */
export function writeRevokeDeposit(tenantSlug: string, studentId: string, requestId: string, actor: string, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  const deposit = s?.journal?.find((e) => e.id === requestId)?.request?.deposit;
  if (!s || !deposit) return { ok: false, code: "introuvable", error: "Ce lien de dépôt est introuvable." };
  if (deposit.revokedAt) return { ok: true };
  deposit.revokedAt = now.toISOString();
  logAudit(t, actor, "eleves", `${fullName(s.profile)} · Lien de dépôt désactivé`, now);
  return { ok: true };
}

export function writeReplyHandled(tenantSlug: string, replyId: string, actor: string, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  if (!repliesOf(t).some((r) => r.id === replyId)) return { ok: false, code: "introuvable", error: "Cette réponse est introuvable." };
  stateOf(t).handled[replyId] ??= { at: now.toISOString(), by: actor };
  return { ok: true };
}

/** Answer from the office in the same internal conversation; the reply is then handled. */
export function writeReplyAnswer(tenantSlug: string, replyId: string, actor: string, body: string, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const reply = repliesOf(t).find((r) => r.id === replyId);
  const s = reply && t.students.get(reply.studentId);
  if (!reply || !s || reply.channel !== "Messagerie interne") return { ok: false, code: "introuvable", error: "Cette réponse est introuvable." };
  const text = body.trim();
  if (!text || text.length > 2000) return { ok: false, code: "invalide", error: "Le message doit contenir de 1 à 2 000 caractères." };
  const subject = `Re : ${reply.subject}`.slice(0, 120);
  if (s.guardianMessages?.some((m) => m.id === replyId)) pushGuardianMessage(t, s, { subject, body: text, direction: "recu" }, now);
  else {
    const sent = writeStaffMessageToStudent(tenantSlug, reply.studentId, { subject, body: text }, now);
    if (!sent.ok) return sent;
  }
  return writeReplyHandled(tenantSlug, replyId, actor, now);
}

/** An e-mail received by the mail connector: attached to the last reminder sent to that address. */
export function writeInboundReply(tenantSlug: string, input: { id: string; from: string; subject: string; body: string }, now: Date): ActionResult<{ studentId: string }> {
  const t = tenantState(tenantSlug, now);
  const state = stateOf(t);
  const known = state.inbound.find((x) => x.id === input.id);
  if (known) return { ok: true, data: { studentId: known.studentId } };
  // « Romain Lemoine <romain@exemple.fr> », the usual form of the sender.
  const from = (/<([^<>]+)>\s*$/.exec(input.from)?.[1] ?? input.from).trim().toLowerCase();
  const last = [...t.students.values()]
    .flatMap((s) => (s.journal ?? []).filter((e) => e.channel === "E-mail" && isEffectiveContact(e) && e.recipients?.some((r) => !r.problem && r.address?.toLowerCase() === from)).map((e) => ({ s, e })))
    .sort((a, b) => b.e.date.localeCompare(a.e.date))[0];
  if (!last) return { ok: false, code: "inconnu", error: "Aucune relance envoyée à cette adresse." };
  const studentId = last.s.profile.id;
  state.inbound.push({ id: input.id, studentId, from, at: now.toISOString(), subject: input.subject.slice(0, 200), body: input.body.slice(0, 5000) });
  return { ok: true, data: { studentId } };
}
