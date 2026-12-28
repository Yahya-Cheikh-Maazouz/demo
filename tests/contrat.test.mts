// Training contract: rereading, the version signed, the remote link and its 7 days.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { buildContractDocument, TO_COMPLETE } from "@/lib/contract-document";
import { cancellationText } from "@/lib/contract-rules";
import * as contracts from "@/lib/mock/contracts";
import { findUserById, tenantState } from "@/lib/mock/store";
import { writeUpdateStudent } from "@/lib/mock/students-admin";
import type { ContractEvaluationInput, ContractSignatureChannel, FieldSignature, Permission } from "@/lib/types";

const SCHOOL = "dupont";
const NOW = new Date("2026-12-23T10:00:00Z");
const DAY = 86_400_000;
const after = (ms: number) => new Date(NOW.getTime() + ms);
const gerant = findUserById("u-gerant-dupont")!;
const RIGHTS: Permission[] = ["contrats.gerer", "contrats.signer"];
const drawing: FieldSignature = { format: "strokes", strokes: [[[0.1, 0.1], [0.3, 0.5], [0.5, 0.2], [0.8, 0.6], [0.9, 0.3]]] };

function ok<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  assert.ok(result.ok, JSON.stringify(result));
  return result as Extract<T, { ok: true }>;
}
const code = (result: { ok: boolean; code?: string }) => (result.ok ? "ok" : result.code);
const detail = (id: string, now = NOW) => contracts.readContractDetail(SCHOOL, RIGHTS, false, id, now)!;

/** A complete draft, never submitted. */
function draftFor(studentId: string): string {
  const profile = tenantState(SCHOOL, NOW).students.get(studentId)!.profile;
  profile.birthPlace ||= "Montreuil (93)";
  if (profile.legalGuardian) profile.legalGuardian.quality ??= "mere";
  const { id } = ok(contracts.writeCreateContract(SCHOOL, gerant, studentId, NOW)).data.contract;
  const evaluation: ContractEvaluationInput["evaluation"] = detail(id).evaluationManualAllowed ? { mode: "bureau", date: "2026-12-20", hours: 20, practicalPoints: null } : { mode: "auto" };
  ok(contracts.writeSaveContractEvaluation(SCHOOL, gerant, id, { evaluation, startDate: "2026-12-28", durationMonths: 12 }, NOW));
  const formula = detail(id).formulaChoices.filter((f) => f.compatible).sort((a, b) => b.formula.drivingHours - a.formula.drivingHours)[0].formula;
  ok(contracts.writeChooseContractFormula(SCHOOL, gerant, id, formula.id, NOW));
  if (detail(id).contract.hoursGap) ok(contracts.writeResolveContractHoursGap(SCHOOL, gerant, id, "garder", NOW));
  ok(contracts.writeSaveContractPayment(SCHOOL, gerant, id, { split: 3, method: "virement", followUp: "lien_relances" }, NOW));
  ok(contracts.writeSaveContractControl(SCHOOL, gerant, id, { conclusionMode: "locaux", specialConditions: "" }, NOW));
  assert.deepEqual(detail(id).contract.completeness.rubrics.filter((r) => r.applicable && !r.complete), []);
  return id;
}
const submit = (id: string, channel: ContractSignatureChannel = "face_a_face", now = NOW) =>
  contracts.writeSubmitContract(SCHOOL, gerant, id, { reread: true, version: detail(id, now).version, channel }, now);
/** The student's own page, then their signature on what it shows. */
function signAsStudent(id: string, now: Date, version = contracts.readStudentContract("u-jules", id, now)?.submittedAt ?? undefined) {
  const asked = contracts.writeRequestStudentSignatureCode("u-jules", id, null, now);
  if (!asked.ok) return asked;
  return contracts.writeSignStudentContract("u-jules", id, null, { signature: drawing, acknowledged: true, code: "123456", version }, now);
}

let jules: string;
beforeEach(() => {
  const g = globalThis as unknown as { __aeTenantStates: Map<string, unknown>; __aeBilling: Map<string, unknown> };
  g.__aeTenantStates.clear();
  g.__aeBilling.clear();
  jules = draftFor("u-jules");
});

test("sans relecture, sur une version périmée ou sans canal : refusé, rien n'est figé", () => {
  const { version } = detail(jules);
  const send = (input: object) => code(contracts.writeSubmitContract(SCHOOL, gerant, jules, { reread: true, version, channel: "face_a_face", ...input } as never, NOW));
  assert.equal(send({ reread: false }), "relecture");
  assert.equal(send({ version: "" }), "version");
  assert.equal(send({ channel: "pigeon" }), "canal");
  // The student's live file is part of what was reread.
  ok(writeUpdateStudent(SCHOOL, gerant, "u-jules", { birthPlace: "Lyon (69)" }, NOW));
  assert.equal(send({}), "version");
  assert.equal(detail(jules).contract.status, "brouillon");
  ok(submit(jules));
  assert.equal(detail(jules).contract.status, "a_signer");
});

