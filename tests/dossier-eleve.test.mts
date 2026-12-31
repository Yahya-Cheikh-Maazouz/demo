// Student's file: documents by age, requests, enrolment form, « facture d'acompte ».
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { FORM_SECTIONS, PATTERNS, readStudentForm, sectionsInError, studentFormValues } from "@/features/eleves/student-form-data";
import { accountOf, accountPayments } from "@/features/eleves/student-account";
import { buildStudentHistory } from "@/features/eleves/student-history";
import * as billing from "@/lib/mock/administratif";
import { recipientsOf, writePieceRequest, writeTransmitted } from "@/lib/mock/relances";
import { findUserById, readStudentFile, tenantState, writeCashEntry, writePayInstallment, type StudentRecord, type TenantState } from "@/lib/mock/store";
import { readStudentDirectory, readStudentDue } from "@/lib/mock/student-directory";
import { readDossier, writeAntsStatus, writeInactive, writeNeph } from "@/lib/mock/student-dossier";
import { readPhoto } from "@/lib/mock/student-files";
import { readStudentMessages } from "@/lib/mock/student-space";
import { readStudentFormOptions, writeCreateStudent, writeUpdateStudent } from "@/lib/mock/students-admin";
import { normalizeEmail, normalizeNeph, normalizePhone, normalizePostalCode } from "@/lib/mock/validators";
import { acceptsChannel, addressLines, mergeAddress, parentsOf } from "@/lib/student-contact";
import { adaptClaimMessage, claimContent, claimMessage, claimsOf, countDossier, nephStateOf, pieceNeed, pieceReminderOf } from "@/lib/student-dossier";
import { studentBadges } from "@/lib/student-status";
import type { NewStudentInput } from "@/lib/types";

const SCHOOL = "dupont";
/** Wednesday 23 December 2026, 11:00 in Paris. */
const NOW = new Date("2026-12-23T10:00:00Z");
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

let t: TenantState;
let jules: StudentRecord;
const gerant = findUserById("u-gerant-dupont")!;

function ok<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  assert.ok(result.ok, JSON.stringify(result));
  return result as Extract<T, { ok: true }>;
}
const code = (result: { ok: boolean; code?: string }) => (result.ok ? "ok" : result.code);
const errorsOf = (result: { ok: boolean; fieldErrors?: Record<string, string> }) => Object.keys(result.fieldErrors ?? {}).sort();

beforeEach(() => {
  const g = globalThis as unknown as { __aeTenantStates: Map<string, unknown>; __aeBilling: Map<string, unknown> };
  g.__aeTenantStates.clear();
  g.__aeBilling.clear();
  t = tenantState(SCHOOL, NOW);
  jules = t.students.get("u-jules")!;
});

// ---------------------------------------------------------------------------
// Documents

test("pièces : l'âge et la situation décident, un âge inconnu ne se devine pas", () => {
  const need = (id: Parameters<typeof pieceNeed>[0], age: number | null, situation = {}) => pieceNeed(id, age, situation).need;
  assert.deepEqual([17, 18, 25, 26].map((age) => need("doc-jdc", age)), ["non_requis", "requis", "requis", "non_requis"]);
  assert.deepEqual([15, 16, 17, 18].map((age) => need("doc-recensement", age)), ["non_requis", "requis", "requis", "non_requis"]);
  assert.deepEqual([17, 18].map((age) => need("doc-representant", age)), ["requis", "non_requis"]);
  assert.deepEqual([20, 21].map((age) => need("doc-assr", age)), ["requis", "non_requis"]);
  assert.equal(need("doc-assr", 19, { notFirstLicence: true }), "non_requis");
  assert.deepEqual([need("doc-hebergement", 19), need("doc-hebergement", 19, { lodged: true }), need("doc-hebergement", 17)], ["non_requis", "requis", "a_determiner"]);
  assert.deepEqual([need("doc-jdc", null), need("doc-medical", 30), need("doc-medical", 30, { health: true })], ["a_determiner", "non_requis", "requis"]);
});

