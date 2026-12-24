// Mock of the backend for the group actions of the « Élèves » list. Every student is handled on
// their own (one message each, nobody sees the others), with the rules of the individual actions.

import { dayKey, formatCurrency, formatDateShort } from "@/lib/format";
import type { GroupAction, GroupExclusion, GroupInput, GroupOutcome, GroupPlan, GroupTarget } from "@/lib/student-group";
import { DELIVERY_LABELS, isEffectiveContact, MIN_GAP_DAYS, reminderLabels, type ReminderRecipient } from "@/lib/student-reminders";
import type { ActionResult } from "@/lib/types";
import { readStudentContractSummary } from "./contracts";
import { pushGuardianMessage } from "./parent-space";
import { lastContactOf, readManualDraft, readReminderRules, recipientsOf, writeManualReminder } from "./relances";
import { isActive, logAudit, tenantState, type StudentRecord, type TenantState } from "./store";
import { readStudentDue } from "./student-directory";
import { writeArchived } from "./student-dossier";
import { writeStaffMessageToStudent } from "./student-space";

const REASON = { solde: "impaye", contrat: "contrat" } as const;

const reached = (recipients: ReminderRecipient[]) =>
  recipients.map((r) => (r.problem ? `${r.name} (non joint : ${r.problem.toLocaleLowerCase("fr")})` : r.role === "representant_legal" ? `${r.name}, représentant légal` : r.name)).join(" et ");

/** Why this reminder has nothing to say to this student. */
function nothingToRemind(t: TenantState, s: StudentRecord, action: keyof typeof REASON, now: Date): string {
  if (action === "solde") {
    const { left } = readStudentDue(t.slug, s.profile.id, now);
    return left > 0 ? `Aucun paiement en retard (${formatCurrency(left, { round: true })} pas encore échus)` : "Aucun solde à relancer";
  }
  const { state } = readStudentContractSummary(t, s.profile.id, now);
  return state === "signe_verrouille" ? "Contrat déjà signé" : state === "a_creer" ? "Contrat à créer : rien à signer" : "Contrat pas encore envoyé à la signature";
}

/** The automatic mode keeps its delay between two messages; in manual mode, the same reason once a day. */
function alreadyReminded(t: TenantState, s: StudentRecord, action: keyof typeof REASON, now: Date): string | null {
  const last = lastContactOf(s);
  if (last && readReminderRules(t).enabled && now.getTime() - Date.parse(last.date) < MIN_GAP_DAYS * 86_400_000) {
    return `Déjà relancé le ${formatDateShort(last.date)} : ${MIN_GAP_DAYS} jours minimum entre deux relances`;
  }
  const today = dayKey(now.toISOString());
  return s.journal?.some((e) => e.category === "Relance" && e.reason === REASON[action] && isEffectiveContact(e) && dayKey(e.date) === today) ? "Déjà relancé aujourd'hui pour ce motif" : null;
}

function planOne(t: TenantState, studentId: string, action: GroupAction, now: Date): GroupTarget | GroupExclusion {
  const s = t.students.get(studentId);
  if (!s) return { studentId, reason: "Prospect : pas encore de dossier élève" };
  if (s.profile.archived) return { studentId, reason: action === "archiver" ? "Déjà archivé" : "Dossier archivé" };
  if (action === "archiver") {
    const lessons = t.lessons.filter((l) => l.studentId === studentId && isActive(l) && Date.parse(l.start) > now.getTime()).length;
    return { studentId, message: null, detail: lessons > 0 ? `${lessons} rendez-vous à venir : à annuler au planning si besoin` : "Aucun rendez-vous à venir" };
  }
  if (action === "message") {
    const { recipients, problem } = recipientsOf(t, s, [], "interne", now);
    return problem ? { studentId, reason: problem } : { studentId, message: null, detail: reached(recipients) };
  }
  if (s.remindersPaused) return { studentId, reason: "Relances suspendues pour cet élève" };
  const draft = readManualDraft(t.slug, studentId, now, REASON[action]);
  if (!draft?.reasons.length) return { studentId, reason: nothingToRemind(t, s, action, now) };
  const reason = draft.problem ?? alreadyReminded(t, s, action, now);
  return reason ? { studentId, reason } : { studentId, message: draft.body, detail: reached(draft.recipients) };
}

