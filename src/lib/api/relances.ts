// Staff API of the reminders (« Élèves », « Automatisations »). Today it reads the in-memory mock
// (src/lib/mock/relances.ts); tomorrow each function becomes an HTTP call to the backend.
//
// Rights: "eleves.gerer" to follow up students, "regles.gerer" for the mode and the rules. Amounts
// need "impayes.voir". Reads throw on a missing right (pages check can() first); mutations return
// { ok: false, code: "interdit" }. Every function reads the session: render callers in <Suspense>.
//
// Direct sending is off unless MAIL_RELAY_URL is set (see sendThroughRelay): without it the message
// opens in the school's own mailbox and the person confirms once it is sent.

import * as relances from "@/lib/mock/relances";
import * as store from "@/lib/mock/store";
import { can } from "@/lib/permissions";
import { requestMailHtml } from "@/lib/request-mail";
import type { ManualReminderDraft, ReminderPreparation, ReminderReply, ReminderRules, RemindersDay, ReminderSimulation, StudentFollowUp } from "@/lib/student-reminders";
import type { ActionResult } from "@/lib/types";
import { getStudentDossier } from "./dossier";
import { context, forbidden, ID, INVALID, readContext, write } from "./staff";

/** « Relancer pour les pièces manquantes »: this reason only. */
const aboutOf = (piecesOnly: boolean) => (piecesOnly ? "pieces" as const : undefined);
const isDebt = (caseId: string) => caseId.endsWith(":impaye");

// ---------------------------------------------------------------------------
// Reads

/** The day's queue. Someone without "impayes.voir" does not see the unpaid ones at all. */
export async function getRemindersDay(): Promise<RemindersDay> {
  const { user, tenant, now } = await readContext("eleves.gerer");
  const day = relances.readRemindersDay(tenant, now);
  if (can(user, "impayes.voir")) return day;
  const visible = <T extends { caseId?: string; key?: string }>(items: T[]) => items.filter((x) => !/:(impaye|echeance)(:|$)/.test(x.caseId ?? x.key ?? ""));
  return { ...day, queue: visible(day.queue), toHandle: visible(day.toHandle), later: visible(day.later), payments: [] };
}

export async function getReminderRules(): Promise<{ rules: ReminderRules; schoolName: string; mailAddress: string | null; directSend: boolean; canEdit: boolean }> {
  const { user, tenant, now } = await readContext("eleves.gerer");
  return {
    rules: structuredClone(relances.readReminderRules(store.tenantState(tenant, now))),
    schoolName: store.findTenantBySlug(tenant)?.name ?? "",
    mailAddress: relances.readMailAddress(tenant, now),
    directSend: Boolean(process.env.MAIL_RELAY_URL),
    canEdit: can(user, "regles.gerer"),
  };
}

/** Replies not handled yet, for the bell. Empty without the right: the bell is on every page. */
export async function getPendingReplies(): Promise<ReminderReply[]> {
  const { user, tenant, now } = await context();
  return can(user, "eleves.gerer") ? relances.readReminderReplies(tenant, now).filter((r) => !r.handled) : [];
}

export async function getManualDraft(studentId: string, piecesOnly = false): Promise<ActionResult<{ draft: ManualReminderDraft }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "eleves.gerer")) return forbidden("eleves.gerer");
  const draft = ID.test(studentId) ? relances.readManualDraft(tenant, studentId, now, aboutOf(piecesOnly)) : null;
  return draft ? { ok: true, data: { draft } } : { ok: false, code: "introuvable", error: "Cet élève n'est pas disponible." };
}

export async function getPreparation(caseId: string): Promise<ActionResult<{ preparation: ReminderPreparation }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "eleves.gerer")) return forbidden("eleves.gerer");
  if (!ID.test(caseId)) return INVALID;
  if (isDebt(caseId) && !can(user, "impayes.voir")) return forbidden("impayes.voir");
  return relances.readPreparation(tenant, caseId, now);
}

/** « Forcer l'envoi »: which message to prepare for this student. */
export async function getForcedPreparation(studentId: string, piecesOnly = false): Promise<ActionResult<{ preparation: ReminderPreparation }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "eleves.gerer")) return forbidden("eleves.gerer");
  if (!ID.test(studentId)) return INVALID;
  const found = relances.readForcedCaseId(tenant, studentId, now, aboutOf(piecesOnly));
  return found.ok ? getPreparation(found.data.caseId) : found;
}

