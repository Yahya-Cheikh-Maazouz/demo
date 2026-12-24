// Student file: partial payments, lesson reports and their two signatures, exam blockers.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import * as administratif from "@/lib/mock/administratif";
import { officeContext } from "@/lib/mock/instructor-office";
import * as lessons from "@/lib/mock/lesson-file";
import { writeCreateLessons } from "@/lib/mock/planning-staff";
import { readStudentDue } from "@/lib/mock/student-directory";
import { accountOf, accountPayments } from "@/features/eleves/student-account";
import { buildStudentHistory } from "@/features/eleves/student-history";
import { findUserById, readStudentFile, tenantState, writeCashEntry, writeReviewCashEntry, type StudentRecord, type TenantState } from "@/lib/mock/store";
import { isEffectiveContact } from "@/lib/student-reminders";
import type { Lesson } from "@/lib/types";

const SCHOOL = "dupont";
/** Wednesday 23 December 2026, 11:00 in Paris. */
const NOW = new Date("2026-12-23T10:00:00Z");
const DRAWING = { format: "strokes", strokes: [[[0.1, 0.2], [0.4, 0.6], [0.6, 0.3], [0.9, 0.5]]] };
const REPORT = { skills: [{ code: "C1" as const, label: "Installation et commandes", percent: 82 }], comment: "Bonne installation.", nextGoal: "Giratoires" };
const CLAIRE = { name: "Claire Dupont" };

let t: TenantState;
let jules: StudentRecord;
let lesson: Lesson;

function ok<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  assert.ok(result.ok, JSON.stringify(result));
  return result as Extract<T, { ok: true }>;
}
const code = (result: { ok: boolean; code?: string }) => (result.ok ? "ok" : result.code);
const sheet = (id = lesson.id) => lessons.readLessonSheets(SCHOOL, "u-jules", NOW).find((s) => s.id === id)!;
const instructor = () => ({ role: "instructor" as const, id: lesson.instructor!.id, name: "Sophie Laurent" });
const student = { role: "student" as const, id: "u-jules", name: "Jules Durand" };

beforeEach(() => {
  (globalThis as unknown as { __aeTenantStates: Map<string, unknown> }).__aeTenantStates.clear();
  t = tenantState(SCHOOL, NOW);
  jules = t.students.get("u-jules")!;
  lesson = t.lessons.filter((l) => l.studentId === "u-jules" && l.status === "effectue").sort((a, b) => b.start.localeCompare(a.start))[0];
});

test("bilan : une seule signature ne publie rien, les deux publient une seule fois une version figée", () => {
  ok(lessons.writeLessonReport(SCHOOL, lesson.id, REPORT, CLAIRE, NOW));
  assert.equal(sheet().signatures.student, null);
  assert.equal(lessons.hideHeldReports(SCHOOL, [lesson], NOW)[0].report, undefined);

  assert.equal(code(lessons.writeSignLesson(SCHOOL, lesson.id, instructor(), { format: "strokes", strokes: [] }, NOW)), "invalide");
  assert.equal(ok(lessons.writeSignLesson(SCHOOL, lesson.id, instructor(), DRAWING, NOW)).data.published, false);
  assert.equal(sheet().publishedAt, null);
  assert.equal(code(lessons.writeLessonReport(SCHOOL, lesson.id, REPORT, CLAIRE, NOW)), "signe");
  assert.equal(code(lessons.writeSignLesson(SCHOOL, lesson.id, instructor(), DRAWING, NOW)), "deja_signe");
  assert.equal(code(lessons.writeSignLesson(SCHOOL, lesson.id, { ...student, id: "s-lea" }, DRAWING, NOW)), "introuvable");

  const before = jules.messages?.length ?? 0;
  assert.equal(ok(lessons.writeSignLesson(SCHOOL, lesson.id, student, DRAWING, NOW)).data.published, true);
  assert.equal(jules.messages!.filter((m) => m.subject === "Votre bilan de leçon est disponible").length, 1);
  assert.ok(jules.messages!.length > before);
  assert.ok(lessons.hideHeldReports(SCHOOL, [lesson], NOW)[0].report);

  lesson.report = { ...lesson.report!, observations: "Autre texte", at: "2026-12-23T12:00:00.000Z" };
  assert.equal(sheet().comment, "Bonne installation.");
  assert.deepEqual(sheet().additions.map((a) => a.text), ["Autre texte"]);
});