test("compteur : seule une pièce validée compte, une étape sans objet ne compte pas", () => {
  const piece = (status: "valide" | "en_verification" | "manquant", need: "requis" | "non_requis" | "a_determiner" = "requis") => ({ status, need });
  const counts = countDossier([piece("valide"), piece("en_verification"), piece("manquant"), piece("valide", "non_requis"), piece("manquant", "a_determiner")], [{ done: true }, { done: null }], [{ done: false }, { done: true }]);
  assert.deepEqual(counts.pieces, { done: 1, total: 3, notRequired: 1, undecided: 1 });
  assert.deepEqual(counts.all, { done: 3, total: 6 });
});

test("message de réclamation : un texte retouché garde sa rédaction, seuls le nombre, la liste et la remise suivent", () => {
  const link = { url: "https://exemple.fr/depot/abc", until: "2027-01-22T22:59:00.000Z" };
  const piece = (id: string) => ({ id, status: "manquant" as const });
  const before = claimContent("email", [piece("doc-identite"), piece("doc-ephoto")], link, "12 rue des Lilas");
  const message = claimMessage("email", { firstName: "Alex", schoolName: "École test" }, before);
  assert.ok(message.includes("les deux pièces suivantes :") && message.includes(`\n${link.url}\n`));
  const mine = `Bonjour,\n${message}\nÀ bientôt !`;
  const after = claimContent("email", [piece("doc-identite")], null, "12 rue des Lilas");
  const adapted = adaptClaimMessage(mine, before, after);
  assert.ok(adapted.startsWith("Bonjour,\n") && adapted.endsWith("\nÀ bientôt !") && adapted.includes("la pièce suivante :") && !adapted.includes("https://") && !adapted.includes("2. "));
  assert.equal(adaptClaimMessage(adapted, after, before), mine);
});

test("réclamation : jamais deux fois la même, comptée une fois confirmée, rappel à J+3 jusqu'au dépôt", () => {
  jules.journal = [];
  const asked = jules.requiredDocuments.slice(0, 2);
  for (const d of asked) d.status = "manquant";
  const pieces = asked.map((d) => d.id);
  const send = (requestId: string) => writePieceRequest(SCHOOL, "u-jules", "Accueil", { requestId, channel: "email", pieces, subject: "Vos pièces", message: "Merci de les transmettre.", remindIn: 3, deposit: null }, NOW);
  const first = ok(send("demande-0001")).data;
  assert.equal(ok(send("demande-0001")).data.created, false);
  assert.equal(code(send("demande-0002")), "en_attente");
  assert.deepEqual([jules.journal.length, claimsOf(jules.journal, pieces[0]).length, pieceReminderOf(jules)], [1, 0, null]);

  ok(writeTransmitted(SCHOOL, "u-jules", first.entryId, "Accueil", at(5)));
  ok(writeTransmitted(SCHOOL, "u-jules", first.entryId, "Accueil", at(6)));
  assert.deepEqual(claimsOf(jules.journal, pieces[0]).map((c) => c.at), [at(5).toISOString()]);
  // Three days later, 9:00 in Paris.
  assert.deepEqual(pieceReminderOf(jules), { at: "2026-12-26T08:00:00.000Z", pieces });
  asked[0].status = "en_verification";
  assert.deepEqual(pieceReminderOf(jules)!.pieces, [pieces[1]]);
  asked[1].status = "valide";
  assert.equal(pieceReminderOf(jules), null);
});

// ---------------------------------------------------------------------------
// Enrolment and edition

