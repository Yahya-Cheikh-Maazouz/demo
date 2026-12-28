// From the quote to the signed contract: amounts, checks, signatures, what the contract takes over, billing.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { beforeEach, test } from "node:test";
import { buildContractDocument } from "@/lib/contract-document";
import { canonicalJson, CONCLUSION_REQUIRED } from "@/lib/contract-rules";
import * as administratif from "@/lib/mock/administratif";
import * as contracts from "@/lib/mock/contracts";
import { readContractDefaults, writeContractDefaults, writeFormula } from "@/lib/mock/school-identity";
import { findTenantBySlug, findUserById, tenantState } from "@/lib/mock/store";
import { readDossier } from "@/lib/mock/student-dossier";
import { readFile, writeFile } from "@/lib/mock/student-files";
import { customisedLines, draftLineOf, emptyQuoteDraft, readQuoteDraft, suggestFormula, withClient, withFormula, withOption } from "@/lib/quote-rules";
import { PAPER_EVALUATION_KEY } from "@/lib/student-dossier";
import type { ContractConclusionMode, FieldSignature, Permission, QuoteDraft, QuoteSignerRole } from "@/lib/types";

const SCHOOL = "dupont";
const NOW = new Date("2026-12-26T10:00:00Z");
const TODAY = "2026-12-26";
const later = (days: number) => new Date(NOW.getTime() + days * 86_400_000);
const gerant = findUserById("u-gerant-dupont")!;
const RIGHTS: Permission[] = ["contrats.gerer", "contrats.signer"];
const drawing: FieldSignature = { format: "strokes", strokes: [[[0.1, 0.1], [0.3, 0.5], [0.5, 0.2], [0.8, 0.6], [0.9, 0.3]]] };

function ok<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  assert.ok(result.ok, JSON.stringify(result));
  return result as Extract<T, { ok: true }>;
}
const code = (result: { ok: boolean; code?: string }) => (result.ok ? "ok" : result.code);

const options = () => administratif.readBillingFormOptions(SCHOOL, NOW);
const formula = (id: string) => options().formulas.find((f) => f.id === id)!;
const person = (id: string) => options().clients.find((c) => c.id === id)!;
const read = (draft: QuoteDraft) => readQuoteDraft(draft, { today: TODAY, identityComplete: true, formulas: options().formulas });
const blocking = (draft: QuoteDraft) => read(draft).checks.filter((c) => c.blocking).map((c) => c.id);
const confirmAll = (draft: QuoteDraft): QuoteDraft => ({ ...draft, confirmed: read(draft).checks.filter((c) => !c.blocking).map((c) => c.key) });
const examLine = (label = "Accompagnement à l'examen", unit = "45") => ({ ...draftLineOf({ label, quantity: 1, unitPriceHt: 4500, vatRate: 2000 }, "ajout-1", true), unit });

let clicks = 0;
const save = (draft: QuoteDraft, intent: "brouillon" | "creer" = "creer", number: string | null = null, requestId = `essai-${++clicks}-0000`) =>
  administratif.writeSaveQuote(SCHOOL, gerant, { number, draft, intent, requestId }, NOW);
const doc = (number: string, now = NOW) => administratif.readBillingDocument(SCHOOL, number, now)!;
const op = (number: string, operation: administratif.BillingOperation, now = NOW) => administratif.writeBillingOperation(SCHOOL, gerant, number, operation, now);
const onSite = (number: string, role: QuoteSignerRole, input: object = {}, now = NOW) =>
  administratif.writeSignQuoteOnSite(SCHOOL, number, { role, signature: drawing, acknowledged: true, version: doc(number).version ?? 1, ...input }, now);