test("schéma : bonne leçon, pas de doublon, retrait sans perte, version signée intacte", () => {
  const { state } = officeContext(SCHOOL, NOW);
  const drawing = state.schemas.find((x) => x.studentId === "u-jules")!;
  drawing.lessonId = null;
  const mine = sheet().schemas.length;
  ok(lessons.writeLinkSchema(SCHOOL, lesson.id, { schemaId: drawing.id, title: "Mon dessin" }, CLAIRE, NOW));
  ok(lessons.writeLinkSchema(SCHOOL, lesson.id, { templateId: "carrefour-feux", title: "Priorités" }, CLAIRE, NOW));
  assert.equal(code(lessons.writeLinkSchema(SCHOOL, lesson.id, { templateId: "carrefour-feux", title: "Encore" }, CLAIRE, NOW)), "doublon");
  assert.equal(sheet().schemas.length, mine + 2);
  assert.ok(lessons.readLessonSheets(SCHOOL, "u-jules", NOW).every((s) => s.id === lesson.id || !s.schemas.some((x) => x.title === "Priorités")));

  ok(lessons.writeUnlinkSchema(SCHOOL, lesson.id, drawing.id, CLAIRE, NOW));
  assert.equal(drawing.lessonId, null);
  assert.ok(state.schemas.includes(drawing));

  ok(lessons.writeLessonReport(SCHOOL, lesson.id, REPORT, CLAIRE, NOW));
  ok(lessons.writeSignLesson(SCHOOL, lesson.id, instructor(), DRAWING, NOW));
  ok(lessons.writeSignLesson(SCHOOL, lesson.id, student, DRAWING, NOW));
  const signed = sheet().schemas.find((x) => x.title === "Priorités")!;
  assert.equal(code(lessons.writeUnlinkSchema(SCHOOL, lesson.id, signed.id, CLAIRE, NOW)), "signe");
  ok(lessons.writeLinkSchema(SCHOOL, lesson.id, { templateId: "giratoire-2-voies", title: "Après" }, CLAIRE, NOW));
  assert.equal(sheet().schemas.find((x) => x.title === "Après")!.afterSignature, true);
});

test("leçon planifiée : préparée sans note, ni signature, ni heure", () => {
  const planned = t.lessons.find((l) => l.studentId === "u-jules" && l.status === "confirme" && l.start > NOW.toISOString())!;
  ok(lessons.writeLessonPlan(SCHOOL, planned.id, { skills: [{ code: "C3", label: "Insertion sur voie rapide" }], instruction: "Angles morts" }, CLAIRE, NOW));
  const s = sheet(planned.id);
  assert.deepEqual([s.done, s.skills[0].percent, s.instruction, s.signatures.student], [false, null, "Angles morts", null]);
  assert.equal(code(lessons.writeLessonReport(SCHOOL, planned.id, REPORT, CLAIRE, NOW)), "non_effectuee");
  assert.equal(code(lessons.writeSignLesson(SCHOOL, planned.id, student, DRAWING, NOW)), "non_effectuee");
});

