"use server";

// Server Actions of the reminders and of the administrative file. Each one hands over to the API,
// which checks the rights, then refreshes the page. A network failure rejects the call in the
// browser: useRun() catches it there and nothing typed is lost.

import * as dossier from "@/lib/api/dossier";
import { setStudentArchived } from "@/lib/api/gestion";
import * as relances from "@/lib/api/relances";
import type { PieceRequestInput } from "@/lib/mock/relances";
import type { PaperEvaluationInput } from "@/lib/paper-evaluation";
import type { AntsStatus, ConditionalPieceId, StudentDossier, StudentSituation } from "@/lib/student-dossier";
import { reminderDelays, type ReminderRules } from "@/lib/student-reminders";
import type { ActionResult, DocumentStatus } from "@/lib/types";
import { answer } from "./answer";

// ---------------------------------------------------------------------------
// Mode and rules

export async function setModeAction(enabled: boolean) {
  return answer(() => relances.setReminderMode(enabled === true));
}
export async function saveRulesAction(rules: ReminderRules) {
  return answer(() => relances.saveReminderRules(rules));
}
export async function testRulesAction(rules: ReminderRules) {
  return answer(() => relances.testReminderRules(rules), false);
}
export async function saveMailAddressAction(address: string) {
  return answer(() => relances.saveMailAddress(String(address)));
}

// ---------------------------------------------------------------------------
// One student

export async function manualDraftAction(studentId: string, piecesOnly = false) {
  return answer(() => relances.getManualDraft(String(studentId), piecesOnly === true), false);
}
export async function sendManualAction(studentId: string, input: { message: string; requestId: string }, piecesOnly = false) {
  return answer(() => relances.sendManualReminder(studentId, { message: String(input.message), requestId: String(input.requestId) }, piecesOnly === true));
}
/** `refreshed` false: from a form being typed in, which a refresh would empty. */
export async function pauseAction(studentId: string, paused: boolean, refreshed = true) {
  return answer(() => relances.setRemindersPaused(studentId, paused === true), refreshed);
}

/** The message to review, with how it can leave: directly, or from the school's own mailbox. */
export async function preparationAction(target: { caseId: string } | { studentId: string; piecesOnly?: boolean }) {
  return answer(async () => {
    const found = "caseId" in target ? await relances.getPreparation(String(target.caseId)) : await relances.getForcedPreparation(String(target.studentId), target.piecesOnly === true);
    if (!found.ok) return found;
    const { preparation } = found.data;
    const { mailAddress, directSend } = await relances.getReminderRules();
    // The table of the documents asked for, as in « Dossier ».
    const file = preparation.pieces.length > 0 ? await dossier.getStudentDossier(preparation.studentId) : null;
    return { ok: true as const, data: { preparation, dossier: file, mailAddress, directSend } };
  }, false);
}

// ---------------------------------------------------------------------------
// Queue

export async function saveDraftAction(caseId: string, input: { subject: string; body: string; opened: boolean; deposit?: string | null }) {
  return answer(() => relances.saveReminderDraft(caseId, { subject: String(input.subject), body: String(input.body), opened: input.opened === true, deposit: input.deposit ? String(input.deposit) : null }));
}
export async function confirmSentAction(studentId: string, draftId: string) {
  return answer(() => relances.confirmReminderSent(studentId, draftId));
}
export async function notSentAction(studentId: string, draftId: string, error: string | null) {
  return answer(() => relances.reportReminderNotSent(studentId, draftId, error === null ? null : String(error)));
}
export async function sendDirectAction(caseId: string, input: { subject: string; body: string; deposit?: string | null }) {
  return answer(() => relances.sendReminder(caseId, { subject: String(input.subject), body: String(input.body), deposit: input.deposit ? String(input.deposit) : null }));
}
export async function postponeAction(caseId: string) {
  return answer(() => relances.postponeReminder(caseId));
}
export async function callDoneAction(caseId: string, note: string) {
  return answer(() => relances.recordReminderCall(caseId, String(note)));
}
export async function paymentReceivedAction(caseId: string) {
  return answer(() => relances.reportPaymentReceived(caseId));
}
export async function notPaidAction(caseId: string) {
  return answer(() => relances.cancelPaymentReceived(caseId));
}
export async function replyHandledAction(replyId: string) {
  return answer(() => relances.markReplyHandled(replyId));
}
export async function answerReplyAction(replyId: string, body: string) {
  return answer(() => relances.answerReply(replyId, String(body)));
}

