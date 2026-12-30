// Reminder engine: thresholds, calendar, what counts as sent, reported payments, recipients.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { readDeposit, writeDeposit } from "@/lib/mock/deposit-links";
import * as relances from "@/lib/mock/relances";
import { computeBalance, tenantState, type StudentRecord, type TenantState } from "@/lib/mock/store";
import { defaultReminderRules, nextAllowedSlot, nextReminderStep, normalizeReminderRules, reminderSequence } from "@/lib/student-reminders";

const SCHOOL = "dupont";
/** Wednesday 23 December 2026, 11:00 in Paris. */
const NOW = new Date("2026-12-23T10:00:00Z");
const DAY = 86_400_000;
const plus = (days: number) => new Date(NOW.getTime() + days * DAY);
const paris = (date: Date) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }).format(date);

let t: TenantState;
let romain: StudentRecord;

/** Leaves one student with nothing to remind, so that each test adds its own reason. */
function clean(s: StudentRecord): StudentRecord {
  s.installments = [];
  s.journal = [];
  s.requiredDocuments = s.requiredDocuments.map((d) => ({ ...d, status: "valide" }));
  s.profile = { ...s.profile, neph: "123456789012", nephStatus: "attribue" };
  return s;
}
function owe(s: StudentRecord, amount: number, daysLate = 10): void {
  s.installments = [{ id: `ech-${s.profile.id}`, label: "Échéance", amount, hours: 0, dueAt: plus(-daysLate).toISOString(), status: "a_venir" }];
}
const mine = (now = NOW, s = romain) => relances.readRemindersDay(SCHOOL, now).queue.filter((x) => x.studentId === s.profile.id);
const caseOf = (s = romain) => `${s.profile.id}:impaye`;
function ok<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  assert.ok(result.ok, JSON.stringify(result));
  return result as Extract<T, { ok: true }>;
}
function send(now: Date, s = romain): string {
  const { data } = ok(relances.writeDraft(SCHOOL, caseOf(s), "Claire", { subject: "Votre paiement", body: "Bonjour", opened: true }, now));
  ok(relances.writeTransmitted(SCHOOL, s.profile.id, data.draftId, "Claire", now));
  return data.draftId;
}

beforeEach(() => {
  (globalThis as unknown as { __aeTenantStates: Map<string, unknown> }).__aeTenantStates.clear();
  t = tenantState(SCHOOL, NOW);
  romain = clean(t.students.get("s-romain")!);
});

test("impayé : 49,99 € ne déclenche rien, 50 € déclenche, le jour même de l'échéance non", () => {
  owe(romain, 49.99);
  assert.equal(mine().length, 0);
  owe(romain, 50);
  assert.equal(mine()[0].action, "1er email");
  owe(romain, 50, 0);
  assert.equal(mine().length, 0);
});

test("encaissement manuel : signalé au bureau, jamais dans la file d'envoi", () => {
  owe(romain, 120);
  romain.installments[0].manual = true;
  assert.equal(mine().length, 0);
  const [task] = relances.readRemindersDay(SCHOOL, NOW).toHandle.filter((x) => x.studentId === "s-romain");
  assert.match(task.action, /Encaissement manuel/);
});

test("forfait : 3 h restantes et 0 h sont deux scénarios distincts, 3,5 h aucun", () => {
  romain.payments = [];
  const { consumedHours } = computeBalance(t, "s-romain", NOW);
  assert.ok(consumedHours > 0);
  const summary = (left: number) => {
    romain.package = { ...romain.package!, hours: consumedHours + left };
    return mine()[0]?.summary;
  };
  assert.equal(summary(3.5), undefined);
  assert.match(summary(3), /^Forfait bientôt épuisé · 3/);
  assert.equal(summary(0), "Forfait épuisé");
});

test("créneaux : dimanche et soir passent au prochain jour autorisé à 9 h", () => {
  const rules = defaultReminderRules();
  assert.equal(paris(nextAllowedSlot(rules, new Date("2026-12-27T10:00:00Z"))), "lun. 28/12 09:00");
  assert.equal(paris(nextAllowedSlot(rules, new Date("2026-12-23T18:30:00Z"))), "jeu. 24/12 09:00");
  assert.equal(paris(nextAllowedSlot(rules, new Date("2026-12-23T05:00:00Z"))), "mer. 23/12 09:00");
  assert.equal(nextAllowedSlot(rules, NOW), NOW);
});

