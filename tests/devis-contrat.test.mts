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
import { contractSourceOf, readDossier, writePaperEvaluation } from "@/lib/mock/student-dossier";
import { readFile, writeFile } from "@/lib/mock/student-files";
import { customisedLines, draftLineOf, drivingDetail, emptyQuoteDraft, evaluationDraft, fundingNames, isDemoSigned, matchingFormulas, quoteFor, readQuoteDraft, refit, withClient, withFileEvaluation, withFormula, withHours, withOption, withTotal } from "@/lib/quote-rules";
import { FINANCERS } from "@/lib/mock/data";
import { PAPER_EVALUATION_KEY } from "@/lib/student-dossier";
import type { BillingClientChoice, ContractConclusionMode, FieldSignature, Permission, QuoteDraft, QuoteSignerRole } from "@/lib/types";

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

/** The paper report in the student's file: the evaluation their quotes rely on. */
const report = (hours = "20", studentId = "s-camille") =>
  ok(writePaperEvaluation(SCHOOL, "Claire Dupont", studentId, { date: "2026-11-02", hours, evaluator: "Sophie Laurent", role: "moniteur", support: "tablette", confirmed: true }, NOW));

/** The reference case: 25 h then 20 h, the exam added by hand, a paper report of 20 h, paid in 4. */
function reference(studentId = "s-camille"): QuoteDraft {
  let draft = withClient(emptyQuoteDraft(TODAY, 30), person(studentId));
  draft = withFormula(draft, formula("f-b25-examen"));
  draft = { ...draft, split: "4", method: "cheque" };
  draft = withFormula(draft, formula("f-b20"));
  draft = { ...draft, lines: [...draft.lines, examLine()] };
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
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const stateSize = (): number => (globalThis as any).__aeBilling.get(SCHOOL).docs.length;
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
  report();
});

test("10, 13 : 25 h en 4 fois devient 20 h en 4 fois, puis 1 254 € au centime", () => {
  let draft = { ...withFormula(emptyQuoteDraft(TODAY, 30), formula("f-b25-examen")), split: "4" };
  assert.equal(read(draft).totals.totalTtc, 152_400);
  assert.deepEqual(read(draft).payment.instalments.map((i) => i.amount), [38_100, 38_100, 38_100, 38_100]);
  draft = withFormula(draft, formula("f-b20"));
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
  const matches = (patch: Partial<QuoteDraft["evaluation"]>) => matchingFormulas({ ...reference(), evaluation: { ...reference().evaluation, ...patch } }, options().formulas).map((f) => f.id);
  assert.deepEqual(matches({}), ["f-b20"]);
  // Two offers of the same volume: a choice to make, never one taken alone.
  assert.deepEqual(matches({ hours: "23" }), ["f-b25", "f-b25-examen"]);
  assert.deepEqual([matches({ source: "" }), matches({ hours: "60" })], [[], []]);
});

test("changer de formule signale les lignes retouchées et garde les ajouts", () => {
  const draft = reference();
  assert.deepEqual(customisedLines(draft, formula("f-b20")), []);
  draft.lines[3].unit = "44,00";
  assert.deepEqual(customisedLines(draft, formula("f-b20")), ["Leçon de conduite B manuelle"]);
  assert.equal(withFormula(draft, formula("f-b30")).lines.at(-1)!.category, "accompagnement");
});

test("07, 08 : changer d'élève efface tout de l'ancien ; les signataires suivent l'âge et la formation", () => {
  const lea = person("s-lea");
  const first = withClient(reference(), { ...lea, file: { ...lea.file!, companion: "Paul Marchand" } });
  assert.equal(first.companion, "Paul Marchand");
  const second = withClient({ ...first, confirmed: ["x"] }, person("s-camille"));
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
  assert.deepEqual(blocking({ ...minor, licence: "aac", companion: "Luc Martin" }), ["formule-incompatible"]);
  const aac = withFormula({ ...minor, licence: "aac", companion: "Luc Martin" }, formula("f-aac"));
  assert.deepEqual(roles(aac), ["eleve", "representant_legal", "accompagnateur"]);
  assert.deepEqual(blocking({ ...aac, companion: "" }), ["accompagnateur"]);
});