// ---------------------------------------------------------------------------
// Administrative file

export async function dossierAction(studentId: string) {
  return answer(async (): Promise<ActionResult<{ dossier: StudentDossier }>> => {
    const found = await dossier.getStudentDossier(String(studentId));
    return found ? { ok: true, data: { dossier: found } } : { ok: false, code: "introuvable", error: "Élève introuvable." };
  }, false);
}
export async function revealNephAction(studentId: string) {
  return answer(() => dossier.revealNeph(String(studentId)), false);
}
export async function searchStudentsAction(q: string) {
  return dossier.searchStudents(String(q));
}
export async function saveNephAction(studentId: string, neph: string) {
  return answer(() => dossier.saveNeph(studentId, String(neph)));
}
export async function antsStatusAction(studentId: string, status: AntsStatus) {
  return answer(() => dossier.setAntsStatus(studentId, status));
}
export async function ephotoAction(studentId: string, code: string) {
  return answer(() => dossier.saveEphotoCode(studentId, String(code)));
}
export async function pieceStatusAction(studentId: string, pieceId: string, status: DocumentStatus, reason = "", paper = false) {
  return answer(() => dossier.setPieceStatus(studentId, pieceId, status, String(reason), paper === true));
}
export async function requirePieceAction(studentId: string, pieceId: ConditionalPieceId) {
  return answer(() => dossier.requirePiece(studentId, pieceId));
}
/** `refreshed`: see pauseAction. */
export async function situationAction(studentId: string, key: keyof StudentSituation, value: boolean, refreshed = true) {
  return answer(() => dossier.setSituation(studentId, key, value === true), refreshed);
}
export async function birthDateAction(studentId: string, birthDate: string) {
  return answer(() => dossier.saveBirthDate(studentId, String(birthDate)));
}
export async function paperEvaluationAction(studentId: string, input: PaperEvaluationInput, refreshed = true) {
  const text = (key: Exclude<keyof PaperEvaluationInput, "confirmed">) => String(input[key] ?? "");
  return answer(() => dossier.savePaperEvaluation(studentId, { date: text("date"), hours: text("hours"), evaluator: text("evaluator"), role: text("role"), support: text("support"), confirmed: input.confirmed === true }), refreshed);
}
export async function activateLivretAction(studentId: string) {
  return answer(() => dossier.activateLivret(studentId));
}
export async function requestPiecesAction(studentId: string, input: PieceRequestInput) {
  return answer(() => relances.requestPieces(studentId, {
    requestId: String(input.requestId), channel: input.channel, pieces: Array.isArray(input.pieces) ? input.pieces.map(String) : [],
    subject: String(input.subject), message: String(input.message), remindIn: reminderDelays.find((days) => days === input.remindIn) ?? null,
    deposit: input.deposit === null ? null : String(input.deposit),
  }));
}
export async function revokeDepositAction(studentId: string, requestId: string) {
  return answer(() => relances.revokeDeposit(studentId, requestId));
}
export async function validateDossierAction(studentId: string) {
  return answer(() => dossier.validateDossier(studentId));
}
export async function inactiveAction(studentId: string, inactive: boolean) {
  return answer(() => dossier.setStudentInactive(studentId, inactive === true));
}
export async function archiveAction(studentId: string, archived: boolean) {
  return answer(() => setStudentArchived(String(studentId), archived === true));
}