test("rythmes : 1, 2, 3 et 3 messages, appel sauf « Une fois »", () => {
  const shape = (r: Parameters<typeof reminderSequence>[0]) => reminderSequence(r).map((s) => `${s.kind}+${s.afterDays}`).join(" ");
  assert.equal(shape("une_fois"), "email+0");
  assert.equal(shape("doux"), "email+0 email+15 appel+15");
  assert.equal(shape("normal"), "email+0 email+7 email+7 appel+7");
  assert.equal(shape("rapide"), "email+0 email+3 email+3 appel+3");
});

test("rapide : la théorie dit 3 jours, l'envoi attend 7 jours et le dit", () => {
  const step = nextReminderStep(defaultReminderRules(), "rapide", { triggerAt: plus(-5), sentAt: [NOW], lastAnySentAt: NOW, postponedUntil: null, callDone: false })!;
  assert.equal(paris(step.theoreticalAt), "sam. 26/12 09:00");
  assert.equal(paris(step.at), "mer. 30/12 09:00");
  assert.match(step.shift!, /7 jours/);
});

test("brouillon, ouverture et report ne comptent pas ; la confirmation compte une fois", () => {
  owe(romain, 300);
  const draft = ok(relances.writeDraft(SCHOOL, caseOf(), "Claire", { subject: "Objet", body: "Texte", opened: false }, NOW));
  assert.equal(ok(relances.readPreparation(SCHOOL, caseOf(), NOW)).data.preparation.body, "Texte");
  assert.equal(relances.writeTransmitted(SCHOOL, "s-romain", draft.data.draftId, "Claire", NOW).ok, false);
  const opened = ok(relances.writeDraft(SCHOOL, caseOf(), "Claire", { subject: "Objet", body: "Texte", opened: true }, NOW));
  assert.equal(opened.data.draftId, draft.data.draftId);
  assert.equal(mine()[0].action, "1er email");
  ok(relances.writeTransmitted(SCHOOL, "s-romain", opened.data.draftId, "Claire", NOW));
  ok(relances.writeTransmitted(SCHOOL, "s-romain", opened.data.draftId, "Claire", NOW));
  assert.equal(t.reminders!.cases[caseOf()].sent.length, 1);
  assert.equal(romain.journal!.length, 1);
  assert.equal(mine().length, 0);
  assert.equal(mine(plus(7))[0].action, "2e email");
});

test("après trois messages, un appel du bureau puis plus rien", () => {
  owe(romain, 300);
  for (const days of [0, 7, 14]) send(plus(days));
  const day = relances.readRemindersDay(SCHOOL, plus(21));
  assert.equal(day.toHandle.find((x) => x.studentId === "s-romain")?.action, "Appel du bureau");
  ok(relances.writeCallDone(SCHOOL, caseOf(), "Claire", "", plus(21)));
  assert.equal(relances.readRemindersDay(SCHOOL, plus(40)).later.find((x) => x.studentId === "s-romain")?.next, "Séquence terminée");
});

test("« Demain » reporte au prochain créneau autorisé, sans consommer de tentative", () => {
  owe(romain, 300);
  const saturday = new Date("2026-12-26T10:00:00Z");
  assert.equal(mine(saturday).length, 1);
  ok(relances.writePostponed(SCHOOL, caseOf(), saturday));
  assert.equal(mine(saturday).length, 0);
  assert.equal(mine(new Date("2026-12-28T10:00:00Z"))[0].action, "1er email");
});

test("7 jours : un autre motif attend aussi, et l'envoi hors plage est refusé", () => {
  owe(romain, 300);
  send(NOW);
  romain.requiredDocuments[0].status = "manquant";
  romain.profile.enrolledAt = plus(-30).toISOString();
  assert.equal(mine(plus(1)).length, 0);
  assert.match(relances.readRemindersDay(SCHOOL, plus(1)).later.find((x) => x.key === "s-romain:dossier")!.next, /30\/12|30 déc/);
  const evening = new Date("2027-01-05T20:00:00Z");
  const refused = relances.writeDraft(SCHOOL, "s-romain:impaye", "Claire", { subject: "O", body: "T", opened: true }, evening);
  assert.equal(refused.ok ? "" : refused.code, "attente");
});