/** « Tester sans envoyer »: writes nothing, so it works on a read-only school too. */
export async function testReminderRules(rules: ReminderRules): Promise<ActionResult<{ simulation: ReminderSimulation }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "regles.gerer")) return forbidden("regles.gerer");
  return relances.simulateReminders(tenant, rules, now);
}

// ---------------------------------------------------------------------------
// Rules and mode

export async function setReminderMode(enabled: boolean): Promise<ActionResult> {
  return write("regles.gerer", [], ({ tenant, actor, now }) => relances.writeReminderMode(tenant, actor, enabled, now));
}
export async function saveReminderRules(rules: ReminderRules): Promise<ActionResult<{ rules: ReminderRules }>> {
  return write("regles.gerer", [], ({ tenant, actor, now }) => relances.writeReminderRules(tenant, actor, rules, now));
}
export async function saveMailAddress(address: string): Promise<ActionResult> {
  return write("regles.gerer", [], ({ tenant, actor, now }) => relances.writeMailAddress(tenant, actor, address, now));
}

// ---------------------------------------------------------------------------
// Queue

/** Saves the reviewed message; `opened`: it is about to open in the school's mail software. */
export async function saveReminderDraft(caseId: string, input: { subject: string; body: string; opened: boolean; deposit?: string | null }): Promise<ActionResult<{ draftId: string; to: string[] }>> {
  return write("eleves.gerer", [caseId], ({ tenant, actor, now }) => relances.writeDraft(tenant, caseId, actor, input, now));
}

export async function confirmReminderSent(studentId: string, draftId: string): Promise<ActionResult> {
  return write("eleves.gerer", [studentId, draftId], ({ tenant, actor, now }) => relances.writeTransmitted(tenant, studentId, draftId, actor, now));
}

export async function reportReminderNotSent(studentId: string, draftId: string, error: string | null): Promise<ActionResult> {
  return write("eleves.gerer", [studentId, draftId], ({ tenant, actor, now }) => relances.writeNotTransmitted(tenant, studentId, draftId, actor, error?.slice(0, 300) ?? null, now));
}

/**
 * Mail provider behind a small HTTP relay: POST { to, subject, body, html, replyTo } with
 * MAIL_RELAY_TOKEN as bearer, any 2xx meaning accepted. `body` is the plain text, `html` the same
 * message with its table when it asks for documents. Returns an error message, or null.
 */
async function sendThroughRelay(message: { to: string[]; subject: string; body: string; html?: string; replyTo: string | null }): Promise<string | null> {
  try {
    const response = await fetch(process.env.MAIL_RELAY_URL!, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.MAIL_RELAY_TOKEN ?? ""}` },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(15_000),
    });
    return response.ok ? null : `La messagerie a refusé l'envoi (${response.status}).`;
  } catch {
    return "La messagerie n'a pas répondu.";
  }
}

/** The e-mail with the table of the documents it asks for; undefined when it asks for none. */
async function mailHtmlOf(studentId: string, body: string, pieces: string[], now: Date): Promise<string | undefined> {
  const dossier = pieces.length > 0 ? await getStudentDossier(studentId) : null;
  return dossier ? requestMailHtml(body, dossier, pieces, now.toISOString()) : undefined;
}

/** « Envoyer », only when the direct sending is configured. A failure keeps the draft. */
export async function sendReminder(caseId: string, input: { subject: string; body: string; deposit?: string | null }): Promise<ActionResult> {
  return write("eleves.gerer", [caseId], async ({ tenant, actor, now }): Promise<ActionResult> => {
    if (!process.env.MAIL_RELAY_URL) return { ok: false, code: "non_connecte", error: "L'envoi direct n'est pas connecté." };
    const studentId = caseId.split(":")[0];
    const found = relances.readPreparation(tenant, caseId, now);
    const html = await mailHtmlOf(studentId, input.body, found.ok ? found.data.preparation.pieces : [], now);
    const saved = relances.writeDraft(tenant, caseId, actor, { ...input, opened: true }, now);
    if (!saved.ok) return saved;
    const { draftId, to } = saved.data;
    if (!relances.claimDirectSend(tenant, draftId, now)) return { ok: false, code: "en_cours", error: "Cet envoi est déjà en cours." };
    const error = await sendThroughRelay({ to, subject: input.subject.trim(), body: input.body.trim(), html, replyTo: relances.readMailAddress(tenant, now) });
    if (error) {
      relances.writeNotTransmitted(tenant, studentId, draftId, actor, error, new Date());
      return { ok: false, code: "echec", error };
    }
    return relances.writeTransmitted(tenant, studentId, draftId, actor, new Date(), "Accepté par la messagerie");
  });
}