export function readGroupPlan(tenantSlug: string, action: GroupAction, studentIds: string[], now: Date): GroupPlan {
  const t = tenantState(tenantSlug, now);
  const plan: GroupPlan = { targets: [], excluded: [] };
  for (const id of new Set(studentIds)) {
    const one = planOne(t, id, action, now);
    if ("reason" in one) plan.excluded.push(one);
    else plan.targets.push(one);
  }
  return plan;
}

function sendMessage(t: TenantState, s: StudentRecord, actor: string, input: GroupInput, now: Date): ActionResult {
  const { recipients } = recipientsOf(t, s, [], "interne", now);
  const text = { subject: input.subject.trim(), body: input.body.trim() };
  for (const r of recipients) {
    if (r.problem) continue;
    if (r.role === "representant_legal") pushGuardianMessage(t, s, { ...text, direction: "recu" }, now);
    else {
      const sent = writeStaffMessageToStudent(t.slug, s.profile.id, text, now);
      if (!sent.ok) return sent;
    }
  }
  const delivery = recipients.some((r) => r.problem) ? "partiel" : "transmis";
  (s.journal ??= []).unshift({
    id: `message-${input.requestId}`, date: now.toISOString(), category: "Contact", label: `Message · ${text.subject}`, channel: "Messagerie interne", author: actor, result: DELIVERY_LABELS[delivery], delivery,
    message: text.body, recipients: recipients.map((r) => ({ ...r, result: r.problem ? `Non transmis · ${r.problem}` : "Transmis" })),
  });
  return { ok: true };
}

/** One confirmation, student by student: a refusal never stops the others, and trying again skips what is done. */
export function writeGroupAction(tenantSlug: string, actor: string, action: GroupAction, studentIds: string[], input: GroupInput, now: Date): ActionResult<{ outcomes: GroupOutcome[] }> {
  if (!/^[\w-]{8,64}$/.test(input.requestId)) return { ok: false, code: "invalide", error: "Rechargez la page avant de confirmer." };
  if (action === "message") {
    const subject = input.subject.trim();
    const body = input.body.trim();
    if (!subject || subject.length > 120) return { ok: false, code: "invalide", error: "L'objet doit contenir de 1 à 120 caractères." };
    if (!body || body.length > 2000) return { ok: false, code: "invalide", error: "Le message doit contenir de 1 à 2 000 caractères." };
  }
  const t = tenantState(tenantSlug, now);
  const outcomes = [...new Set(studentIds)].map((studentId): GroupOutcome => {
    const s = t.students.get(studentId);
    if (s?.journal?.some((e) => e.id === `${action === "message" ? "message" : "relance"}-${input.requestId}`)) return { studentId, ok: true, detail: "Déjà transmis" };
    if (action === "archiver" && s?.profile.archived) return { studentId, ok: true, detail: "Archivé" };
    const plan = planOne(t, studentId, action, now);
    if ("reason" in plan) return { studentId, ok: false, detail: plan.reason };
    const done =
      action === "archiver" ? writeArchived(tenantSlug, actor, studentId, true, now)
        : action === "message" ? sendMessage(t, s!, actor, input, now)
          : writeManualReminder(tenantSlug, studentId, actor, { message: plan.message!, requestId: input.requestId }, now, REASON[action]);
    return done.ok ? { studentId, ok: true, detail: action === "archiver" ? "Archivé" : `Transmis à ${plan.detail}` } : { studentId, ok: false, detail: done.error };
  });
  const done = outcomes.filter((o) => o.ok).length;
  const what = action === "archiver" ? "Archivage groupé" : action === "message" ? "Message groupé" : `Relance groupée « ${reminderLabels[REASON[action]]} »`;
  logAudit(t, actor, "eleves", `${what} · ${done} élève${done > 1 ? "s" : ""} sur ${outcomes.length}`, now);
  return { ok: true, data: { outcomes } };
}