test("paiement signalé : file et attente, partiel recalculé, solde arrêté", () => {
  owe(romain, 340);
  const before = relances.readRemindersDay(SCHOOL, NOW);
  ok(relances.writeReportedPaid(SCHOOL, caseOf(), "Claire", NOW));
  ok(relances.writeReportedPaid(SCHOOL, caseOf(), "Claire", NOW));
  const after = relances.readRemindersDay(SCHOOL, NOW);
  assert.equal(after.queue.length, before.queue.length - 1);
  assert.equal(after.payments.length, 1);
  assert.equal(romain.payments.some((p) => p.amount === 340), false);
  ok(relances.writeNotPaid(SCHOOL, caseOf(), "Claire", NOW));
  assert.equal(relances.readRemindersDay(SCHOOL, NOW).queue.length, before.queue.length);
  ok(relances.writeReportedPaid(SCHOOL, caseOf(), "Claire", NOW));
  romain.installments[0].amount = 140;
  assert.match(mine()[0].summary, /140/);
  assert.equal(relances.readRemindersDay(SCHOOL, NOW).payments.length, 0);
  romain.installments = [];
  const settled = relances.readRemindersDay(SCHOOL, NOW);
  assert.equal(settled.stoppedToday, 1);
  assert.equal(mine().length, 0);
});

test("un brouillon périmé disparaît quand le montant change", () => {
  owe(romain, 340);
  ok(relances.writeDraft(SCHOOL, caseOf(), "Claire", { subject: "O", body: "Vous devez 340 €", opened: false }, NOW));
  romain.installments[0].amount = 200;
  const { preparation } = ok(relances.readPreparation(SCHOOL, caseOf(), NOW)).data;
  assert.equal(preparation.draft, null);
  assert.match(preparation.body, /200/);
});

test("mode manuel : file vide, reprise sans doublon ni rafale", () => {
  owe(romain, 300);
  send(NOW);
  const later = relances.readRemindersDay(SCHOOL, plus(1)).queue.length;
  ok(relances.writeReminderMode(SCHOOL, "Claire", false, plus(1)));
  const manual = relances.readRemindersDay(SCHOOL, plus(1));
  assert.deepEqual([manual.queue.length, manual.toHandle.length, manual.postponed], [0, 0, 0]);
  assert.equal(relances.readPreparation(SCHOOL, caseOf(), plus(1)).ok, false);
  ok(relances.writeReminderMode(SCHOOL, "Claire", true, plus(1)));
  assert.equal(relances.readRemindersDay(SCHOOL, plus(1)).queue.length, later);
  assert.equal(mine(plus(30)).length, 1);
});

test("exclusions : pause, archivage, adresse fictive ou invalide", () => {
  owe(romain, 300);
  ok(relances.writePause(SCHOOL, "s-romain", "Claire", true, NOW));
  assert.equal(mine().length, 0);
  assert.equal(relances.readForcedCaseId(SCHOOL, "s-romain", NOW).ok, false);
  ok(relances.writePause(SCHOOL, "s-romain", "Claire", false, NOW));
  for (const email of ["romain@example.com", "sansmail@ecole.fr", "romain.fr", ""]) {
    romain.profile = { ...romain.profile, email };
    assert.equal(mine().length, 0, email);
    assert.equal(relances.readRemindersDay(SCHOOL, NOW).toHandle.some((x) => x.studentId === "s-romain"), true);
    const refused = relances.writeDraft(SCHOOL, caseOf(), "Claire", { subject: "O", body: "T", opened: true }, NOW);
    assert.equal(refused.ok ? "" : refused.code, "destinataire");
  }
  romain.profile = { ...romain.profile, email: "romain@exemple.fr", archived: true };
  assert.equal(relances.readRemindersDay(SCHOOL, NOW).queue.some((x) => x.studentId === "s-romain"), false);
});