/** The reference case: 25 h then 20 h, the exam added by hand, a paper report of 20 h, paid in 4. */
function reference(studentId = "s-camille"): QuoteDraft {
  let draft = withClient(emptyQuoteDraft(TODAY, 30), person(studentId));
  draft = withFormula(draft, formula("f-b25-examen"), undefined);
  draft = { ...draft, split: "4", method: "cheque" };
  draft = withFormula(draft, formula("f-b20"), formula("f-b25-examen"));
  draft = { ...draft, lines: [...draft.lines, examLine()], evaluation: { source: "papier", date: "2026-11-02", evaluator: "Sophie Laurent", support: "tablette", hours: "20", estimated: false, confirmed: true } };
  return confirmAll(draft);
}
function signedQuote(studentId?: string): string {
  const { number } = ok(save(reference(studentId))).data.document;
  ok(onSite(number, "eleve"));
  return number;
}
/** The record itself, to alter it as nobody can from the app. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const stored = (number: string) => (globalThis as any).__aeBilling.get(SCHOOL).docs.find((d: { number: string }) => d.number === number);
const contractFrom = (number: string) => contracts.writeCreateContract(SCHOOL, gerant, doc(number).client.refId!, NOW, doc(number));
const detail = (id: string, now = NOW) => contracts.readContractDetail(SCHOOL, RIGHTS, false, id, now)!;
const choose = (id: string, conclusionMode: ContractConclusionMode, rev: number) => contracts.writeChooseConclusionMode(SCHOOL, gerant, id, { conclusionMode, rev }, NOW);

beforeEach(() => {
  const g = globalThis as unknown as Record<string, Map<string, unknown> | undefined>;
  // The catalogue too: one test changes its prices.
  for (const key of ["__aeTenantStates", "__aeBilling", "__aeSchoolIdentityV2"]) g[key]?.clear();
  // Camille has a draft in the demo data: the reference case starts without one.
  const state = tenantState(SCHOOL, NOW);
  const camille = state.students.get("s-camille")!.profile;
  camille.birthPlace ||= "Paris";
  for (const c of contracts.readContractList(SCHOOL, { q: "Camille" }, NOW).rows) {
    if (c.status === "brouillon") ok(contracts.writeCancelContract(SCHOOL, gerant, c.id, "Essai", NOW));
  }
});

test("10, 13 : 25 h en 4 fois devient 20 h en 4 fois, puis 1 254 € au centime", () => {
  let draft = { ...withFormula(emptyQuoteDraft(TODAY, 30), formula("f-b25-examen"), undefined), split: "4" };
  assert.equal(read(draft).totals.totalTtc, 152_400);
  assert.deepEqual(read(draft).payment.instalments.map((i) => i.amount), [38_100, 38_100, 38_100, 38_100]);
  draft = withFormula(draft, formula("f-b20"), formula("f-b25-examen"));
  assert.deepEqual([draft.split, draft.title, read(draft).totals.totalTtc], ["4", "Formule B manuelle 20 h", 120_000]);
  assert.deepEqual(read(draft).payment.instalments.map((i) => i.amount), [30_000, 30_000, 30_000, 30_000]);
  const { totals, payment, lines } = read(reference());
  assert.deepEqual([totals.totalHt, totals.vat, totals.totalTtc, lines.length], [104_500, 20_900, 125_400, 5]);
  assert.deepEqual(payment.instalments, [
    { dueDate: "2026-12-26", amount: 31_350 },
    { dueDate: "2027-01-25", amount: 31_350 },
    { dueDate: "2027-02-24", amount: 31_350 },
    { dueDate: "2027-03-26", amount: 31_350 },
  ]);
  // 100 € in three: balanced to the cent; a typed schedule one cent off blocks.
  const hundred = { ...reference(), lines: [{ ...examLine("Autre", "100"), vat: "0", category: "autre" as const }], split: "3" };
  assert.deepEqual(read(hundred).payment.instalments.map((i) => i.amount), [3333, 3333, 3334]);
  const off = reference();
  off.instalments = read(off).payment.instalments.map((i, n) => ({ dueDate: i.dueDate, amount: n ? "313,50" : "313,49" }));
  assert.deepEqual(blocking(off), ["echeances"]);
  assert.equal(code(save(off)), "controle");
});

test("11, 12 : une ligne vide donne deux erreurs, puis une, puis aucune ; le type survit au libellé", () => {
  const base = reference();
  const withLine = (patch: object) => ({ ...base, lines: [...base.lines.filter((l) => !l.added), { ...examLine(), ...patch }] });
  assert.equal(blocking(withLine({ label: "", unit: "", category: "" })).length, 2);
  assert.equal(blocking(withLine({ unit: "" })).length, 1);
  assert.match(read(withLine({ unit: "" })).checks.find((c) => c.blocking)!.message, /tarif à préciser/);
  assert.deepEqual(blocking(withLine({})), []);
  assert.deepEqual(blocking(withLine({ unit: "", offered: true })), []);
  assert.equal(read(withLine({})).checks.some((c) => /tarif/.test(c.message)), false);
  // The ANTS reminder has its own state.
  const noNeph = withLine({});
  noNeph.neph = "";
  assert.deepEqual(read(noNeph).checks.map((c) => [c.id, c.blocking]), [["ants", false]]);
  const renamed = withLine({ label: "Présence le jour J" });
  assert.equal(read(renamed).lines.at(-1)!.category, "accompagnement");
  assert.equal(read(renamed).totals.totalTtc, 125_400);
  // The option and the line are one: unticked then ticked, still one line at 54 €.
  const off = withOption(base, "accompagnement", false, options().formulas);
  const on = withOption(withOption(off, "accompagnement", true, options().formulas), "accompagnement", true, options().formulas);
  assert.deepEqual([read(off).totals.totalTtc, read(on).totals.totalTtc, on.lines.length], [120_000, 125_400, 5]);
  assert.deepEqual(read(on).checks.filter((c) => c.blocking), []);
  // Two of them: to confirm, never silently counted twice.
  const twice = { ...base, lines: [...base.lines, { ...examLine(), key: "ajout-2" }] };
  assert.ok(read(twice).checks.some((c) => c.id === "double-accompagnement" && !c.blocking));
  // An unknown wording is classified by hand.
  assert.equal(draftLineOf({ label: "Séance découverte", quantity: 1, unitPriceHt: 100, vatRate: 2000 }, "x", true).category, "");
});

test("la formule proposée est la plus petite qui couvre l'évaluation", () => {
  assert.equal(suggestFormula(reference(), options().formulas)?.id, "f-b20");
  assert.equal(suggestFormula({ ...reference(), evaluation: { ...reference().evaluation, hours: "23" } }, options().formulas)?.drivingHours, 25);
  assert.equal(suggestFormula({ ...reference(), evaluation: { ...reference().evaluation, source: "" } }, options().formulas), undefined);
});

test("changer de formule signale les lignes retouchées et garde les ajouts", () => {
  const draft = reference();
  assert.deepEqual(customisedLines(draft, formula("f-b20")), []);
  draft.lines[3].unit = "44,00";
  assert.deepEqual(customisedLines(draft, formula("f-b20")), ["Leçon de conduite B manuelle"]);
  assert.equal(withFormula(draft, formula("f-b30"), formula("f-b20")).lines.at(-1)!.category, "accompagnement");
});

test("07, 08 : changer d'élève efface tout de l'ancien ; les signataires suivent l'âge et la formation", () => {
  const first = withClient(reference(), person("s-lea"));
  const second = withClient({ ...first, companion: "Paul", confirmed: ["x"] }, person("s-camille"));
  assert.deepEqual([second.companion, second.guardianName, second.confirmed.length], ["", person("s-camille").file!.guardian?.name ?? "", 0]);
  assert.equal(JSON.stringify(second).includes(first.name), false);
  const roles = (draft: QuoteDraft) => {
    const { number } = ok(save(confirmAll(draft))).data.document;
    return doc(number).signers!.map((s) => s.role);
  };
  assert.deepEqual(roles(reference()), ["eleve"]);
  assert.deepEqual(roles({ ...reference(), funding: "cpf" }), ["eleve"]);
  const minor = { ...reference(), birthDate: "2010-02-11", guardianName: "Anne Martin" };
  assert.deepEqual(roles(minor), ["eleve", "representant_legal"]);
  assert.deepEqual(blocking({ ...minor, guardianName: "" }), ["representant"]);
  const aac = { ...minor, licence: "aac" as const, companion: "Luc Martin" };
  assert.deepEqual(roles(aac), ["eleve", "representant_legal", "accompagnateur"]);
  assert.deepEqual(blocking({ ...aac, companion: "" }), ["accompagnateur"]);
});

test("09 : sans évaluation le brouillon passe, la création non ; une fiche inventée est refusée", () => {
  const none = { ...reference(), evaluation: { ...reference().evaluation, source: "" as const } };
  ok(save(none, "brouillon"));
  assert.equal(code(save(none)), "controle");
  assert.equal(code(save({ ...reference(), evaluation: { ...reference().evaluation, confirmed: false } })), "controle");
  assert.equal(code(save({ ...reference(), evaluation: { ...reference().evaluation, source: "fiche" } })), "evaluation");
  // A real sheet: its hours are read from the file, never from the form.
  const jules = withFormula(withClient(emptyQuoteDraft(TODAY, 30), person("u-jules")), formula("f-b35"), undefined);
  const real = jules.evaluation.hours;
  const { number } = ok(save({ ...confirmAll(jules), evaluation: { ...jules.evaluation, hours: "2" } }, "brouillon")).data.document;
  assert.equal(String(doc(number).quote!.evaluation!.hours), real);
  // With a sheet signed in the app, the contract ignores paper: so does the quote.
  assert.equal(code(save(reference("u-jules"))), "evaluation");
});

test("14 : brouillon repris, double clic, signature vide, refus et copie", () => {
  const blank = ok(save(emptyQuoteDraft(TODAY, 30), "brouillon")).data.document;
  assert.equal(blank.status, "brouillon");
  const { number } = ok(save(reference(), "brouillon")).data.document;
  assert.deepEqual(administratif.readQuoteDraftOf(SCHOOL, number, NOW), reference());
  assert.equal(code(op(number, { op: "envoyer" })), "etat");
  const twice = [1, 2].map(() => ok(save(reference(), "creer", number, "double-clic-1")).data.document.number);
  assert.deepEqual(twice, [number, number]);
  assert.equal(doc(number).status, "a_signer");
  assert.equal(code(onSite(number, "eleve", { signature: { format: "strokes", strokes: [] } })), "signature_invalide");
  assert.equal(code(onSite(number, "eleve", { acknowledged: false })), "acquittement");
  assert.equal(code(onSite(number, "eleve", { version: 9 })), "perime");
  const copy = ok(op(number, { op: "dupliquer" })).data.document;
  assert.notEqual(copy.number, number);
  ok(op(number, { op: "refuser", reason: "Trop cher" }));
  const draft = confirmAll(administratif.readQuoteDraftOf(SCHOOL, copy.number, NOW)!);
  ok(save(draft, "creer", copy.number));
  ok(onSite(copy.number, "eleve"));
  assert.deepEqual([doc(number).status, doc(number).refusal?.reason, doc(number).seal], ["refuse", "Trop cher", undefined]);
  assert.equal(doc(copy.number).status, "signe");
  const { quotes } = administratif.readBillingList(SCHOOL, { unit: "mois", date: TODAY, q: "", type: "tous", showCancelled: false }, NOW);
  for (const { status, count } of quotes) {
    assert.equal(administratif.readBillingList(SCHOOL, { unit: "mois", date: TODAY, q: "", type: "tous", status, showCancelled: false }, NOW).totalCount, count);
  }
});

test("22 : le scellé du devis se vérifie, une copie modifiée échoue, une déclaration n'est pas scellée", () => {
  const number = signedQuote();
  assert.equal(doc(number).seal?.verified, true);
  const g = globalThis as unknown as { __aeBilling: Map<string, { docs: Array<{ number: string; title: string }> }> };
  g.__aeBilling.get(SCHOOL)!.docs.find((d) => d.number === number)!.title = "Autre titre";
  assert.equal(doc(number).seal?.verified, false);
  const declared = ok(save(reference())).data.document.number;
  ok(op(declared, { op: "signer" }));
  assert.deepEqual([doc(declared).status, doc(declared).seal, doc(declared).signature?.method], ["signe", undefined, "agence"]);
  assert.ok(doc(declared).signature?.declaredBy);
});

test("scellé : l'empreinte d'un prospect reste la même après son inscription", () => {
  const prospect = options().clients.find((c) => c.kind === "prospect")!;
  const { number } = ok(save(confirmAll({ ...withClient(reference(), prospect), birthDate: "2000-02-11", address: "3 rue des Lilas\n75011 Paris", evaluation: reference().evaluation }))).data.document;
  ok(onSite(number, "eleve"));
  const { sha256 } = doc(number).seal!;
  administratif.writeProspectEnrolled(SCHOOL, prospect.id, "s-camille", NOW);
  assert.equal(doc(number).client.refId, "s-camille");
  assert.deepEqual(doc(number).seal, { sha256, sealedAt: NOW.toISOString(), verified: true });
  stored(number).client.name = "Autre nom";
  assert.equal(doc(number).seal?.verified, false);
});

test("scellé : le nom de l'école est figé à la signature, vivant avant ; un devis scellé sans ce nom reste valide", () => {
  const tenant = findTenantBySlug(SCHOOL)!;
  const { name } = tenant;
  const number = signedQuote();
  const declared = ok(save(reference())).data.document.number;
  assert.equal(doc(declared).school, undefined);
  ok(op(declared, { op: "signer" }));
  try {
    tenant.name = "Nouveau nom";
    assert.deepEqual([doc(number).school?.name, doc(number).seal?.verified, doc(declared).school?.name], [name, true, name]);
    assert.equal(ok(op(number, { op: "dupliquer" })).data.document.school, undefined);
  } finally {
    tenant.name = name;
  }
  // As sealed before the name was kept: hashed without it.
  const old = stored(number);
  const { title, issuedAt, validUntil, client, lines, totals, note, issuer, quote, version, signers } = old;
  delete old.school;
  old.sealed.sha256 = createHash("sha256").update(canonicalJson({ number, title, issuedAt, validUntil, client, lines, totals, note, issuer, quote, version, signers })).digest("hex");
  assert.equal(doc(number).seal?.verified, true);
});

test("fiche élève : un devis signé prime sur une copie plus récente", () => {
  const step = () => readDossier(SCHOOL, "s-camille", NOW, gerant)!.money.find((x) => x.id === "devis")!;
  const number = signedQuote();
  const copy = ok(administratif.writeBillingOperation(SCHOOL, gerant, number, { op: "dupliquer" }, later(1))).data.document.number;
  assert.equal(doc(copy).status, "brouillon");
  assert.deepEqual([step().status, step().done, step().detail.startsWith(number)], ["Signé", true, true]);
});

test("21 : lien révoqué, expiré, ancienne version, autre élève : refusés", () => {
  const draft = confirmAll(withFormula(withClient(emptyQuoteDraft(TODAY, 30), person("u-jules")), formula("f-b35"), undefined));
  const { number } = ok(save(draft)).data.document;
  const ask = (student = "u-jules", now = NOW) => administratif.writeRequestQuoteCode(SCHOOL, student, "eleve", number, now);
  const sign = (version: string, now = NOW) => administratif.writeSignQuote(SCHOOL, "u-jules", "eleve", number, { signature: drawing, acknowledged: true, code: "123456", version }, now);
  assert.equal(code(ask()), "introuvable");
  ok(op(number, { op: "envoyer" }));
  assert.equal(code(ask("s-camille")), "introuvable");
  ok(ask());
  assert.equal(code(sign("7")), "perime");
  assert.equal(code(ask("u-jules", later(8))), "lien");
  ok(op(number, { op: "revoquer" }));
  assert.equal(code(sign("1")), "lien");
  ok(op(number, { op: "modifier" }));
  ok(save(draft, "creer", number));
  ok(op(number, { op: "envoyer" }));
  ok(ask());
  assert.equal(code(sign("1")), "perime");
  ok(sign("2"));
  assert.equal(doc(number).seal?.verified, true);
  assert.equal(code(sign("2")), "statut");
});

test("20 : à deux signataires, le devis reste à signer jusqu'au second", () => {
  const { number } = ok(save(confirmAll({ ...reference(), birthDate: "2010-02-11", guardianName: "Anne Martin" }))).data.document;
  ok(onSite(number, "eleve"));
  assert.deepEqual([doc(number).status, doc(number).seal], ["a_signer", undefined]);
  assert.equal(code(onSite(number, "eleve")), "deja_signe");
  assert.equal(code(onSite(number, "accompagnateur")), "introuvable");
  ok(onSite(number, "representant_legal"));
  assert.deepEqual([doc(number).status, doc(number).seal?.verified], ["signe", true]);
});

test("15, 16, 17 : un seul contrat, fidèle au devis malgré le catalogue ; aucune facture avant le contrat signé", () => {
  const number = signedQuote();
  assert.equal(code(op(number, { op: "facturer" })), "contrat_requis");
  assert.notEqual(code(administratif.readDepositOffer(SCHOOL, "s-camille", NOW)), "ok");
  const f = formula("f-b20");
  ok(writeFormula(SCHOOL, gerant, { ...f, lines: f.lines.map((l) => ({ ...l, unitPriceHt: l.unitPriceHt + 1000 })) }, NOW));
  const first = ok(contractFrom(number)).data.contract;
  const second = ok(contractFrom(number)).data.contract;
  assert.equal(first.id, second.id);
  assert.equal(first.formula!.totals.totalTtc, 125_400);
  assert.deepEqual(first.formula!.lines.map((l) => l.totalTtc), [3_000, 5_000, 4_000, 108_000, 5_400]);
  assert.equal(first.formula!.drivingHours, 20);
  assert.deepEqual([first.quote?.baseTtc, first.quote?.supplementTtc, first.quote?.differs], [120_000, 5_400, false]);
  assert.deepEqual([first.payment.split, first.payment.method, first.payment.instalments.map((i) => i.amount)], [4, "cheque", [31_350, 31_350, 31_350, 31_350]]);
  assert.deepEqual([first.evaluation?.source, first.evaluation?.hours, first.evaluation?.date], ["bureau", 20, "2026-11-02"]);
  assert.deepEqual([first.compliance?.support, first.compliance?.evaluator], ["tablette", "Sophie Laurent"]);
  assert.match(first.specialConditions, new RegExp(number));
  assert.equal(first.conclusionMode, null);
  assert.equal(doc(number).contract?.id, first.id);
});

/** The contract of the reference case, ready but for its mode of conclusion. */
function preparedContract(): string {
  const { id } = ok(contractFrom(signedQuote())).data.contract;
  ok(contracts.writeSaveContractEvaluation(SCHOOL, gerant, id, { evaluation: { mode: "bureau", date: "2026-11-02", hours: 20, practicalPoints: null }, startDate: "2027-01-07", durationMonths: 12 }, NOW));
  const { payment } = detail(id).contract;
  ok(contracts.writeSaveContractPayment(SCHOOL, gerant, id, { split: 4, method: "cheque", followUp: "manuel", instalments: payment.instalments.map(({ dueDate, amount }) => ({ dueDate, amount })) } as never, NOW));
  return id;
}
const submit = (id: string, channel: "face_a_face" | "distance" = "face_a_face") => contracts.writeSubmitContract(SCHOOL, gerant, id, { reread: true, version: detail(id).version, channel }, NOW);

