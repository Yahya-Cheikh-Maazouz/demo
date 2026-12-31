// Requests for documents: what is asked for, what the message says, the states of a request, the
// secret deposit link and the office's reminder (client's return of 29 December 2026).
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { smsHref } from "@/features/moniteur/terrain/model";
import { claimLinkOf, isMailbox, MAILBOXES, withClaimLink } from "@/features/relances/message-links";
import { readDeposit, writeDeposit } from "@/lib/mock/deposit-links";
import * as relances from "@/lib/mock/relances";
import { findUserById, tenantState, type StudentRecord, type TenantState } from "@/lib/mock/store";
import { readDossier, writePieceStatus, writeSituation } from "@/lib/mock/student-dossier";
import { readFile, writeFile } from "@/lib/mock/student-files";
import { readStudentMessages } from "@/lib/mock/student-space";
import { readStudentFormOptions, writeCreateStudent } from "@/lib/mock/students-admin";
import { requestMailHtml } from "@/lib/request-mail";
import { claimContent, claimMessage, isAwaited, pieceReminderOf, pieceStateOf, type ClaimChannel, type ClaimLink } from "@/lib/student-dossier";
import type { ReminderRecipient } from "@/lib/student-reminders";
import type { NewStudentInput } from "@/lib/types";

const SCHOOL = "dupont";
/** Tuesday 29 December 2026, 11:00 in Paris. */
const NOW = new Date("2026-12-29T10:00:00Z");
const DAY = 86_400_000;
const after = (days: number, minutes = 0) => new Date(NOW.getTime() + days * DAY + minutes * 60_000);
const gerant = findUserById("u-gerant-dupont")!;
const FIVE = ["doc-identite", "doc-ephoto", "doc-domicile", "doc-assr", "doc-jdc"];
const PDF = new TextEncoder().encode("%PDF-1.4 pièce de A");

let t: TenantState;
let a: string;
let b: string;
let count = 0;

type Result = { ok: boolean; code?: string };
function ok<T extends Result>(result: T): Extract<T, { ok: true }> {
  assert.ok(result.ok, JSON.stringify(result));
  return result as Extract<T, { ok: true }>;
}
const code = (result: Result) => (result.ok ? "ok" : result.code);
const student = (id: string): StudentRecord => t.students.get(id)!;
const dossier = (id: string, now = NOW) => readDossier(SCHOOL, id, now, gerant)!;
const states = (id: string, now = NOW) => dossier(id, now).pieces.filter((p) => p.need === "requis").map(pieceStateOf);
const five = (state: string) => FIVE.map(() => state);

function enrol(over: Partial<NewStudentInput>): string {
  const options = readStudentFormOptions(SCHOOL, NOW);
  return ok(writeCreateStudent(SCHOOL, gerant, {
    firstName: "Alix", lastName: "Aubin", birthDate: "2006-05-03", birthPlace: "Lyon, France", gender: "Homme", neph: null, email: "alix.aubin@example.invalid", phone: "0612345678", phoneSecondary: null,
    address: { line1: "1 rue des Lilas", postalCode: "75011", city: "Paris" }, office: options.offices[0], training: "B", gearbox: "manuelle", studentType: "Particulier", financer: "Personnel", accelerated: false,
    legalGuardian: null, referentInstructorId: options.instructors[0].id, restrictedToReferent: false, availabilities: [], contactConsent: true, contactChannels: ["telephone", "sms", "email"], enrolledOn: "2026-12-29", ...over,
  }, NOW)).data.studentId;
}
const token = () => `jeton-${String((count += 1)).padStart(26, "0")}`;
function prepare(id: string, over: Partial<relances.PieceRequestInput> = {}, now = NOW) {
  const input = { requestId: `essai-${String((count += 1)).padStart(8, "0")}`, channel: "sms" as ClaimChannel, pieces: FIVE, subject: "Pièces à fournir", message: "Merci de transmettre vos pièces.", remindIn: 3 as const, deposit: token(), ...over };
  return { input, result: relances.writePieceRequest(SCHOOL, id, "Claire", input, now) };
}
const entryOf = (id: string, entryId: string) => student(id).journal!.find((e) => e.id === entryId)!;