test("09 : l'évaluation est celle du dossier, jamais celle que dit le navigateur", () => {
  // What the browser drops or changes: read again in the file; to create, it must be the one that was shown.
  const typed = (patch: Partial<QuoteDraft["evaluation"]>) => ({ ...reference(), evaluation: { ...reference().evaluation, ...patch } });
  for (const patch of [{ source: "" as const }, { hours: "2" }, { source: "fiche" as const }]) {
    const { number } = ok(save(typed(patch), "brouillon")).data.document;
    assert.deepEqual([doc(number).quote!.evaluation!.source, doc(number).quote!.evaluation!.hours], ["papier", 20]);
    assert.equal(code(save(typed(patch))), "evaluation");
  }
  const jules = withFormula(withClient(emptyQuoteDraft(TODAY, 30), person("u-jules")), formula("f-b35"));
  const { number } = ok(save({ ...confirmAll(jules), evaluation: { ...jules.evaluation, hours: "2" } }, "brouillon")).data.document;
  assert.equal(String(doc(number).quote!.evaluation!.hours), jules.evaluation.hours);
  // With a sheet signed in the app, the contract ignores paper: so does the quote.
  assert.equal(code(save({ ...reference("u-jules"), evaluation: reference().evaluation })), "evaluation");
  // Corrected in the file while the quote was open: said, then taken back from the draft.
  const open = reference();
  report("25");
  assert.equal(code(save(open)), "evaluation");
  const kept = ok(save(open, "brouillon")).data.document.number;
  assert.equal(administratif.readQuoteDraftOf(SCHOOL, kept, NOW)!.evaluation.hours, "25");
});

/** Every person the quote editor can start from, without an evaluation. */
const nobodyEvaluated = (): QuoteDraft[] => [
  { ...reference(), clientKind: "manuel", clientRef: "", evaluation: emptyQuoteDraft(TODAY, 30).evaluation },
  ...options().clients.filter((c) => !c.file?.evaluation).map((c) => withFormula(withClient(emptyQuoteDraft(TODAY, 30), c), formula("f-b20"))),
];

test("D01 : sans évaluation, ni brouillon, ni création, ni copie, ni envoi, ni signature", () => {
  const drafts = nobodyEvaluated();
  const before = stateSize();
  assert.ok(drafts.length > 5);
  for (const draft of drafts) {
    for (const intent of ["brouillon", "creer"] as const) assert.equal(code(save(draft, intent)), "evaluation", draft.name);
    assert.equal(read(draft).ready, false);
    assert.ok(read(draft).checks.every((c) => c.section === "eleve" || c.section === "evaluation"));
  }
  assert.equal(stateSize(), before);
  // Incomplete, in the future, or without hours: still none.
  const manual = { ...drafts[0], evaluation: reference().evaluation };
  ok(save(manual, "brouillon"));
  for (const patch of [{ date: "" }, { date: "2027-01-02" }, { hours: "0" }, { hours: "" }, { evaluator: "" }, { confirmed: false }]) {
    assert.equal(code(save({ ...manual, evaluation: { ...manual.evaluation, ...patch } }, "brouillon")), "evaluation");
  }
  // A draft made before the rule: kept as it is, it goes nowhere until the evaluation is there.
  const old = options().clients.find((c) => c.kind === "eleve" && !c.file?.evaluation)!;
  const { number } = ok(save(manual, "brouillon")).data.document;
  Object.assign(stored(number), { client: { ...stored(number).client, kind: "eleve", refId: old.id }, draft: { ...stored(number).draft, clientKind: "eleve", clientRef: old.id } });
  assert.equal(doc(number).evaluationMissing, true);
  for (const op1 of ["envoyer", "signer", "dupliquer"] as const) assert.notEqual(code(op(number, { op: op1 })), "ok", op1);
  assert.equal(withFileEvaluation(administratif.readQuoteDraftOf(SCHOOL, number, NOW)!, null).evaluation.hours, "20");
  report("20", old.id);
  assert.equal(doc(number).evaluationMissing, undefined);
});