const newStudent = (over: Partial<NewStudentInput> = {}): NewStudentInput => {
  const options = readStudentFormOptions(SCHOOL, NOW);
  return {
    firstName: "Alex", lastName: "Martin", birthDate: "2005-08-16", birthPlace: "Lyon", gender: jules.profile.gender, neph: null, email: "alex.martin@exemple.fr", phone: "0612345678", phoneSecondary: null,
    address: { line1: "1 rue des Lilas", postalCode: "75011", city: "Paris" }, office: options.offices[0], training: "B", gearbox: "manuelle", studentType: jules.profile.studentType,
    financer: options.financers[0], accelerated: false, legalGuardian: null, referentInstructorId: options.instructors[0].id, restrictedToReferent: false, availabilities: [],
    contactConsent: true, contactChannels: ["telephone", "email"], ...over,
  };
};
const enrol = (over: Partial<NewStudentInput> = {}) => writeCreateStudent(SCHOOL, gerant, newStudent(over), NOW);
const profileOf = (id: string) => t.students.get(id)!.profile;

test("formulaire : les motifs des champs acceptent et refusent la même chose que le serveur", () => {
  const same = (pattern: string, normalize: (raw: string) => string | null, samples: string[]) => {
    for (const sample of samples) assert.equal(new RegExp(`^(?:${pattern})$`, "v").test(sample), normalize(sample) !== null, sample);
  };
  same(PATTERNS.phone, normalizePhone, ["0612345678", "06 12 34 56 78", "+33 6 12 34 56 78", "0033612345678", "+33 (0)6 12 34 56 78", "061234567", "06123456789", "0012345678", "06.12.34.56.78", "abc"]);
  same(PATTERNS.email, normalizeEmail, ["a@b.fr", " A@B.FR ", "a@b", "a@b.f", "a b@c.fr", "@b.fr"]);
  same(PATTERNS.neph, normalizeNeph, ["123456789012", "1234 5678 9012", "12345678901", "1234567890123", "12345678901a"]);
  same(PATTERNS.postalCode, normalizePostalCode, ["75011", "75 011", "7501", "750111", "2A004"]);
  assert.deepEqual(sectionsInError({ "address.city": "x", contactConsent: "y" }).map((s) => s.id), ["adresse", "contact"]);
  assert.equal(new Set(FORM_SECTIONS.flatMap((s) => s.fields as readonly string[])).size, FORM_SECTIONS.flatMap((s) => s.fields as readonly string[]).length);
});

test("inscription : lieu de naissance, consentement et date d'inscription contrôlés par le serveur", () => {
  assert.deepEqual(errorsOf(enrol({ birthPlace: null, contactConsent: false, enrolledOn: "2026-12-24" })), ["birthPlace", "contactConsent", "enrolledOn"]);
  assert.deepEqual(errorsOf(enrol({ enrolledOn: "2006-01-10" })), ["enrolledOn"]);
  const { studentId } = ok(enrol({ enrolledOn: "2026-12-01" })).data;
  assert.equal(profileOf(studentId).enrolledAt.slice(0, 10), "2026-12-01");
  assert.deepEqual(profileOf(studentId).contact, { channels: ["telephone", "email"], consentAt: NOW.toISOString() });
  assert.equal(code(enrol()), "doublon");
});