beforeEach(() => {
  (globalThis as unknown as { __aeTenantStates: Map<string, unknown> }).__aeTenantStates.clear();
  t = tenantState(SCHOOL, NOW);
  a = enrol({});
  b = enrol({ firstName: "Bao", lastName: "Bernard", birthDate: "2001-02-10", email: "bao.bernard@example.invalid", phone: "0698765432" });
});

test("cas filmé : cinq pièces demandées, quatre non requises avec leur motif", () => {
  const { pieces, counts } = dossier(a);
  const asked = pieces.filter((p) => p.need === "requis");
  assert.deepEqual(asked.map((p) => [p.id, p.priority]), [["doc-identite", "critique"], ["doc-ephoto", "critique"], ["doc-domicile", "haute"], ["doc-assr", "haute"], ["doc-jdc", "haute"]]);
  assert.deepEqual(counts.pieces, { done: 0, total: 5, notRequired: 4, undecided: 0 });
  for (const p of pieces.filter((x) => x.need !== "requis")) assert.match(p.detail, /^Non requis · .+/);
});

test("un critère changé puis rétabli ne perd ni le fichier ni son contenu, et ne fait rien réclamer de trop", () => {
  ok(writeSituation(SCHOOL, "Claire", a, "lodged", true, NOW));
  const version = crypto.randomUUID();
  ok(writeFile(SCHOOL, { by: "Claire", origin: "bureau" }, a, "doc-hebergement", { version, fileName: "hebergement.pdf", kind: "pdf", bytes: PDF }, NOW));
  ok(writeSituation(SCHOOL, "Claire", a, "lodged", false, NOW));
  assert.deepEqual(dossier(a).counts.pieces, { done: 0, total: 5, notRequired: 4, undecided: 0 });
  assert.equal(code(prepare(a, { pieces: [...FIVE, "doc-hebergement"] }).result), "perimee");
  ok(writeSituation(SCHOOL, "Claire", a, "lodged", true, NOW));
  const kept = dossier(a).pieces.find((p) => p.id === "doc-hebergement")!;
  assert.deepEqual([kept.file?.id, kept.status], [version, "en_verification"]);
  assert.deepEqual(readFile(SCHOOL, a, "doc-hebergement", null, NOW)?.bytes, PDF);
});

test("message : une pièce par ligne, numérotée, encodée une seule fois", () => {
  const pieces = dossier(a).pieces.filter((p) => p.need === "requis");
  const to = { firstName: "Alix", schoolName: "L’École & Cie" };
  const list = "1. Pièce d’identité en cours de validité\n2. Photo-signature numérique\n3. Justificatif de domicile\n4. Attestation ASSR2 ou ASR\n5. Certificat individuel JDC";
  const mail = claimMessage("email", to, claimContent("email", pieces, null, "12 rue des Lilas"));
  assert.equal(mail, `Bonjour Alix,\n\nAfin de finaliser votre dossier de permis B, nous vous remercions de bien vouloir nous transmettre les cinq pièces suivantes :\n\n${list}\n\nVous trouverez en pièce jointe, au format PDF, la liste complète des pièces de votre dossier et leur statut.\n\nÀ remettre à l’agence (12 rue des Lilas).\n\nNous restons à votre disposition pour toute question.\n\nCordialement,\nL’École & Cie`);
  const sms = claimMessage("sms", to, claimContent("sms", pieces, { url: "https://ecole.fr/depot/abc", until: "2027-01-28T22:59:00.000Z" }, ""));
  assert.equal(sms, `Bonjour Alix, il manque cinq pièces à votre dossier de permis B :\n${list}\nDéposez vos fichiers ici, jusqu’au 28/01/2027 :\nhttps://ecole.fr/depot/abc\nL’École & Cie`);

  const subject = "Pièces à fournir · L’École & Cie";
  const written = { to: ["alix@example.invalid", "parent@example.invalid"], subject, body: mail };
  const gmail = new URL(MAILBOXES.gmail.href(written, "ecole@example.invalid")).searchParams;
  assert.deepEqual([gmail.get("to"), gmail.get("su"), gmail.get("body"), gmail.get("authuser")], [written.to.join(","), subject, mail, "ecole@example.invalid"]);
  assert.equal(new URL(MAILBOXES.gmail.href(written, null)).searchParams.has("authuser"), false);
  const crlf = mail.replaceAll("\n", "\r\n");
  for (const [mailbox, host, separator] of [["outlook", "outlook.live.com", ";"], ["microsoft365", "outlook.office.com", ";"], ["yahoo", "compose.mail.yahoo.com", ","]] as const) {
    const href = MAILBOXES[mailbox].href(written);
    const { hostname, searchParams } = new URL(href);
    assert.deepEqual([hostname, searchParams.get("to"), searchParams.get("subject"), searchParams.get("body")], [host, written.to.join(separator), subject, crlf]);
    assert.ok(!href.includes("+"), mailbox);
  }
  const other = new URL(MAILBOXES.appareil.href(written));
  assert.deepEqual([other.protocol, decodeURIComponent(other.pathname), other.searchParams.get("subject"), other.searchParams.get("body")], ["mailto:", written.to.join(","), subject, crlf]);
  assert.deepEqual(["gmail", "autre", "toString", null].map(isMailbox), [true, false, false, false]);
  assert.equal(decodeURIComponent(smsHref("06 12 34 56 78", sms).split("&body=")[1]), sms);
});