/** The same student asking for another training. */
const asking = (licence: NonNullable<BillingClientChoice["licence"]>, gearbox: "" | "manuelle" | "automatique" = "", hours = 20): BillingClientChoice => {
  const camille = person("s-camille");
  return { ...camille, id: `essai-${licence}`, name: "Autre Élève", licence, file: { ...camille.file!, gearbox, evaluation: { ...camille.file!.evaluation!, hours } } } as BillingClientChoice;
};

test("D01, D02 : un élève après l'autre, rien ne reste ; la formule suit le permis et l'évaluation", () => {
  const camille = quoteFor(person("s-camille"), options());
  assert.deepEqual([camille.formulaId, camille.title, camille.lines.length, read(camille).totals.totalTtc], ["f-b20", "Formule B manuelle 20 h", 4, 120_000]);
  const aac = quoteFor(asking("aac", "manuelle"), options());
  assert.deepEqual([aac.formulaId, read(aac).totals.totalTtc], ["f-aac", 129_000]);
  assert.deepEqual(quoteFor(person("s-camille"), options()), camille);
  assert.doesNotMatch(JSON.stringify(camille), /AAC|accompagnée/i);
  // The same quote, another licence: nothing of the AAC is left.
  const changed = refit({ ...aac, licence: "b" }, aac, options().formulas);
  assert.deepEqual([changed.formulaId, changed.title, changed.lines], ["f-b20", camille.title, camille.lines]);
  assert.equal(quoteFor(asking("cs", "manuelle", 30), options()).formulaId, "f-cs30");
  assert.equal(quoteFor(asking("b_auto"), options()).formulaId, "f-auto20");
  // The formula of a shortcut only when the evaluation leads to it.
  assert.equal(quoteFor(person("s-camille"), options(), "f-b30").formulaId, "f-b20");
  assert.equal(quoteFor(asking("b", "", 25), options()).formulaId, "");
  assert.equal(quoteFor(asking("b", "", 25), options(), "f-b25-examen").formulaId, "f-b25-examen");
  // More than the catalogue: nothing alone; the largest formula, brought to the hours evaluated.
  const long = quoteFor(asking("b", "", 48), options());
  assert.equal(long.formulaId, "");
  assert.equal(read(withHours(withFormula(long, formula("f-b40")), 48)).drivingHours, 48);
  // Hours evaluated for the other gearbox: to confirm, never taken as they are.
  const mixed = quoteFor({ ...asking("b_auto"), file: { ...asking("b_auto").file!, evaluation: { source: "fiche", date: TODAY, evaluator: "Sophie Laurent", support: null, hours: 20, estimated: false, gearbox: "manuelle" } } }, options());
  assert.deepEqual(read(mixed).checks.filter((c) => c.section === "evaluation").map((c) => [c.id, c.blocking]), [["evaluation-boite", false]]);
  // Another evaluation: the formula proposed follows, a formula reworked by hand stays.
  const more = evaluationDraft({ ...person("s-camille").file!.evaluation!, hours: 30 });
  assert.equal(refit({ ...camille, evaluation: more }, camille, options().formulas).formulaId, "f-b30");
  const reworked = { ...camille, lines: camille.lines.map((l) => ({ ...l, offered: l.category === "dossier" })) };
  assert.equal(refit({ ...reworked, evaluation: more }, reworked, options().formulas).formulaId, "f-b20");
});