test("contrat incomplet : refusé même relu, l'étape 5 s'ouvre avant la 6", () => {
  const todo = () => detail(jules).contract.steps.filter((s) => !s.complete).map((s) => s.id);
  assert.deepEqual(todo(), ["validation", "signatures"]);
  ok(writeUpdateStudent(SCHOOL, gerant, "u-jules", { birthPlace: null }, NOW));
  assert.equal(code(submit(jules)), "incomplet");
  assert.deepEqual(todo(), ["eleve", "validation", "signatures"]);
});

test("lien à distance : créé avec la validation, valable 7 jours, renouvelé pour 7 jours", () => {
  ok(submit(jules, "distance"));
  const request = (now: Date) => detail(jules, now).contract.signers.find((s) => s.role === "eleve")!.remoteRequest!;
  assert.equal(request(NOW).expiresAt, after(7 * DAY).toISOString());
  assert.equal(detail(jules).contract.signers.find((s) => s.role === "etablissement")!.remoteRequest, null);
  assert.equal(contracts.readStudentContract("u-jules", jules, after(7 * DAY - 1000))!.mySignature!.canSign, true);

  const late = after(7 * DAY + 1000);
  assert.equal(request(late).expired, true);
  const mine = contracts.readStudentContract("u-jules", jules, late)!.mySignature!;
  assert.deepEqual([mine.canSign, mine.expired], [false, true]);
  assert.equal(code(signAsStudent(jules, late)), "expire");

  ok(contracts.writeSendContractForRemoteSignature(SCHOOL, gerant, jules, null, ["eleve"], late));
  assert.equal(request(late).expired, false);
  ok(signAsStudent(jules, late));
});

test("retour au brouillon : l'ancien lien et l'ancienne lecture ne signent plus", () => {
  ok(submit(jules, "distance"));
  const read = contracts.readStudentContract("u-jules", jules, NOW)!.submittedAt!;
  ok(contracts.writeRevertContract(SCHOOL, gerant, jules, after(1000)));
  assert.equal(contracts.readStudentContract("u-jules", jules, after(1000)), null);
  assert.notEqual(code(signAsStudent(jules, after(1000), read)), "ok");
  ok(submit(jules, "distance", after(60_000)));
  assert.equal(code(signAsStudent(jules, after(120_000), read)), "version");
  ok(signAsStudent(jules, after(120_000)));
});

test("dernière signature : scellé une seule fois, une seconde validation est refusée", () => {
  ok(submit(jules));
  const sign = (role: "etablissement" | "eleve") => contracts.writeSignContractInPerson(SCHOOL, gerant, true, jules, null, { role, signature: drawing, acknowledged: true }, NOW);
  assert.equal(ok(sign("etablissement")).data.sealed, false);
  assert.equal(code(sign("etablissement")), "deja_signe");
  assert.equal(ok(sign("eleve")).data.sealed, true);
  const { sha256 } = detail(jules).contract.seal!;
  assert.notEqual(code(sign("eleve")), "ok");
  assert.equal(detail(jules).contract.seal!.sha256, sha256);
  // Paris time and server time are both printed.
  assert.match(JSON.stringify(buildContractDocument(detail(jules).contract, NOW.toISOString())), new RegExp(`heure de Paris\\), ${NOW.toISOString().slice(0, 19).replace("T", " ")} UTC`));
});

test("contrat scellé : la moindre valeur modifiée après coup casse le scellé", () => {
  ok(submit(jules));
  for (const role of ["etablissement", "eleve"] as const) ok(contracts.writeSignContractInPerson(SCHOOL, gerant, true, jules, null, { role, signature: drawing, acknowledged: true }, NOW));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the stored record is private to the module
  const c = (globalThis as any).__aeContractsV1.get(tenantState(SCHOOL, NOW)).contracts.find((x: { id: string }) => x.id === jules);
  const verified = () => detail(jules).contract.seal!.verified;
  const { signature } = c.signers.find((x: { role: string }) => x.role === "eleve");
  for (const [record, key, value] of [
    [c, "durationMonths", 24],
    [c, "specialConditions", "Autre condition"],
    [c.unitPrices[0], "priceTtc", 1],
    [c.payment.instalments[0], "amount", 1],
    [c.frozen.signerNames.eleve, "name", "Autre Personne"],
    [signature, "signedAt", "2026-01-01T00:00:00.000Z"],
    [signature, "drawing", { format: "strokes", strokes: [[[0, 0], [1, 1]]] }],
  ]) {
    const kept = record[key];
    record[key] = value;
    assert.equal(verified(), false, key);
    record[key] = kept;
    assert.equal(verified(), true, key);
  }
});