test("factures : 1 680 € − 1 200 € = 480 €, règlement partiel, espèces plafonnées, chèque en portefeuille", () => {
  const actor = findUserById("u-gerant") ?? { ...jules.profile, id: "u-gerant", role: "gerant" as const };
  const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
  jules.installments = [];
  const invoice = (cents: number, minutes: number) =>
    ok(administratif.writeCreateBillingDocument(SCHOOL, actor as never, {
      kind: "facture", client: { kind: "eleve", refId: "u-jules", name: "Jules Durand", address: "1 rue de Paris\n75011 Paris", email: null, phone: null } as never,
      issuedOn: "2026-12-23", title: "Formation", lines: [{ label: "Formation", quantity: 1, unitPriceHt: cents, vatRate: 0 }] as never, validityDays: null, note: null, draft: false,
    }, at(minutes))).data.document.number;
  const pay = (number: string, method: "carte" | "cheque" | "especes", amount?: number, minutes = 10) =>
    administratif.writeBillingOperation(SCHOOL, actor as never, number, { op: "payer", method, amount }, at(minutes));
  const [a, b, c, d] = [5000, 61940, 50530, 50530].map(invoice);
  for (const number of [a, b, c]) ok(pay(number, "carte"));
  ok(pay(d, "cheque", 2530));

  const docs = administratif.readStudentBillingDocuments(SCHOOL, "u-jules", at(11)).filter((x) => [a, b, c, d].includes(x.number));
  const total = docs.reduce((sum, x) => sum + x.totals.totalTtc, 0);
  const left = docs.reduce((sum, x) => sum + x.left!, 0);
  assert.deepEqual([total, total - left, left], [168000, 120000, 48000]);
  const last = docs.find((x) => x.number === d)!;
  assert.deepEqual([last.status, last.payment, last.payments![0].bankedAt], ["a_payer", null, null]);
  // The screen, the statement and the list of students show the same figures.
  const bills = administratif.readAllBillingDocuments(SCHOOL, at(11)).filter((x) => [a, b, c, d].includes(x.number));
  const account = accountOf(bills, readStudentDue(SCHOOL, "u-jules", at(11)));
  assert.deepEqual([account.billed, account.received, account.left, account.notInvoiced], [168000, 120000, 48000, 0]);
  assert.deepEqual(accountPayments(bills, []).map((p) => [p.method, p.amount]).sort(), [["carte", 5000], ["carte", 50530], ["carte", 61940], ["cheque", 2530]].sort());

  assert.equal(code(pay(d, "carte", 48001)), "invalide");
  assert.equal(code(pay(d, "carte", 0)), "invalide");
  ok(administratif.writeBillingOperation(SCHOOL, actor as never, d, { op: "remettre", paymentId: last.payments![0].id }, at(12)));
  assert.equal(code(administratif.writeBillingOperation(SCHOOL, actor as never, d, { op: "remettre", paymentId: last.payments![0].id }, at(12))), "etat");
  ok(pay(d, "carte", 48000, 13));
  assert.equal(administratif.readStudentBillingDocuments(SCHOOL, "u-jules", at(14)).find((x) => x.number === d)!.status, "payee");

  const big = invoice(150000, 20);
  assert.equal(code(pay(big, "especes", 100001, 21)), "invalide");
  ok(pay(big, "especes", 60000, 21));
  assert.equal(code(pay(big, "especes", 50000, 22)), "invalide");
});

test("examen : refusé côté serveur tant qu'un prérequis manque, permis dès que tout est contrôlé", () => {
  const book = () =>
    writeCreateLessons(SCHOOL, { ...jules.profile, role: "gerant" } as never, {
      studentId: "u-jules", motifs: ["examen"], adminTopic: null, date: "2027-01-12", startTime: "10:00", durationMinutes: 60, status: "confirme",
      instructorId: "i-sophie", vehicle: "auto", meetingPoint: "", office: "", licence: "", gearbox: null, series: null, financialException: false,
    }, { allowException: false }, NOW);
  jules.profile = { ...jules.profile, neph: null };
  assert.equal(code(book()), "dossier_bloque");
  jules.profile = { ...jules.profile, neph: "123456789012", nephStatus: "attribue" };
  jules.requiredDocuments = jules.requiredDocuments.map((d) => ({ ...d, status: "valide" }));
  jules.requiredDocuments[0].status = "en_verification";
  assert.match((book() as { error: string }).error, /à contrôler/);
  jules.requiredDocuments[0].status = "valide";
  assert.notEqual(code(book()), "dossier_bloque");
});