test("photo et état initial : contrôlés avant l'inscription, « Actif » choisi reste affiché avec ses blocages", () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  const before = t.students.size;
  for (const photo of [new TextEncoder().encode("pas une image"), new Uint8Array(600 * 1024 + 1), new Uint8Array()]) {
    const refused = enrol({ email: "photo@exemple.fr", photo });
    assert.ok(!refused.ok && refused.fieldErrors?.photo);
  }
  assert.equal(t.students.size, before);

  const id = ok(enrol({ email: "photo@exemple.fr", photo: png, initialState: "actif" })).data.studentId;
  const row = () => readStudentDirectory(SCHOOL, NOW, true).rows.find((r) => r.id === id)!;
  assert.deepEqual(readPhoto(SCHOOL, id, NOW), { bytes: png, contentType: "image/png" });
  assert.deepEqual(studentBadges(row(), NOW.toISOString()).map((b) => b.label), ["Actif", "Bloqué"]);
  assert.equal(readDossier(SCHOOL, id, NOW, gerant)!.toComplete, false);

  // An edition that does not speak of the photo keeps it; a new one takes another address.
  const address = () => readDossier(SCHOOL, id, NOW, gerant)!.photo;
  const first = address();
  ok(writeUpdateStudent(SCHOOL, gerant, id, { nationality: "Belge" }, NOW));
  assert.equal(address(), first);
  ok(writeUpdateStudent(SCHOOL, gerant, id, { photo: png }, NOW));
  assert.notEqual(address(), first);
  ok(writeUpdateStudent(SCHOOL, gerant, id, { photo: null }, NOW));
  assert.deepEqual([address(), readPhoto(SCHOOL, id, NOW)], [null, null]);

  // Set inactive then back: the file says again what it lacks.
  ok(writeInactive(SCHOOL, "Accueil", id, true, NOW));
  assert.equal(studentBadges(row(), NOW.toISOString())[0].label, "Inactif");
  ok(writeInactive(SCHOOL, "Accueil", id, false, NOW));
  assert.equal(studentBadges(row(), NOW.toISOString())[0].label, "À compléter");
});

test("nouvel élève : dossier vierge, rien d'inventé", () => {
  const { studentId } = ok(enrol()).data;
  const file = readStudentFile(SCHOOL, studentId, at(1))!;
  assert.deepEqual(buildStudentHistory(file, [], [], { finances: true, invoices: true }), []);
  assert.deepEqual([file.profile.nephStatus, file.documents.every((d) => d.status === "manquant"), readStudentDue(SCHOOL, studentId, at(1)).left], ["a_demander", true, 0]);
  assert.equal(readStudentMessages(SCHOOL, studentId, at(1)).length, 0);
});

test("inscription d'un mineur : le parent 2 est le représentant, écrit une seule fois", () => {
  const birthDate = "2009-05-02";
  assert.ok(errorsOf(enrol({ birthDate })).some((key) => key.startsWith("legalGuardian")));
  const [one, two] = [{ name: "Camille Martin", phone: "0611111111", email: "" }, { name: "Dominique Martin", phone: "0622222222", email: "dominique@exemple.fr" }];
  const { studentId } = ok(enrol({ birthDate, parents: [one, two], guardianParent: 2, legalGuardian: two })).data;
  const p = profileOf(studentId);
  assert.deepEqual([p.isMinor, p.guardianParent, p.parents?.[1], p.legalGuardian?.name], [true, 2, null, "Dominique Martin"]);
  assert.deepEqual(parentsOf(p).map((x) => x?.name), ["Camille Martin", "Dominique Martin"]);
  // The form reads back what was saved, and saving it unchanged loses nothing.
  const form = new FormData();
  for (const [name, value] of Object.entries(studentFormValues(p, null))) if (name !== "contactChannels") form.append(name, value);
  for (const channel of p.contact!.channels) form.append("contactChannels", channel);
  ok(writeUpdateStudent(SCHOOL, gerant, studentId, readStudentForm(form).input, at(1)));
  const after = profileOf(studentId);
  assert.deepEqual([after.parents, after.guardianParent, after.legalGuardian, after.contact, after.address], [p.parents, p.guardianParent, p.legalGuardian, p.contact, p.address]);
});