test("D03, D04 : options au centime, échéances qui suivent, une heure d'examen blanc dite à part", () => {
  const { formulas } = options();
  let draft: QuoteDraft = { ...quoteFor(person("s-camille"), options()), split: "4" };
  assert.match(drivingDetail(read(draft).lines), /^20\sh$/);
  const steps = (["accompagnement", "rendez_vous", "examen_blanc"] as const).map((category) => {
    draft = withOption(draft, category, true, formulas);
    return read(draft).totals.totalTtc;
  });
  assert.deepEqual(steps, [125_400, 128_400, 133_400]);
  const { totals, payment, lines, drivingHours } = read(draft);
  assert.deepEqual([totals.totalHt, totals.vat, lines.length, drivingHours], [111_167, 22_233, 7, 21]);
  assert.match(drivingDetail(lines), /^20\sh de leçons \+ 1\sh d'examen blanc$/);
  assert.deepEqual(payment.instalments.map((i) => i.amount), [33_350, 33_350, 33_350, 33_350]);
  // Dates chosen by hand stay when the total moves; the cents go to the last one.
  const dates = ["2026-12-26", "2027-02-01", "2027-03-01", "2027-04-01"];
  const typed = { ...draft, instalments: dates.map((dueDate) => ({ dueDate, amount: "333,50" })) };
  const less = withOption(typed, "examen_blanc", false, formulas);
  assert.deepEqual(blocking(less), ["echeances"]);
  const followed = withTotal(less, read(less).totals.totalTtc);
  assert.deepEqual([followed.instalments!.map((i) => i.dueDate), blocking(followed)], [dates, []]);
  assert.deepEqual(withTotal(typed, 100_01).instalments!.map((i) => i.amount), ["25,00", "25,00", "25,00", "25,01"]);
  // A formula that includes the option added by hand counts it once.
  const included = withFormula(draft, formula("f-aac"));
  for (const category of ["accompagnement", "code", "dossier", "evaluation"]) assert.ok(included.lines.filter((l) => l.category === category).length <= 1, category);
});

test("D05 : le financeur de la fiche garde son nom, « Personnel » compris", () => {
  const names = FINANCERS.map((financer) => {
    const camille = person("s-camille");
    return fundingNames(quoteFor({ ...camille, file: { ...camille.file!, financer } }, options()));
  });
  // « Employeur » and « Permis à 1 € par jour » keep the wording the quotes already had.
  assert.deepEqual(names.map((n) => n.join(", ")), ["Personnel", "CPF", "France Travail", "Entreprise", "Mission locale", "Permis à 1 €/jour"]);
  assert.deepEqual(fundingNames({ funding: "autre", funder: "Fondation Exemple" }), ["Fondation Exemple"]);
});

test("D01 : le compte rendu d'un prospect passe dans son dossier à l'inscription", () => {
  const prospect = options().clients.find((c) => c.kind === "prospect")!;
  const draft = { ...withClient(reference(), prospect), birthDate: "2000-02-11", address: "3 rue des Lilas\n75011 Paris", evaluation: { ...reference().evaluation, hours: "22" } };
  const { number } = ok(save(draft, "brouillon")).data.document;
  const id = options().clients.find((c) => c.kind === "eleve" && !c.file?.evaluation)!.id;
  administratif.writeProspectEnrolled(SCHOOL, prospect.id, id, NOW);
  assert.deepEqual([person(id).file!.evaluation?.source, person(id).file!.evaluation?.hours], ["papier", 22]);
  assert.deepEqual([doc(number).client.refId, doc(number).evaluationMissing], [id, undefined]);
});

test("14 : brouillon repris, double clic, signature vide, refus et copie", () => {
  assert.equal(code(save(emptyQuoteDraft(TODAY, 30), "brouillon")), "evaluation");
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
  const draft = confirmAll(withFormula(withClient(emptyQuoteDraft(TODAY, 30), person("u-jules")), formula("f-b35")));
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

test("refus depuis l'espace élève : le sien, tant qu'il est à signer, avec son motif", () => {
  const { number } = ok(save(confirmAll(withFormula(withClient(emptyQuoteDraft(TODAY, 30), person("u-jules")), formula("f-b35"))))).data.document;
  const refuse = (student = "u-jules", reader: "eleve" | "representant_legal" = "eleve") => administratif.writeRefuseQuote(SCHOOL, student, reader, number, " Trop cher ", NOW);
  ok(op(number, { op: "envoyer" }));
  assert.deepEqual([code(refuse("s-camille")), code(refuse("u-jules", "representant_legal"))], ["introuvable", "non_requis"]);
  assert.equal(doc(number).status, "a_signer");
  ok(refuse());
  assert.deepEqual([doc(number).status, doc(number).refusal?.reason], ["refuse", "Trop cher"]);
  assert.equal(code(refuse()), "statut");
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
  report("25");
  const short = { ...base, lines: base.lines.filter((l) => !l.added), evaluation: { ...base.evaluation, hours: "25" } };
  const { number, quote } = ok(save(confirmAll(short))).data.document;
  assert.deepEqual(quote!.extras!.map((e) => e.amount), [30_000, 7_000]);
  report("20");
  // No price in the settings: said, never guessed; the quote already made keeps its own.
  const { unitPrices, durationMonths } = readContractDefaults(SCHOOL, NOW);
  ok(writeContractDefaults(SCHOOL, gerant, { unitPrices: unitPrices.map(({ kind, priceTtc }) => ({ kind, priceTtc: kind === "accompagnement_examen" ? 0 : priceTtc })), durationMonths }, NOW));
  assert.deepEqual(quoteOf({ ...base, lines: base.lines.filter((l) => !l.added) }).extras, [{ label: "Accompagnement à l'examen", amount: null }]);
  assert.equal(doc(number).quote!.extras![1].amount, 7_000);
  // An hour pack is not a training.
  const pack = options().pricingFormulas.find((f) => f.tracks.length === 0)!;
  assert.deepEqual(quoteOf({ ...withFormula(reference(), pack), lines: withFormula(emptyQuoteDraft(TODAY, 30), pack).lines }).extras, []);
});

test("filigrane : sur un brouillon ou un contrat annulé, jamais sur un contrat envoyé à signer", () => {
  const { contract } = detail(ok(contractFrom(signedQuote())).data.contract.id);
  const mark = (status: typeof contract.status) => buildContractDocument({ ...contract, status }, NOW.toISOString()).watermark;
  assert.deepEqual((["brouillon", "a_signer", "signe_verrouille", "annule"] as const).map(mark), ["Brouillon", null, null, "Annulé"]);
});

// « Envoyer pour signature »: one secret link per signer, without an account.
let links = 0;
const newToken = () => String(++links).padStart(32, "t");
type Invite = Parameters<typeof administratif.writeInviteQuoteSigner>[2];
const invite = (number: string, input: Partial<Invite> = {}, now = NOW) =>
  administratif.writeInviteQuoteSigner(SCHOOL, number, { role: "eleve", version: doc(number, now).version ?? 1, token: newToken(), how: "email", email: "eleve@exemple.fr", ...input }, now);
const byLink = (token: string, input: object = {}, now = NOW) => administratif.writeSignQuoteByLink(SCHOOL, token, { signature: drawing, acknowledged: true, version: 1, ...input }, now);
const closed = (token: string, now = NOW) => {
  const page = administratif.readQuoteLink(SCHOOL, token, now);
  return "closed" in page ? page.closed : "ouvert";
};
const minor = () => ok(save(confirmAll({ ...reference(), birthDate: "2010-02-11", guardianName: "Anne Martin" }))).data.document.number;

test("lien de signature : adresse vérifiée, corrigée sans toucher la fiche, rien n'est signé à l'ouverture", () => {
  const { number } = ok(save(reference())).data.document;
  const before = doc(number).invitations![0];
  assert.equal(before.link, null);
  assert.equal(before.email, before.fileEmail);
  for (const email of ["", "camille", "camille@"]) {
    const refused = invite(number, { email });
    assert.equal(code(refused), "invalide");
    assert.ok(!refused.ok && refused.fieldErrors?.email);
  }
  assert.equal(doc(number).sentAt, null, "une adresse refusée ne crée aucun lien");

  const token = newToken();
  ok(invite(number, { token, how: "lien", email: "" }));
  assert.equal(doc(number).invitations![0].link!.preparedAt, null, "lien créé n'est pas message préparé");
  ok(invite(number, { token, email: "corrigee@exemple.fr" }));
  const after = doc(number).invitations![0];
  assert.deepEqual([after.email, after.fileEmail, after.link!.path], ["corrigee@exemple.fr", before.fileEmail, `/devis/${token}`]);
  assert.ok(after.link!.preparedAt);
  assert.equal(person("s-camille").email, before.fileEmail || null);
  assert.equal(code(invite(number)), "perime", "un seul lien ouvert par signataire");

  administratif.writeQuoteLinkOpened(SCHOOL, token, NOW);
  assert.ok(doc(number).invitations![0].link!.openedAt);
  assert.deepEqual([doc(number).status, doc(number).signers!.filter((s) => s.signature).length], ["a_signer", 0]);
});

test("lien de signature : consentement et tracé exigés, un seul accord, « démo » et version figée", () => {
  const { number } = ok(save(reference())).data.document;
  const token = newToken();
  ok(invite(number, { token }));
  assert.equal(code(byLink(token, { acknowledged: false })), "acquittement");
  for (const signature of [null, { format: "strokes", strokes: [] }]) assert.equal(code(byLink(token, { signature })), "signature_invalide");
  assert.equal(code(byLink(token, { version: 2 })), "perime");
  ok(byLink(token));
  const signed = doc(number);
  assert.deepEqual([signed.status, signed.signature?.method, signed.seal?.verified, isDemoSigned(signed)], ["signe", "lien", true, true]);
  assert.equal(code(byLink(token)), "etat", "transmettre deux fois ne change rien");
  assert.deepEqual(doc(number), signed);
  assert.equal(closed(token), "ouvert", "le devis accepté reste lisible");
  assert.equal(isDemoSigned(doc(signedQuote("s-camille"))), false, "signé sur place : pas de mention démo");
  // The secrets never reach a screen that lists the document.
  assert.doesNotMatch(JSON.stringify(administratif.readStudentQuotes(SCHOOL, "s-camille", NOW)), new RegExp(token));
});

test("lien de signature : prolongé, révoqué, expiré, ancienne version, inconnu", () => {
  const draft = reference();
  const { number } = ok(save(draft)).data.document;
  const first = newToken();
  ok(invite(number, { token: first }));
  assert.equal(closed(first, later(8)), "expire");
  ok(op(number, { op: "envoyer" }, later(5)));
  assert.equal(closed(first, later(8)), "ouvert");
  ok(op(number, { op: "revoquer" }, later(5)));
  assert.equal(closed(first, later(5)), "revoque");
  assert.equal(code(byLink(first, {}, later(5))), "revoque");
  assert.equal(doc(number, later(5)).invitations![0].link, null);

  const second = newToken();
  ok(invite(number, { token: second }));
  ok(op(number, { op: "modifier" }));
  assert.equal(closed(second), "remplace");
  ok(save(draft, "creer", number));
  assert.equal(code(byLink(second, { version: 2 })), "remplace", "l'ancien lien ne signe pas la nouvelle version");
  assert.equal(closed(first), "revoque");
  const third = newToken();
  ok(invite(number, { token: third }));
  ok(byLink(third, { version: 2 }));
  assert.equal(closed("x".repeat(32)), "inconnu");
  assert.equal(administratif.readQuoteLink("lavoie", third, NOW).hasOwnProperty("closed"), true, "le lien n'ouvre rien dans une autre auto-école");
});

test("lien de signature : à deux signataires, chacun le sien ; un refus ferme le devis", () => {
  const number = minor();
  const [student, guardian] = [newToken(), newToken()];
  ok(invite(number, { token: student }));
  ok(invite(number, { token: guardian, role: "representant_legal" }));
  assert.equal(code(invite(number, { role: "accompagnateur" })), "introuvable");
  ok(byLink(student));
  assert.deepEqual([doc(number).status, doc(number).seal, doc(number).invitations!.map((i) => i.role)], ["a_signer", undefined, ["representant_legal"]]);
  assert.equal(code(byLink(student)), "deja_signe");
  assert.equal(code(administratif.writeRefuseQuoteByLink(SCHOOL, student, "", NOW)), "deja_signe");
  ok(byLink(guardian));
  assert.equal(doc(number).status, "signe");

  const refused = minor();
  const token = newToken();
  ok(invite(refused, { token }));
  ok(administratif.writeRefuseQuoteByLink(SCHOOL, token, " Trop cher ", NOW));
  assert.deepEqual([doc(refused).status, doc(refused).refusal?.reason, doc(refused).refusal?.by], ["refuse", "Trop cher", doc(refused).signers![0].name]);
  assert.equal(code(byLink(token)), "etat");
});

test("échéancier accepté : gardé tel quel quand le contrat est préparé, enregistré puis signé plus tard", () => {
  const number = signedQuote();
  const accepted = doc(number).quote!.payment.instalments.map(({ dueDate, amount }) => ({ dueDate, amount }));
  const { contract } = ok(contracts.writeCreateContract(SCHOOL, gerant, "s-camille", later(10), doc(number))).data;
  const kept = (id: string, now: Date) => detail(id, now).contract.payment.instalments.map(({ dueDate, amount }) => ({ dueDate, amount }));
  assert.deepEqual(kept(contract.id, later(10)), accepted);
  const pay = { split: 4, method: "cheque", followUp: "manuel" } as const;
  ok(contracts.writeSaveContractPayment(SCHOOL, gerant, contract.id, { ...pay, instalments: accepted }, NOW));
  assert.equal(detail(contract.id).contract.payment.customDates, true, "les dates du jour sont acceptées aussi");
  ok(contracts.writeSaveContractPayment(SCHOOL, gerant, contract.id, pay, later(10)));
  assert.notDeepEqual(kept(contract.id, later(10)), accepted, "« Recalculer » reste possible");
});

test("échéance datée d'avant la signature du contrat : due le jour de la signature, pas déjà en retard", () => {
  const id = preparedContract();
  ok(choose(id, "locaux", 1));
  ok(submit(id));
  const day = detail(id).contract.payment.instalments[0].dueDate;
  for (const role of ["etablissement", "eleve"] as const) ok(contracts.writeSignContractInPerson(SCHOOL, gerant, true, id, null, { role, signature: drawing, acknowledged: true }, later(3)));
  const first = (now: Date) => detail(id, now).contract.payment.instalments[0];
  assert.deepEqual([first(later(3)).status, first(later(3)).dueDate], ["programmee", day]);
  assert.equal(first(later(5)).status, "en_retard");
});

test("« Générer contrat » : après l'évaluation et le devis signé seulement, et le contrat reprend ce devis", () => {
  const button = (id: string) => readDossier(SCHOOL, id, NOW, gerant)!.money.find((x) => x.id === "contrat")!.actions[0];
  const blocked = (id: string) => (button(id) as { blocked?: string }).blocked ?? "";
  assert.match(blocked("s-dupont-1"), /évaluation de départ/, "sans évaluation");
  assert.match(blocked("s-camille"), /Créez d’abord le devis/, "évaluée, sans devis");
  const { number } = ok(save(reference())).data.document;
  assert.match(blocked("s-camille"), new RegExp(`${number} ne l’est pas`), "devis pas encore signé");
  ok(onSite(number, "eleve"));
  assert.deepEqual(button("s-camille"), { label: "Générer contrat", action: "contrat" });
  const source = contractSourceOf(SCHOOL, "s-camille", NOW);
  assert.ok("quote" in source);
  const { contract } = ok(contracts.writeCreateContract(SCHOOL, gerant, "s-camille", NOW, source.quote)).data;
  assert.equal(contract.formula!.totals.totalTtc, doc(number).totals.totalTtc);
});