export async function postponeReminder(caseId: string): Promise<ActionResult> {
  return write("eleves.gerer", [caseId], ({ tenant, now }) => relances.writePostponed(tenant, caseId, now));
}
export async function recordReminderCall(caseId: string, note: string): Promise<ActionResult> {
  return write("eleves.gerer", [caseId], ({ tenant, actor, now }) => relances.writeCallDone(tenant, caseId, actor, note, now));
}
export async function reportPaymentReceived(caseId: string): Promise<ActionResult> {
  return write("impayes.voir", [caseId], ({ tenant, actor, now }) => relances.writeReportedPaid(tenant, caseId, actor, now));
}
export async function cancelPaymentReceived(caseId: string): Promise<ActionResult> {
  return write("impayes.voir", [caseId], ({ tenant, actor, now }) => relances.writeNotPaid(tenant, caseId, actor, now));
}

// ---------------------------------------------------------------------------
// One student

/** Reminder state and answers of one student, for the file (« Historique »). */
export async function getStudentRelances(studentId: string): Promise<{ auto: boolean; followUp: StudentFollowUp | null; replies: ReminderReply[] }> {
  const { tenant, now } = await readContext("eleves.voir");
  return { auto: relances.readReminderRules(store.tenantState(tenant, now)).enabled, followUp: relances.readFollowUps(tenant, now).get(studentId) ?? null, replies: relances.readReminderReplies(tenant, now, studentId) };
}

export async function setRemindersPaused(studentId: string, paused: boolean): Promise<ActionResult> {
  return write("eleves.gerer", [studentId], ({ tenant, actor, now }) => relances.writePause(tenant, studentId, actor, paused, now));
}
export async function sendManualReminder(studentId: string, input: { message: string; requestId: string }, piecesOnly = false): Promise<ActionResult> {
  return write("eleves.gerer", [studentId], ({ tenant, actor, now }): ActionResult => {
    const result = relances.writeManualReminder(tenant, studentId, actor, input, now, aboutOf(piecesOnly));
    return result.ok ? { ok: true } : result;
  });
}
/**
 * « Préparer la demande » (Dossier). An e-mail leaves at once when the direct sending is configured;
 * otherwise, as for every SMS, the message is prepared and the person confirms once it is sent.
 */
export async function requestPieces(studentId: string, input: relances.PieceRequestInput): Promise<ActionResult<{ to: string[] }>> {
  return write("eleves.gerer", [studentId], async ({ tenant, actor, now }): Promise<ActionResult<{ to: string[] }>> => {
    const saved = relances.writePieceRequest(tenant, studentId, actor, input, now);
    if (!saved.ok) return saved;
    const { entryId, created, to } = saved.data;
    if (!created || input.channel !== "email" || !process.env.MAIL_RELAY_URL) return { ok: true, data: { to } };
    const error = await sendThroughRelay({ to, subject: input.subject.trim(), body: input.message.trim(), html: await mailHtmlOf(studentId, input.message, input.pieces, now), replyTo: relances.readMailAddress(tenant, now) });
    if (error) {
      relances.writeNotTransmitted(tenant, studentId, entryId, actor, error, new Date());
      return { ok: false, code: "echec", error };
    }
    const sent = relances.writeTransmitted(tenant, studentId, entryId, actor, new Date(), "Accepté par la messagerie");
    return sent.ok ? { ok: true, data: { to } } : sent;
  });
}
export async function revokeDeposit(studentId: string, requestId: string): Promise<ActionResult> {
  return write("eleves.gerer", [studentId, requestId], ({ tenant, actor, now }) => relances.writeRevokeDeposit(tenant, studentId, requestId, actor, now));
}
export async function markReplyHandled(replyId: string): Promise<ActionResult> {
  return write("eleves.gerer", [replyId], ({ tenant, actor, now }) => relances.writeReplyHandled(tenant, replyId, actor, now));
}
export async function answerReply(replyId: string, body: string): Promise<ActionResult> {
  return write("eleves.gerer", [replyId], ({ tenant, actor, now }) => relances.writeReplyAnswer(tenant, replyId, actor, body, now));
}

/** An e-mail pushed by the mail provider (src/app/api/relances/reponses/route.ts, which checks its secret). */
export function receiveReminderReply(tenant: string, input: { id: string; from: string; subject: string; body: string }): ActionResult<{ studentId: string }> {
  return relances.writeInboundReply(tenant, input, new Date());
}