test("remise du gérant : une ligne datée de l'article 3, que suivent le total, l'échéancier et la formule", () => {
  const contract = () => detail(jules).contract;
  const set = (kind: "dossier" | "parrainage" | null, actor = gerant) => contracts.writeSetContractDiscount(SCHOOL, actor, jules, kind, NOW);
  const full = contract().formula!.totals.totalTtc;
  assert.equal(code(set("parrainage", findUserById("u-assistante-dupont")!)), "interdit");
  assert.equal(contract().discount, null);

  for (const [kind, amount] of [["parrainage", 8000], ["dossier", 5000]] as const) {
    ok(set(kind));
    const { formula, payment, discount } = contract();
    assert.equal(formula!.totals.totalTtc, full - amount);
    assert.equal(formula!.lines.at(-1)!.totalTtc, -amount);
    assert.equal(formula!.lines.filter((l) => l.unit === "remise").length, 1);
    assert.equal(payment.instalments.reduce((sum, i) => sum + i.amount, 0), full - amount);
    assert.deepEqual(discount, { kind, by: "Claire Dupont", at: NOW.toISOString() });
  }
  // Saving the office's lines keeps it; without a file fee there is nothing left to give back.
  const { formula, unitPrices } = contract();
  const lines = formula!.lines.filter((l) => l.unit !== "remise").map(({ label, quantity, unit, unitPriceHt, vatRate, driving }) => ({ label, quantity, unit, unitPriceHt, vatRate, driving }));
  const save = (kept: typeof lines, prices = unitPrices) => contracts.writeSaveContractFormula(SCHOOL, gerant, jules, { lines: kept, unitPrices: prices }, NOW);
  ok(save(lines));
  assert.equal(contract().formula!.totals.totalTtc, full - 5000);
  assert.equal(code(save([...lines, { ...lines[0], unit: "remise", unitPriceHt: -100 }])), "invalide");
  ok(save(lines.filter((l) => !/dossier/i.test(l.label))));
  assert.equal(contract().discount, null);
  assert.equal(code(set("dossier")), "invalide");
  ok(save(lines));
  assert.equal(contract().formula!.totals.totalTtc, full);

  // Accompanying to the exam: one driving hour at most, from the start and when typed.
  const price = (kind: string) => unitPrices.find((u) => u.kind === kind)!.priceTtc;
  assert.equal(price("accompagnement_examen"), price("heure_conduite"));
  assert.equal(code(save(lines, unitPrices.map((u) => (u.kind === "accompagnement_examen" ? { ...u, priceTtc: u.priceTtc + 1 } : u)))), "invalide");

  ok(set("parrainage"));
  ok(submit(jules));
  assert.equal(code(set(null)), "fige");
});

test("mineur : trois signataires ; sans espace parent, le lien est refusé sans rien figer", () => {
  const id = draftFor("s-lea");
  assert.equal(detail(id).remoteRefusal, null);
  tenantState(SCHOOL, NOW).students.get("s-lea")!.profile.legalGuardian!.email = "sans-compte@exemple.fr";
  assert.match(detail(id).remoteRefusal!, /espace parent/);
  assert.equal(code(submit(id, "distance")), "sans_compte");
  assert.equal(detail(id).contract.status, "brouillon");
  assert.equal(ok(submit(id)).data.contract.signers.length, 3);
});

test("aperçu : un brouillon montre ce qui manque, un contrat figé n'en parle jamais", () => {
  const text = (id: string) => JSON.stringify(buildContractDocument(detail(id).contract, NOW.toISOString()));
  const contractOf = (studentId: string) => contracts.readStudentContractSummary(tenantState(SCHOOL, NOW), studentId, NOW).contractId!;
  assert.ok(!text(jules).includes(TO_COMPLETE));
  tenantState(SCHOOL, NOW).students.get("u-jules")!.profile.birthPlace = null;
  assert.ok(text(jules).includes(`à ${TO_COMPLETE}`));
  const camille = buildContractDocument(detail(contractOf("s-camille")).contract, NOW.toISOString());
  assert.deepEqual(camille.article2.boxes[0].lines, [TO_COMPLETE]);
  assert.match(camille.article5.validity.text, /Mode de conclusion : À compléter/);
  assert.ok(!text(contractOf("s-mehdi")).includes(TO_COMPLETE));
});

test("délai d'annulation : choisi à l'étape 4, imprimé à l'article 5.1 ; un délai ou un texte vide est refusé", () => {
  const contract = () => detail(jules).contract;
  const save = (cancellationRule: { noticeHours: number; text: string }) => contracts.writeSaveContractControl(SCHOOL, gerant, jules, { specialConditions: "", cancellationRule }, NOW);
  ok(save({ noticeHours: 72, text: cancellationText(72) }));
  assert.deepEqual(contract().cancellationRule, { noticeHours: 72, text: cancellationText(72) });
  assert.match(JSON.stringify(buildContractDocument(contract(), NOW.toISOString())), /moins de 72 heures/);
  for (const rule of [{ noticeHours: NaN, text: "x" }, { noticeHours: 169, text: "x" }, { noticeHours: 48, text: "  " }]) assert.equal(code(save(rule)), "invalide");
  assert.equal(contract().cancellationRule.noticeHours, 72);
  // Saving the step without it (the mode of conclusion alone) keeps it.
  ok(contracts.writeSaveContractControl(SCHOOL, gerant, jules, { specialConditions: "" }, NOW));
  assert.equal(contract().cancellationRule.noticeHours, 72);
});