test("mineur : élève et représentant, devis au représentant seul ; majeur sans parent", () => {
  owe(romain, 300);
  assert.deepEqual(ok(relances.readPreparation(SCHOOL, caseOf(), NOW)).data.preparation.recipients.map((r) => r.role), ["eleve"]);
  const thea = clean(t.students.get("s-thea")!);
  owe(thea, 300);
  assert.deepEqual(ok(relances.readPreparation(SCHOOL, caseOf(thea), NOW)).data.preparation.recipients.map((r) => r.role), ["eleve", "representant_legal"]);
  thea.profile = { ...thea.profile, legalGuardian: null };
  const partial = ok(relances.readPreparation(SCHOOL, caseOf(thea), NOW)).data.preparation;
  assert.equal(partial.recipients[1].problem, "Représentant légal à renseigner");
  send(NOW, thea);
  assert.equal(thea.journal![0].delivery, "partiel");
  relances.readReminderRules(t).rules.devis.active = true;
  clean(t.students.get("s-lea")!);
  const quote = relances.readRemindersDay(SCHOOL, plus(3)).queue.find((x) => x.studentId === "s-lea" && x.group === "devis");
  assert.ok(quote);
  assert.deepEqual(ok(relances.readPreparation(SCHOOL, quote.caseId, plus(3))).data.preparation.recipients.map((r) => r.role), ["representant_legal"]);
  romain.profile = { ...romain.profile, birthDate: "" };
  assert.match(ok(relances.readPreparation(SCHOOL, caseOf(), NOW)).data.preparation.problem!, /Date de naissance/);
});

test("relance manuelle : vrai message interne, une trace par envoi même répété", () => {
  owe(romain, 300);
  const count = () => romain.messages?.filter((m) => m.body === "Bonjour Romain").length ?? 0;
  const input = { message: "Bonjour Romain", requestId: "abcdefgh-1" };
  ok(relances.writeManualReminder(SCHOOL, "s-romain", "Claire", input, NOW));
  ok(relances.writeManualReminder(SCHOOL, "s-romain", "Claire", input, NOW));
  assert.equal(count(), 1);
  assert.equal(romain.journal!.length, 1);
  assert.equal(romain.journal![0].channel, "Messagerie interne");
  assert.equal(relances.writeManualReminder(SCHOOL, "s-romain", "Claire", { message: " ", requestId: "abcdefgh-2" }, NOW).ok, false);
});

test("relance des pièces : ne parle que des pièces, même avec un impayé", () => {
  owe(romain, 300);
  const [document] = romain.requiredDocuments;
  document.status = "manquant";
  assert.ok(relances.readManualDraft(SCHOOL, "s-romain", NOW)!.reasons.includes("impaye"));
  const draft = relances.readManualDraft(SCHOOL, "s-romain", NOW, "pieces")!;
  assert.deepEqual(draft.reasons, ["pieces"]);
  assert.ok(draft.body.includes(document.label));
  assert.doesNotMatch(draft.body, /300/);
});