test("01, 05, 06 : mode vide refusé avec la raison ; un vieux choix ne remplace pas le nouveau ; le canal n'y touche pas", () => {
  const id = preparedContract();
  assert.deepEqual(detail(id).contract.completeness.rubrics.filter((r) => r.applicable && !r.complete).map((r) => r.id), ["controle"]);
  for (const channel of ["face_a_face", "distance"] as const) {
    const refused = submit(id, channel);
    assert.equal(refused.ok ? "" : refused.error, CONCLUSION_REQUIRED);
  }
  assert.equal(code(contracts.writeSignContractInPerson(SCHOOL, gerant, true, id, null, { role: "eleve", signature: drawing, acknowledged: true }, NOW)), "statut");
  assert.equal(detail(id).contract.status, "brouillon");
  assert.equal(code(choose(id, "ailleurs" as never, 1)), "invalide");
  const before = detail(id).version;
  ok(choose(id, "hors_etablissement", 2));
  assert.equal(code(choose(id, "locaux", 1)), "perime");
  assert.equal(detail(id).contract.conclusionMode, "hors_etablissement");
  assert.equal(code(contracts.writeSubmitContract(SCHOOL, gerant, id, { reread: true, version: before, channel: "face_a_face" }, NOW)), "version");
  ok(submit(id));
  assert.deepEqual([detail(id).contract.conclusionMode, detail(id).contract.withdrawalApplicable], ["hors_etablissement", true]);
});