test("historique : un événement par fait, brouillon jamais « dernier contact », montants cachés sans droit", () => {
  const at = NOW.toISOString();
  jules.journal = [
    { id: "j1", date: at, category: "Relance", reason: "impaye", origin: "manuelle", label: "Impayé · 480 €", channel: "E-mail", author: "Clara Martin", result: "Préparé · À transmettre", message: "Il reste 480 €", delivery: "a_transmettre" },
    { id: "j2", date: "2026-10-16T07:10:00.000Z", category: "Dossier", label: "Pièce d'identité", channel: "Bureau", author: "Clara Martin", result: "Contrôlé", message: "" },
  ];
  const file = readStudentFile(SCHOOL, "u-jules", NOW)!;
  file.communications = [{ id: "m1", direction: "recu", correspondent: { kind: "ecole", name: "Dupont" }, subject: "Votre paiement", body: "Il reste 480 €", sentAt: at, readAt: null }];
  const reply = { id: "m2", studentId: "u-jules", name: "Jules Durand", from: "Jules Durand", at, channel: "E-mail" as const, subject: "Re", body: "Vendredi", reminder: "Impayé · 480 € · 17/10", address: null, handled: null };
  const all = buildStudentHistory(file, [], [reply], { finances: true, invoices: true });
  assert.equal(all.filter((e) => e.kind === "messages" && !e.id.startsWith("demo-")).length, 2);
  assert.equal(new Set(all.map((e) => e.id)).size, all.length);
  assert.ok(all.every((e, i) => i === 0 || all[i - 1].at >= e.at));
  assert.equal(jules.journal.find(isEffectiveContact), undefined);
  const blind = buildStudentHistory(file, [], [reply], { finances: false, invoices: false });
  assert.ok(!JSON.stringify(blind.filter((e) => e.id === "j1" || e.id === "reponse-m2")).includes("480"));
  assert.ok(!blind.some((e) => e.title.startsWith("Règlement")));
});

test("caisse : l'acompte réduit l'échéance en retard, le solde la règle, jamais plus que le reste", () => {
  const actor = { ...jules.profile, id: "u-gerant", role: "gerant", permissions: ["caisse.valider"] } as never;
  jules.installments = [{ id: "ech-t", label: "2ᵉ versement", amount: 360, hours: 6, dueAt: "2026-12-10T10:00:00.000Z", status: "a_venir" }];
  const cash = (amount: number, hours: number, who = actor) => writeCashEntry(SCHOOL, who, { studentId: "u-jules", amount, hours, method: "carte", installmentId: "ech-t" }, NOW);
  const due = () => readStudentDue(SCHOOL, "u-jules", NOW);
  const before = due();

  assert.equal(code(cash(360.01, 6)), "echeance");
  ok(cash(100.5, 1.5));
  assert.deepEqual([before.left - due().left, due().overdue], [100.5, 259.5]);
  assert.deepEqual(jules.installments.map((i) => [i.amount, i.hours, i.status]), [[259.5, 4.5, "a_venir"], [100.5, 1.5, "payee"]]);

  // Above the threshold, nothing is settled before the gérant's validation.
  t.settings.rules.cashValidationThreshold = 200;
  const clerk = { ...jules.profile, id: "u-assistante", role: "assistante", permissions: ["caisse.encaisser"] } as never;
  const { entry } = ok(cash(259.5, 4.5, clerk)).data;
  assert.deepEqual([entry.status, due().overdue], ["a_valider", 259.5]);
  ok(writeReviewCashEntry(SCHOOL, actor, entry.id, "valide", NOW));
  assert.equal(due().overdue, 0);
  assert.equal(code(cash(1, 0)), "echeance");
});