const ACCOUNT_LINK = { url: "https://ecole.fr/mes-documents", until: null };
const request = (link: ClaimLink | null) => {
  const d = dossier(a);
  const message = claimMessage("email", { firstName: "Alix", schoolName: d.schoolName }, claimContent("email", d.pieces.filter(isAwaited), link, "12 rue des Lilas"));
  return { d, message, html: requestMailHtml(message, d, FIVE, NOW.toISOString()) };
};
const plain = (html: string) => html.replace("<div", " · <div").replace(/<[^>]+>/g, "");
/** The cells of the table, line by line. */
const cellsOf = (html: string) => [...html.match(/<thead>.*<\/tbody>/)![0].matchAll(/<tr>(.*?)<\/tr>/g)].map(([, row]) => [...row.matchAll(/<t[hd][^>]*>(.*?)<\/t[hd]>/g)].map(([, cell]) => plain(cell)));

test("e-mail : le tableau de la liste PDF à la place des lignes, le lien en bouton", () => {
  const { message, html } = request(ACCOUNT_LINK);
  assert.deepEqual(cellsOf(html), [
    ["N°", "Pièce", "Priorité", "Statut", "Reçu"],
    ["1", "Pièce d’identité de l’élève · CNI ou passeport en cours de validité", "Critique", "À fournir", ""],
    ["2", "Photo-signature (e-photo) · Code ANTS daté de moins de 6 mois", "Critique", "À fournir", ""],
    ["3", "Justificatif de domicile · Moins de 6 mois, au 1 rue des Lilas, 75011 Paris", "Haute", "À fournir", ""],
    ["4", "ASSR2 (ou ASR) · Moins de 21 ans (1er permis)", "Haute", "À fournir", ""],
    ["5", "Certificat individuel JDC · Obligatoire de 18 à 25 ans", "Haute", "À fournir", ""],
    ["Non requises pour ce dossier (4)"],
    ["", "Attestation d’hébergement · Non requis · Élève majeur, non hébergé", "Conditionnelle", "Non requis", "—"],
    ["", "Pièce d’identité du représentant légal · Non requis · Élève de 20 ans", "Conditionnelle", "Non requis", "—"],
    ["", "Attestation de recensement · Non requis · Élève de 20 ans", "Conditionnelle", "Non requis", "—"],
    ["", "Avis médical (Cerfa) · Non requis · Aucune situation déclarée", "Conditionnelle", "Non requis", "—"],
  ]);
  for (const said of ["Bonjour Alix,", "Pièces obligatoires du dossier de permis", "AUTO-ÉCOLE DUPONT · Élève : Alix Aubin (20 ans, majeur) · Permis B · 29/12/2026", "0/5 pièces validées • 4 non requises.", "Vous pouvez aussi les apporter à l’agence (12 rue des Lilas)."]) assert.ok(html.includes(said), said);
  assert.match(html, /color:#b91c1c">Critique<.*color:#b45309">Haute</);
  assert.match(html, /<a href="https:\/\/ecole\.fr\/mes-documents"[^>]*>Déposer mes documents<\/a>/);
  assert.ok(message.includes("1. Pièce d’identité") && !html.includes("1. Pièce d’identité"));
});

test("e-mail : une pièce déjà validée y reste avec sa date, une pièce décochée n'y est pas", () => {
  ok(writePieceStatus(SCHOOL, "Claire", a, "doc-identite", "en_verification", "", NOW));
  ok(writePieceStatus(SCHOOL, "Claire", a, "doc-identite", "valide", "", NOW));
  const d = dossier(a);
  const message = claimMessage("email", { firstName: "Alix", schoolName: d.schoolName }, claimContent("email", d.pieces.filter((p) => p.id === "doc-jdc"), null, ""));
  const html = requestMailHtml(message, d, ["doc-jdc"], NOW.toISOString());
  assert.deepEqual(cellsOf(html).slice(1, 4), [
    ["1", "Pièce d’identité de l’élève · CNI ou passeport en cours de validité", "Critique", "Validée", "29/12/2026"],
    ["2", "Certificat individuel JDC · Obligatoire de 18 à 25 ans", "Haute", "À fournir", ""],
    ["Non requises pour ce dossier (4)"],
  ]);
  assert.match(html, /color:#15803d">Validée</);
  assert.ok(html.includes("1/5 pièces validées • 4 non requises."));
});

test("e-mail en texte, pour l'adresse qui ouvre la messagerie : la pièce jointe y est annoncée, et Windows l'ouvre", () => {
  const { message } = request(ACCOUNT_LINK);
  assert.ok(message.includes("\n\nVous trouverez en pièce jointe, au format PDF, la liste complète des pièces de votre dossier et leur statut.\n\nDéposez vos fichiers dans votre compte élève :\nhttps://ecole.fr/mes-documents"));
  // Longer, Windows would not open the mailbox.
  assert.ok(MAILBOXES.appareil.href({ to: ["alix@example.invalid"], subject: "Pièces à fournir pour votre inscription · Auto-école Dupont", body: message }).length < 2048);
});

test("e-mail : ce qui est tapé reste du texte, ce qui est ajouté à la liste reste dans le tableau", () => {
  const { d, message } = request(ACCOUNT_LINK);
  const typed = message.replace("Photo-signature numérique", "Photo-signature numérique, <b>en couleur</b>").replace("JDC\n", "JDC\n6. Chèque & « acompte »\n").replace("Cordialement,", '<script>alert("x")</script>\njavascript:alert(1)\nCordialement,');
  const html = requestMailHtml(typed, { ...d, profile: { ...d.profile, name: '<img src="x">' }, brand: 'red"onclick="x' }, FIVE, NOW.toISOString());
  assert.doesNotMatch(html, /<script|<img|<b>|onclick|href="javascript/);
  assert.ok(html.includes("javascript:alert(1)") && html.includes("&#60;script&#62;"));
  const cells = cellsOf(html);
  assert.equal(cells[2][1], "Photo-signature (e-photo), &#60;b&#62;en couleur&#60;/b&#62; · Code ANTS daté de moins de 6 mois");
  assert.deepEqual(cells[6], ["6", "Chèque &#38; « acompte »", "", "", ""]);
});

test("e-mail sans liste numérotée : le tableau avant le lien, sinon avant la signature", () => {
  const { d } = request(null);
  const old = "Bonjour Alix,\n\nIl manque des pièces.\n\nL’équipe Dupont";
  const order = (message: string) => ["Il manque", "<thead>", "Déposer mes documents", "équipe Dupont"].map((x) => requestMailHtml(message, d, ["doc-domicile"], NOW.toISOString()).indexOf(x));
  const alone = order(old);
  assert.ok(alone[2] < 0 && alone[0] < alone[1] && alone[1] < alone[3]);
  const linked = order(withClaimLink(old, ACCOUNT_LINK));
  assert.deepEqual(linked, linked.toSorted((x, y) => x - y));
  // Its head, the document, then the four not required under their title.
  assert.equal(cellsOf(requestMailHtml("Bonjour", d, ["doc-domicile"], NOW.toISOString())).length, 7);
  const online = "Vous pouvez vous en occuper dans votre espace élève.\n\nL’équipe";
  assert.ok(withClaimLink(online, ACCOUNT_LINK).startsWith("Vous pouvez vous en occuper dans votre espace élève.\n\nDéposez vos fichiers dans votre compte élève :"));
  assert.ok(withClaimLink(online, { url: "https://ecole.fr/depot/abc", until: "2027-01-28T11:00:00.000Z" }).startsWith("Vous pouvez vous en occuper en ligne.\n\nDéposez vos fichiers ici, jusqu’au 28/01/2027 :"));
  assert.ok(withClaimLink("Il manque :\n1. Certificat\n\nMerci\n\nL’équipe", ACCOUNT_LINK).startsWith("Il manque :\n1. Certificat\n\nDéposez vos fichiers dans votre compte élève :\nhttps://ecole.fr/mes-documents\n\nMerci"));
});

test("lien : le compte de l'élève s'il reçoit seul le message, sinon le lien secret ; une adresse locale reste hors du message", () => {
  const secret = { secret: "s".repeat(32), until: "2027-01-28T11:00:00.000Z" };
  const to = (...roles: ReminderRecipient["role"][]): ReminderRecipient[] => roles.map((role) => ({ role, name: "Test", address: "test@exemple.fr", problem: null }));
  assert.deepEqual(claimLinkOf("https://ecole.fr", true, to("eleve"), secret), ACCOUNT_LINK);
  const deposit = { url: `https://ecole.fr/depot/${secret.secret}`, until: secret.until };
  assert.deepEqual(claimLinkOf("https://ecole.fr", false, to("eleve"), secret), deposit);
  assert.deepEqual(claimLinkOf("https://ecole.fr", true, to("eleve", "representant_legal"), secret), deposit);
  assert.deepEqual([dossier("u-jules").account, dossier(a).account], [true, false]);
  const { message, html } = request({ url: "http://dupont.localhost:3000/mes-documents", until: null });
  assert.doesNotMatch(message + html, /https?:|localhost/);
  assert.match(message, /À remettre à l’agence/);
  // Same rule for a reminder of the day: the school instead of an address nobody can open.
  const day = "Vous pouvez vous en occuper dans votre espace élève ou passer à l’auto-école.";
  assert.equal(withClaimLink(day, { url: "http://dupont.localhost:3000/depot/abc", until: secret.until }), "Vous pouvez passer à l’auto-école.");
});

test("message : la pièce refusée est à corriger, la pièce médicale n'est pas nommée", () => {
  const { list } = claimContent("email", [{ id: "doc-domicile", status: "refuse" }, { id: "doc-medical", status: "manquant" }], null, "");
  assert.equal(list, "1. Justificatif de domicile (à corriger)\n2. Pièce complémentaire vue avec l’agence");
});

test("préparée : les cinq lignes et l'historique disent « envoi à confirmer », rien n'est compté", () => {
  const { result } = prepare(a);
  const entry = entryOf(a, ok(result).data.entryId);
  assert.deepEqual(states(a), five("a_confirmer"));
  assert.deepEqual([entry.label, entry.result, entry.channel, entry.author], ["Demande préparée • 5 pièces", "Envoi à confirmer", "SMS", "Claire"]);
  const d = dossier(a);
  assert.deepEqual([d.pending?.pieces, d.pending?.message, d.reminder], [FIVE, "Merci de transmettre vos pièces.", null]);
  assert.ok(d.pieces.every((p) => p.claims.length === 0));
  assert.equal(code(prepare(a).result), "en_attente");
});

test("non envoyée : les états reviennent, aucun rappel, le lien se ferme et la tentative reste écrite", () => {
  const { input, result } = prepare(a);
  const { entryId } = ok(result).data;
  assert.equal(readDeposit(SCHOOL, input.deposit!, NOW).state, "ouvert");
  ok(relances.writeNotTransmitted(SCHOOL, a, entryId, "Claire", null, after(0, 5)));
  ok(relances.writeNotTransmitted(SCHOOL, a, entryId, "Claire", null, after(0, 6)));
  assert.deepEqual(states(a), five("a_reclamer"));
  const entry = entryOf(a, entryId);
  assert.deepEqual([entry.label, entry.result], ["Demande non envoyée • 5 pièces", "Non envoyée"]);
  assert.match(entry.comment!, /^Déclarée non envoyée le 29\/12\/2026 à 11:05 par Claire\.$/);
  assert.deepEqual([dossier(a).pending, dossier(a, after(9)).reminder, readDeposit(SCHOOL, input.deposit!, NOW).state], [null, null, "desactive"]);
  // The tab left open elsewhere cannot declare it sent afterwards.
  assert.equal(code(relances.writeTransmitted(SCHOOL, a, entryId, "Claire", after(0, 7))), "perimee");
});

test("envoyée : un double clic confirme une seule demande, datée, avec son canal et son rappel", () => {
  const { entryId } = ok(prepare(a, { channel: "email" }).result).data;
  ok(relances.writeTransmitted(SCHOOL, a, entryId, "Paul", after(0, 5)));
  ok(relances.writeTransmitted(SCHOOL, a, entryId, "Paul", after(0, 6)));
  assert.deepEqual(states(a), five("en_attente"));
  const d = dossier(a);
  for (const p of d.pieces.filter((x) => x.need === "requis")) assert.deepEqual(p.claims, [{ at: after(0, 5).toISOString(), channel: "E-mail", grouped: true, by: "Paul" }]);
  const entry = entryOf(a, entryId);
  assert.deepEqual([entry.label, entry.result], ["5 pièces réclamées", "Envoi déclaré"]);
  assert.equal(entry.comment, "Préparée le 29/12/2026 à 11:00 par Claire. Envoi déclaré le 29/12/2026 à 11:05 par Paul.");
  // Three days later, 9:00 in Paris.
  assert.deepEqual([d.reminder?.at, d.reminder?.due], ["2027-01-01T08:00:00.000Z", false]);
  assert.equal(student(a).journal!.filter((e) => e.request).length, 1);
});

test("une demande plus récente annulée laisse la première confirmée ; une pièce validée ne repart pas", () => {
  const first = ok(prepare(a).result).data.entryId;
  ok(relances.writeTransmitted(SCHOOL, a, first, "Claire", after(0, 1)));
  const again = ok(prepare(a, { pieces: ["doc-jdc"] }, after(1)).result).data.entryId;
  assert.deepEqual(states(a, after(1)), ["en_attente", "en_attente", "en_attente", "en_attente", "a_confirmer"]);
  ok(relances.writeNotTransmitted(SCHOOL, a, again, "Claire", null, after(1, 1)));
  assert.deepEqual(states(a, after(1)), five("en_attente"));
  assert.equal(entryOf(a, first).label, "5 pièces réclamées");
  assert.equal(entryOf(a, again).label, "Demande non envoyée • Certificat individuel JDC");
  assert.equal(relances.readFollowUps(SCHOOL, after(1)).get(a)?.last?.id, first);

  ok(writeFile(SCHOOL, { by: "Claire", origin: "bureau" }, a, "doc-domicile", { version: crypto.randomUUID(), fileName: "domicile.pdf", kind: "pdf", bytes: PDF }, after(1, 2)));
  ok(writePieceStatus(SCHOOL, "Claire", a, "doc-domicile", "valide", "", after(1, 3)));
  assert.deepEqual([states(a, after(1))[2], dossier(a, after(1)).counts.pieces.done], ["validee", 1]);
  assert.equal(code(prepare(a, { pieces: ["doc-domicile"] }, after(1, 4)).result), "perimee");
  assert.ok(!pieceReminderOf(student(a))!.pieces.includes("doc-domicile"));
});

test("rappel : J+3 ou J+2, seulement ce qui manque encore, jamais pendant une suspension", () => {
  const sent = (id: string, remindIn: 2 | 3 | null) => ok(relances.writeTransmitted(SCHOOL, id, ok(prepare(id, { remindIn, pieces: id === a ? FIVE : ["doc-identite", "doc-ephoto"] }).result).data.entryId, "Claire", NOW));
  sent(a, 3);
  sent(b, 2);
  const due = (id: string, days: number) => { const r = dossier(id, after(days)).reminder; return r && [r.due, r.pieces.length]; };
  assert.deepEqual([due(a, 2), due(b, 1), due(b, 2)], [[false, 5], [false, 2], [true, 2]]);
  ok(writeFile(SCHOOL, { by: "Claire", origin: "bureau" }, a, "doc-ephoto", { version: crypto.randomUUID(), fileName: "photo.pdf", kind: "pdf", bytes: PDF }, after(1)));
  assert.deepEqual(due(a, 3), [true, 4]);
  ok(relances.writePause(SCHOOL, a, "Claire", true, after(3)));
  assert.deepEqual([due(a, 3), dossier(a, after(3)).remindersPaused], [[false, 4], true]);
  assert.ok(dossier(a, after(3)).pieces.every((p) => p.remindAt === null));
  ok(relances.writePause(SCHOOL, a, "Claire", false, after(4)));
  assert.deepEqual(due(a, 4), [true, 4]);
});

test("rappel : sans la case, aucun", () => {
  ok(relances.writeTransmitted(SCHOOL, a, ok(prepare(a, { remindIn: null }).result).data.entryId, "Claire", NOW));
  assert.equal(dossier(a, after(9)).reminder, null);
});

test("lien de dépôt : les pièces de la demande, sans compte, à l'octet près, sans effet sur un autre élève", () => {
  const { input } = prepare(a, { pieces: ["doc-identite", "doc-jdc"] });
  const other = prepare(b, { pieces: ["doc-identite"] }).input;
  const page = readDeposit(SCHOOL, input.deposit!, NOW);
  assert.ok(page.state === "ouvert");
  assert.deepEqual([page.firstName, page.documents.map((d) => d.id)], ["Alix", ["doc-identite", "doc-jdc"]]);
  assert.ok(page.documents.every((d) => !d.fileName && !d.fileId));

  const file = { version: crypto.randomUUID(), fileName: "jdc.pdf", kind: "pdf" as const, bytes: PDF };
  ok(writeDeposit(SCHOOL, input.deposit!, "doc-jdc", file, NOW));
  const received = dossier(a).pieces.find((p) => p.id === "doc-jdc")!;
  assert.deepEqual([pieceStateOf(received), received.file?.fileName, received.file?.origin], ["a_controler", "jdc.pdf", "lien"]);
  assert.deepEqual(readFile(SCHOOL, a, "doc-jdc", null, NOW)?.bytes, PDF);
  assert.deepEqual([student(a).journal![0].label, student(a).journal![0].channel], ["Certificat individuel JDC · fichier déposé", "Lien de dépôt"]);
  assert.equal(dossier(b).pieces.find((p) => p.id === "doc-jdc")?.file ?? null, null);

  assert.equal(code(writeDeposit(SCHOOL, input.deposit!, "doc-domicile", { ...file, version: crypto.randomUUID() }, NOW)), "introuvable");
  assert.equal(code(writeDeposit(SCHOOL, other.deposit!, "doc-jdc", { ...file, version: crypto.randomUUID() }, NOW)), "introuvable");
  ok(writePieceStatus(SCHOOL, "Claire", a, "doc-jdc", "valide", "", NOW));
  assert.equal(code(writeDeposit(SCHOOL, input.deposit!, "doc-jdc", { ...file, version: crypto.randomUUID() }, NOW)), "deja_valide");
});

test("lien de dépôt : invalide, d'une autre école, expiré, désactivé ou d'un élève archivé, il n'ouvre rien", () => {
  const { input, result } = prepare(a);
  const link = input.deposit!;
  const { entryId } = ok(result).data;
  const state = (school = SCHOOL, secret = link, now = NOW) => readDeposit(school, secret, now).state;
  assert.deepEqual([state(SCHOOL, "x"), state(SCHOOL, token()), state("horizon"), state(SCHOOL, link, after(31))], ["inconnu", "inconnu", "inconnu", "expire"]);
  assert.equal(state(SCHOOL, link, after(30)), "ouvert");
  assert.equal(code(writeDeposit(SCHOOL, link, "doc-jdc", { version: crypto.randomUUID(), fileName: "x.pdf", kind: "pdf", bytes: PDF }, after(31))), "expire");
  // The same secret never opens two files.
  assert.equal(code(prepare(b, { deposit: link, pieces: ["doc-identite"] }).result), "invalide");

  student(a).profile = { ...student(a).profile, archived: true };
  assert.equal(state(), "desactive");
  student(a).profile = { ...student(a).profile, archived: false };
  assert.equal(dossier(a).deposit?.requestId, entryId);
  ok(relances.writeRevokeDeposit(SCHOOL, a, entryId, "Claire", NOW));
  assert.deepEqual([state(), dossier(a).deposit], ["desactive", null]);
  assert.equal(code(writeDeposit(SCHOOL, link, "doc-jdc", { version: crypto.randomUUID(), fileName: "x.pdf", kind: "pdf", bytes: PDF }, NOW)), "desactive");
});

test("une demande déjà enregistrée rend les adresses qu'elle a gardées, pas celles de la fiche corrigée depuis", () => {
  const { input, result } = prepare(a, { channel: "email" });
  assert.deepEqual(ok(result).data.to, ["alix.aubin@example.invalid"]);
  student(a).profile = { ...student(a).profile, email: "alix.nouvelle@example.invalid" };
  const again = ok(relances.writePieceRequest(SCHOOL, a, "Claire", input, NOW)).data;
  assert.deepEqual([again.created, again.to], [false, ["alix.aubin@example.invalid"]]);
});

test("adresse de test : acceptée pour une demande relue à la main et signalée, refusée par les relances automatiques", () => {
  const { email } = dossier(a).recipients;
  assert.deepEqual([email.problem, email.recipients[0].test, email.recipients[0].address], [null, true, "alix.aubin@example.invalid"]);
  assert.equal(relances.recipientsOf(t, student(a), ["pieces"], "email", NOW).problem, "Adresse e-mail fictive");
});

test("espace élève : la demande n'y paraît qu'une fois l'envoi confirmé", () => {
  const jules = student("u-jules");
  const missing = jules.requiredDocuments[0];
  missing.status = "manquant";
  const inbox = () => readStudentMessages(SCHOOL, "u-jules", NOW).filter((m) => m.subject === "Vos pièces" || m.subject === "Pièces à transmettre").length;
  const before = inbox();
  const { entryId } = ok(prepare("u-jules", { pieces: [missing.id], subject: "Vos pièces", channel: "email" }).result).data;
  assert.equal(inbox(), before);
  ok(relances.writeTransmitted(SCHOOL, "u-jules", entryId, "Claire", NOW));
  ok(relances.writeTransmitted(SCHOOL, "u-jules", entryId, "Claire", NOW));
  assert.equal(inbox(), before + 1);
});

test("anciennes demandes : une demande seulement préparée n'est plus dite « réclamée », une demande envoyée le reste", () => {
  const old = (id: string, external: "a_confirmer" | "transmis" | "non_transmis", delivery: "ouvert" | "transmis" | "echec") => ({
    id: `demande-${id}`, date: NOW.toISOString(), category: "Relance" as const, label: "5 pièces réclamées", channel: external === "a_confirmer" ? "SMS préparé" : "SMS", author: "Claire", result: "À confirmer", message: "Bonjour", delivery,
    request: { pieces: FIVE, channel: "SMS", external, published: false, remindAt: "2027-01-01T08:00:00.000Z" },
  });
  student(a).journal = [old("ancienne-1", "a_confirmer", "ouvert")];
  student(b).journal = [old("ancienne-2", "transmis", "transmis"), old("ancienne-3", "non_transmis", "echec")];
  // A new start of the server on the saved data.
  (globalThis as unknown as { __aeTenantStates: Map<string, unknown> }).__aeTenantStates.set(SCHOOL, structuredClone(t));
  t = tenantState(SCHOOL, NOW);
  assert.deepEqual([student(a).journal![0].label, student(a).journal![0].result, states(a)], ["Demande préparée • 5 pièces", "Envoi à confirmer", five("a_confirmer")]);
  assert.deepEqual(student(b).journal!.map((e) => e.label), ["5 pièces réclamées", "Demande non envoyée • 5 pièces"]);
  ok(relances.writeTransmitted(SCHOOL, a, "demande-ancienne-1", "Claire", after(1)));
  assert.equal(dossier(a, after(1)).reminder?.at, "2027-01-02T08:00:00.000Z");
});