test("02, 03, 04 : chaque mode écrit sa propre clause, la ville n'en choisit aucune", () => {
  const id = preparedContract();
  ok(contracts.writeAutofillCompliance(SCHOOL, gerant, id, NOW));
  assert.deepEqual([detail(id).contract.compliance?.place, detail(id).contract.conclusionMode], ["Paris", null]);
  const clause = () => buildContractDocument(detail(id).contract as never, NOW.toISOString()).article5.validity.text;
  assert.match(clause(), /conclu à Paris,[^]*Mode de conclusion : À compléter/);
  ok(choose(id, "locaux", 1));
  assert.match(clause(), /n'ouvre pas de délai légal/);
  ok(choose(id, "distance", 2));
  assert.match(clause(), /conclu à distance[^]*14 jours/);
});

test("18, 19, 20 : prix hors forfait à part ; encaissement manuel ; signatures puis facturation ouverte", () => {
  const id = preparedContract();
  ok(choose(id, "locaux", 1));
  const { contract } = detail(id);
  assert.equal(contract.formula!.totals.totalTtc, 125_400);
  assert.ok(contract.unitPrices.every((u) => u.priceTtc > 100));
  ok(submit(id));
  const sign = (role: "etablissement" | "eleve") => contracts.writeSignContractInPerson(SCHOOL, gerant, true, id, null, { role, signature: drawing, acknowledged: true }, NOW);
  ok(sign("eleve"));
  const partial = detail(id).contract;
  assert.deepEqual([partial.status, partial.seal, partial.signers.filter((s) => s.signature).length], ["a_signer", null, 1]);
  assert.equal(code(op(partial.quote!.number, { op: "facturer" })), "contrat_requis");
  ok(sign("etablissement"));
  const signed = detail(id).contract;
  assert.deepEqual([signed.status, signed.seal?.verified], ["signe_verrouille", true]);
  assert.notEqual(signed.seal!.sha256, signed.quote!.sha256);
  assert.equal(doc(signed.quote!.number).billable, true);
  const instalments = tenantState(SCHOOL, NOW).students.get("s-camille")!.installments.filter((i) => i.contractReference);
  assert.deepEqual(instalments.map((i) => [i.amount, i.manual]), Array.from({ length: 4 }, () => [313.5, true]));
});

test("les textes gardés comme modèle ne portent aucun nom d'élève", () => {
  const id = preparedContract();
  const texts = (theory: string) => ok(contracts.writeSaveContractControl(SCHOOL, gerant, id, { specialConditions: "", compliance: { place: "", support: null, evaluator: "", evaluatorLicence: "", evaluatorLicenceDate: null, theory, practice: "", examRegistration: "", rulesAnnexed: true } }, NOW));
  const { firstName } = detail(id).contract.student;
  texts(`Cours en salle pour ${firstName}`);
  assert.equal(code(contracts.writeKeepContractTexts(SCHOOL, gerant, id, NOW)), "nominatif");
  texts("Cours en salle et code en ligne");
  ok(contracts.writeKeepContractTexts(SCHOOL, gerant, id, NOW));
});

test("entreprise : elle est identifiée, signe le devis avec l'élève, et le contrat la nomme", () => {
  const company = { siret: "824 157 693 00014", address: "4 rue des Lilas, 75011 Paris", contact: "Nadia Benali" };
  const base = { ...reference(), funding: "entreprise" as const, funder: "Transports Lilas" };
  assert.deepEqual(blocking({ ...base, funder: "", company: { siret: "", address: "", contact: "" } }), ["financeur", "entreprise-siret", "entreprise-adresse", "entreprise-representant"]);
  assert.deepEqual(blocking({ ...base, company: { ...company, siret: "82415769300015" } }), ["entreprise-siret"]);
  const draft = confirmAll({ ...base, company });
  const { number } = ok(save(draft)).data.document;
  assert.deepEqual(doc(number).quote!.company, { ...company, siret: "82415769300014" });
  assert.deepEqual(doc(number).signers!.map((s) => [s.role, s.name]), [["eleve", doc(number).client.name], ["entreprise", "Nadia Benali"]]);
  // One signature is not enough.
  ok(onSite(number, "eleve"));
  assert.equal(doc(number).status, "a_signer");
  ok(onSite(number, "entreprise"));
  assert.equal(doc(number).status, "signe");
  assert.ok(doc(number).seal!.verified);
  const { contract } = ok(contractFrom(number)).data;
  assert.match(contract.specialConditions, /Entreprise \(Transports Lilas, SIRET 82415769300014\)/);
  assert.deepEqual(contract.student.id, "s-camille");
  // Another student: the company of the previous one is gone.
  const other = withClient(draft, person("s-jules"));
  assert.deepEqual([other.funding, other.funder, other.company.siret], ["sans_tiers", "", ""]);
});

test("entreprise : un brouillon d'avant ce profil s'ouvre toujours", () => {
  const { number } = ok(save(reference(), "brouillon")).data.document;
  delete stored(number).draft.company;
  const draft = administratif.readQuoteDraftOf(SCHOOL, number, NOW)!;
  assert.deepEqual(draft.company, { siret: "", address: "", contact: "" });
  assert.doesNotThrow(() => read(draft));
});

test("évaluation papier : le justificatif va au dossier de l'élève, chaque version reste", () => {
  const file = (name: string, replaces: string | null) => writeFile(SCHOOL, { by: "Claire Dupont", origin: "bureau" }, "s-camille", PAPER_EVALUATION_KEY, { version: randomUUID(), replaces, fileName: name, kind: "pdf", bytes: new TextEncoder().encode(`%PDF-${name}`) }, NOW);
  assert.equal(person("s-camille").file!.evaluationCopy, null);
  const first = ok(file("fiche.pdf", null)).data.version;
  assert.equal(code(file("autre.pdf", null)), "modifie");
  const second = ok(file("fiche-2.pdf", first.id)).data.version;
  assert.deepEqual(person("s-camille").file!.evaluationCopy, { id: second.id, fileName: "fiche-2.pdf" });
  const content = (version: string | null) => new TextDecoder().decode(readFile(SCHOOL, "s-camille", PAPER_EVALUATION_KEY, version, NOW)!.bytes!);
  assert.deepEqual([content(null), content(first.id)], ["%PDF-fiche-2.pdf", "%PDF-fiche.pdf"]);
  assert.equal(readFile(SCHOOL, "s-jules", PAPER_EVALUATION_KEY, null, NOW), null);
});

test("coût total réaliste et mentions : ce qui manque au devis, aux tarifs des réglages, figé dans le devis", () => {
  const quoteOf = (draft: QuoteDraft) => ok(save(confirmAll(draft))).data.document.quote!;
  // The exam is a line of the reference quote: nothing is left out.
  const whole = quoteOf(reference());
  assert.deepEqual(whole.extras, []);
  assert.equal(whole.mentions!.length, 6);
  assert.ok(whole.mentions!.some((m) => /hors forfait : 60,00\s€ TTC/.test(m)) && whole.mentions!.some((m) => /jusqu'à 48\sh avant/.test(m)));
  // Without it, and with an evaluation above the hours of the formula.
  const base = reference();
  const short = { ...base, lines: base.lines.filter((l) => !l.added), evaluation: { ...base.evaluation, hours: "25" } };
  const { number, quote } = ok(save(confirmAll(short))).data.document;
  assert.deepEqual(quote!.extras!.map((e) => e.amount), [30_000, 7_000]);
  // No price in the settings: said, never guessed; the quote already made keeps its own.
  const { unitPrices, durationMonths } = readContractDefaults(SCHOOL, NOW);
  ok(writeContractDefaults(SCHOOL, gerant, { unitPrices: unitPrices.map(({ kind, priceTtc }) => ({ kind, priceTtc: kind === "accompagnement_examen" ? 0 : priceTtc })), durationMonths }, NOW));
  assert.deepEqual(quoteOf({ ...base, lines: base.lines.filter((l) => !l.added) }).extras, [{ label: "Accompagnement à l'examen", amount: null }]);
  assert.equal(doc(number).quote!.extras![1].amount, 7_000);
  // An hour pack is not a training.
  const pack = options().pricingFormulas.find((f) => f.tracks.length === 0)!;
  assert.deepEqual(quoteOf({ ...withFormula(reference(), pack, formula("f-b20")), lines: withFormula(emptyQuoteDraft(TODAY, 30), pack, undefined).lines }).extras, []);
});

test("filigrane : sur un brouillon ou un contrat annulé, jamais sur un contrat envoyé à signer", () => {
  const { contract } = detail(ok(contractFrom(signedQuote())).data.contract.id);
  const mark = (status: typeof contract.status) => buildContractDocument({ ...contract, status }, NOW.toISOString()).watermark;
  assert.deepEqual((["brouillon", "a_signer", "signe_verrouille", "annule"] as const).map(mark), ["Brouillon", null, null, "Annulé"]);
});