test("relance des pièces par e-mail : une pièce par ligne, le lien vit avec elle", () => {
  const piece = (id: string) => romain.requiredDocuments.find((d) => d.id === id)!;
  for (const d of romain.requiredDocuments) d.requestedAt = plus(-10).toISOString();
  Object.assign(piece("doc-identite"), { status: "manquant" });
  Object.assign(piece("doc-domicile"), { status: "refuse" });
  romain.profile = { ...romain.profile, neph: null };
  const caseId = "s-romain:dossier";
  const prepared = () => ok(relances.readPreparation(SCHOOL, caseId, NOW)).data.preparation;
  assert.deepEqual(prepared().pieces.toSorted(), ["doc-domicile", "doc-identite"]);
  const list = "1. Pièce d’identité en cours de validité\n2. Justificatif de domicile (à corriger)";
  assert.ok(prepared().body.includes(`il nous manque encore : numéro NEPH et les deux pièces suivantes.\n\n${list}\n\nVous pouvez`), prepared().body);
  // The school's own wording, whatever the place of the variable.
  relances.readReminderRules(t).templates.dossier.message = "Il manque {elements}, merci.";
  assert.equal(prepared().body, `Il manque numéro NEPH et les deux pièces suivantes, merci.\n\n${list}`);
  relances.readReminderRules(t).templates.dossier.message = "Dossier à compléter.";
  assert.equal(prepared().body, "Dossier à compléter.");

  const token = "r".repeat(32);
  const save = (opened: boolean, deposit: string | null) => relances.writeDraft(SCHOOL, caseId, "Claire", { subject: "Dossier", body: "Texte", opened, deposit }, NOW);
  assert.equal(save(true, "trop-court").ok, false);
  const { draftId } = ok(save(false, token)).data;
  ok(save(true, null));
  ok(relances.writeNotTransmitted(SCHOOL, "s-romain", draftId, "Claire", null, NOW));
  ok(save(true, token));
  assert.equal(readDeposit(SCHOOL, token, NOW).state, "ouvert");
  const other = clean(t.students.get("s-thea")!);
  Object.assign(other.requiredDocuments[0], { status: "manquant", requestedAt: plus(-10).toISOString() });
  assert.equal(relances.writeDraft(SCHOOL, "s-thea:dossier", "Claire", { subject: "Dossier", body: "Texte", opened: true, deposit: token }, NOW).ok, false);

  // Everything comes in through the link before the office says that the message left.
  romain.profile = { ...romain.profile, neph: "123456789012" };
  const file = () => ({ version: crypto.randomUUID(), fileName: "piece.pdf", kind: "pdf" as const, bytes: new TextEncoder().encode("%PDF-1.4") });
  for (const id of ["doc-identite", "doc-domicile"]) ok(writeDeposit(SCHOOL, token, id, file(), NOW));
  relances.readRemindersDay(SCHOOL, NOW);
  assert.equal(relances.readPreparation(SCHOOL, caseId, NOW).ok, false);
  assert.equal(readDeposit(SCHOOL, token, NOW).state, "ouvert");
});

test("réponses : e-mail rattaché une seule fois à la bonne relance, inconnu refusé", () => {
  owe(romain, 300);
  send(NOW);
  const mail = { id: "msg-1", from: `Romain Lemoine <${romain.profile.email}>`, subject: "Re : Votre paiement", body: "Je paie demain" };
  ok(relances.writeInboundReply(SCHOOL, mail, plus(1)));
  ok(relances.writeInboundReply(SCHOOL, mail, plus(1)));
  assert.equal(relances.readReminderReplies(SCHOOL, plus(1), "s-romain").length, 1);
  assert.equal(relances.writeInboundReply(SCHOOL, { ...mail, id: "msg-2", from: "autre@exemple.fr" }, plus(1)).ok, false);
});

test("« Tester sans envoyer » ne change rien", () => {
  owe(romain, 60);
  relances.readRemindersDay(SCHOOL, NOW);
  const before = JSON.stringify([t.reminders, t.settings.rules.reminders, romain.journal, t.audit.length]);
  const rules = { ...defaultReminderRules(), minAmount: 61 };
  const students = () => ok(relances.simulateReminders(SCHOOL, rules, NOW)).data.simulation.find((x) => x.reason === "impaye")!.students;
  assert.equal(students().some((s) => s.studentId === "s-romain"), false);
  rules.minAmount = 60;
  assert.equal(students().some((s) => s.studentId === "s-romain"), true);
  assert.equal(JSON.stringify([t.reminders, t.settings.rules.reminders, romain.journal, t.audit.length]), before);
});

test("réglages : anciens choix repris, erreurs signalées sans rien enregistrer", () => {
  const rule = { automatic: true, days: 7, channel: "E-mail" };
  const old = { enabled: true, inactivityDays: 28, impaye: rule, heures: rule, pieces: rule };
  assert.equal(normalizeReminderRules(old).rules.inactivite.days, 15);
  const kept = normalizeReminderRules({ ...old, inactivityDays: 40, impaye: { ...rule, automatic: false, days: 3 } });
  assert.deepEqual([kept.enabled, kept.rules.impaye.active, kept.rules.impaye.rhythm, kept.rules.inactivite.days], [true, false, "rapide", 40]);
  const bad = relances.writeReminderRules(SCHOOL, "Claire", { ...defaultReminderRules(), sendDays: [0], minAmount: 0 }, NOW);
  assert.deepEqual(bad.ok ? [] : Object.keys(bad.fieldErrors!).sort(), ["minAmount", "sendDays"]);
  assert.equal(relances.readReminderRules(t).minAmount, 50);
});