test("canaux : un refus arrête l'envoi, une ancienne fiche n'a rien refusé, un retrait vide tout", () => {
  assert.equal(jules.profile.contact, undefined);
  assert.ok(acceptsChannel(jules.profile, "sms"));
  assert.equal(recipientsOf(t, jules, ["pieces"], "sms", NOW).problem, null);

  ok(writeUpdateStudent(SCHOOL, gerant, "u-jules", { contactChannels: ["email"], contactConsent: true }, NOW));
  assert.match(recipientsOf(t, jules, ["pieces"], "sms", NOW).problem!, /SMS refusé par l’élève/);
  assert.equal(recipientsOf(t, jules, ["pieces"], "email", NOW).problem, null);

  ok(writeUpdateStudent(SCHOOL, gerant, "u-jules", { contactChannels: ["email"], contactConsent: false }, NOW));
  assert.deepEqual(jules.profile.contact, { channels: [], consentAt: null });
  assert.match(recipientsOf(t, jules, ["pieces"], "email", NOW).problem!, /E-mail refusé/);
});

test("adresse : le complément et le pays survivent aux formulaires qui ne les connaissent pas", () => {
  const old = { line1: "1 rue des Lilas", line2: "Bât. B", postalCode: "1000", city: "Bruxelles", country: "Belgique" };
  assert.deepEqual(addressLines(old), ["1 rue des Lilas", "Bât. B", "1000 Bruxelles", "Belgique"]);
  assert.equal(mergeAddress(old, { line1: "1 rue des Lilas", postalCode: "1000", city: "Bruxelles" }).line2, "Bât. B");
  const moved = mergeAddress(old, { line1: "2 rue Haute", postalCode: "1000", city: "Bruxelles" });
  assert.deepEqual([moved.line2, moved.country], [undefined, "Belgique"]);
  assert.deepEqual(addressLines({ line1: "", postalCode: "", city: "", country: "France" }), []);
});

// ---------------------------------------------------------------------------
// « Facture d'acompte »: one debt, the instalment

const deposit = (cents: number, minutes = 0) => billing.writeIssueDeposit(SCHOOL, gerant, "u-jules", cents, at(minutes));
const pay = (number: string, amount: number | undefined, minutes: number) => billing.writeBillingOperation(SCHOOL, gerant, number, { op: "payer", method: "carte", amount }, at(minutes));
const cancel = (number: string, minutes: number) => billing.writeBillingOperation(SCHOOL, gerant, number, { op: "annuler", reason: "Erreur de montant" }, at(minutes));
const invoiceOf = (number: string, minutes: number) => billing.readStudentBillingDocuments(SCHOOL, "u-jules", at(minutes)).find((d) => d.number === number)!;
const leftToPay = (minutes: number) => readStudentDue(SCHOOL, "u-jules", at(minutes)).left;
const underContract = (amount: number, hours: number) => {
  jules.payments = [];
  jules.installments = [{ id: "ech-1", label: "1ʳᵉ échéance", amount, hours, dueAt: "2026-12-30T10:00:00.000Z", status: "a_venir", contractReference: "C-TEST" }];
};

test("acompte : 1 680 € facturés, 1 200 € réglés, 480 € restants, sans dette ni recette en double", () => {
  underContract(1680, 28);
  const due = leftToPay(0);
  const { number } = ok(deposit(168000)).data.document;
  assert.deepEqual([invoiceOf(number, 1).status, invoiceOf(number, 1).left, leftToPay(1)], ["a_payer", 168000, due]);
  assert.equal(code(deposit(168000, 1)), "deja_emise");

  const paidBefore = jules.payments.length;
  ok(pay(number, 120000, 2));
  assert.deepEqual([invoiceOf(number, 3).left, leftToPay(3), jules.payments.length - paidBefore], [48000, due - 1200, 1]);
  assert.equal(code(cancel(number, 3)), "etat");
  assert.equal(code(pay(number, 48001, 3)), "invalide");

  const bills = billing.readAllBillingDocuments(SCHOOL, at(3)).filter((d) => d.number === number);
  const account = accountOf(bills, { left: 480, overdue: 0 });
  assert.deepEqual([account.billed, account.received, account.left, account.notInvoiced], [168000, 120000, 48000, 0]);
  assert.deepEqual(accountPayments(bills, jules.payments.filter((p) => p.invoiceNumber === number)).map((p) => p.amount), [120000]);

  // The rest is paid by the student, from their own space: the same invoice is settled.
  ok(writePayInstallment("u-jules", "ech-1", "carte", at(4)));
  assert.deepEqual([invoiceOf(number, 5).status, invoiceOf(number, 5).left, leftToPay(5)], ["payee", 0, due - 1680]);
});

test("acompte plus petit que l'échéance : elle est coupée en deux, une annulation la recolle", () => {
  underContract(600, 10);
  const due = leftToPay(0);
  assert.equal(code(deposit(60001)), "invalide");
  assert.equal(code(deposit(0)), "invalide");
  const first = ok(deposit(20000)).data.document.number;
  assert.deepEqual(jules.installments.map((i) => [i.amount, i.depositInvoice ?? null]), [[200, first], [400, null]]);
  assert.equal(jules.installments.reduce((sum, i) => sum + i.hours, 0), 10);
  assert.equal(leftToPay(1), due);

  ok(cancel(first, 1));
  assert.deepEqual(jules.installments.map((i) => [i.id, i.amount, i.hours, i.depositInvoice ?? null]), [["ech-1", 600, 10, null]]);
  const second = ok(deposit(25000, 2)).data.document.number;
  assert.notEqual(second, first);

  // Paid at the desk: the invoice follows.
  const asked = jules.installments.find((i) => i.depositInvoice === second)!;
  ok(writeCashEntry(SCHOOL, { ...gerant, permissions: ["caisse.valider"] } as never, { studentId: "u-jules", amount: 250, hours: asked.hours, method: "carte", installmentId: asked.id }, at(3)));
  assert.deepEqual([invoiceOf(second, 4).status, leftToPay(4)], ["payee", due - 250]);
});

test("acompte sans contrat signé, ou après un premier règlement : refusé", () => {
  underContract(600, 10);
  delete jules.installments[0].contractReference;
  assert.equal(code(deposit(20000)), "contrat");
  // The first payment is already in: nothing left to ask for as a deposit.
  underContract(600, 10);
  ok(writePayInstallment("u-jules", "ech-1", "carte", NOW));
  assert.equal(code(deposit(20000, 1)), "deja_regle");
});

test("NEPH : « attribué » se dit sans numéro, et saisir le numéro ne valide pas le dossier ANTS", () => {
  const says = (id: string) => { const d = readDossier(SCHOOL, id, NOW, gerant)!; return [d.status, nephStateOf(d)]; };
  // Room under the limit of the school's plan.
  for (const old of ["s-dupont-1", "s-dupont-2"]) t.students.get(old)!.profile.archived = true;
  const id = ok(enrol()).data.studentId;
  assert.deepEqual(says(id), ["a_constituer", "À renseigner"]);
  ok(writeAntsStatus(SCHOOL, "Accueil", id, "valide", NOW));
  assert.deepEqual(says(id), ["valide", "Attribué · numéro à saisir"]);
  ok(writeNeph(SCHOOL, gerant, id, "1234 5678 9012", NOW));
  assert.deepEqual(says(id), ["valide", "12••••••••12"]);

  // The number first, from the file as from the enrolment: the status stays the office's.
  const other = ok(enrol({ email: "autre@exemple.fr", firstName: "Lou" })).data.studentId;
  ok(writeNeph(SCHOOL, gerant, other, "123456789013", NOW));
  assert.deepEqual(says(other), ["a_constituer", "12••••••••13"]);
  ok(writeAntsStatus(SCHOOL, "Accueil", other, "en_instruction", NOW));
  assert.deepEqual([says(other)[0], profileOf(other).nephStatus], ["en_instruction", "attribue"]);
  assert.equal(says(ok(enrol({ email: "tiers@exemple.fr", firstName: "Max", neph: "123456789014" })).data.studentId)[0], "a_constituer");
  assert.equal(says("u-jules")[0], "valide", "les fiches d'avant gardent leur statut");
});
