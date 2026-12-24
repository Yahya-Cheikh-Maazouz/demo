// Group actions of the « Élèves » list, and the files of the administrative file.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { beforeEach, test } from "node:test";
import { officeContext } from "@/lib/mock/instructor-office";
import type { TenantState } from "@/lib/mock/store";
import { readFile, writeFile } from "@/lib/mock/student-files";
import { readGroupPlan, writeGroupAction } from "@/lib/mock/student-group";
import type { GroupAction } from "@/lib/student-group";

const SCHOOL = "dupont";
const NOW = new Date("2026-12-23T10:00:00Z");
/** Emma Rousseau: a late payment. Léa Fontaine: a minor. */
const EMMA = "s-dupont-4";

let t: TenantState;
const journal = (id: string) => t.students.get(id)!.journal ?? [];
const text = { subject: "Fermeture", body: "L'agence rouvre le 4 janvier." };
function run(action: GroupAction, ids: string[], requestId = "requete-0001") {
  const result = writeGroupAction(SCHOOL, "Claire Dupont", action, ids, { requestId, ...text }, NOW);
  assert.ok(result.ok, JSON.stringify(result));
  return result.data.outcomes;
}

beforeEach(() => {
  (globalThis as unknown as { __aeTenantStates: Map<string, unknown> }).__aeTenantStates.clear();
  ({ t } = officeContext(SCHOOL, NOW));
});

test("message groupé : un message par élève choisi, représentant du mineur compris, jamais deux fois", () => {
  const nina = journal("s-nina").length;
  assert.deepEqual(run("message", ["u-jules", "s-lea", "s-lea"]).map((o) => [o.studentId, o.ok]), [["u-jules", true], ["s-lea", true]]);
  assert.deepEqual(journal("u-jules")[0].recipients!.map((r) => r.name), ["Jules Durand"], "aucune coordonnée d'un autre élève");
  assert.deepEqual(journal("s-lea")[0].recipients!.map((r) => r.role), ["eleve", "representant_legal"]);
  const sent = journal("u-jules").length;
  assert.equal(run("message", ["u-jules"])[0].detail, "Déjà transmis");
  assert.equal(journal("u-jules").length, sent);
  assert.equal(journal("s-nina").length, nina, "élève non choisi");
});

test("relance du solde : seuls les impayés, avec les motifs d'exclusion, une fois par jour", () => {
  t.students.get("s-romain")!.remindersPaused = { by: "Claire Dupont", at: NOW.toISOString() };
  const plan = readGroupPlan(SCHOOL, "solde", [EMMA, "s-romain", "u-jules", "inconnu"], NOW);
  assert.deepEqual(plan.targets.map((x) => x.studentId), [EMMA]);
  assert.deepEqual(plan.excluded.map((x) => x.reason), ["Relances suspendues pour cet élève", plan.excluded[1].reason, "Prospect : pas encore de dossier élève"]);
  assert.match(plan.excluded[1].reason, /solde|retard/i);
  const outcomes = run("solde", [EMMA, "u-jules"]);
  assert.deepEqual(outcomes.map((o) => o.ok), [true, false], "un refus n'arrête pas les autres");
  assert.equal(journal(EMMA)[0].reason, "impaye", "le motif choisi, rien d'autre");
  assert.match(readGroupPlan(SCHOOL, "solde", [EMMA], NOW).excluded[0].reason, /Déjà relancé/);
});

test("relance du contrat : seulement un contrat à signer, sans toucher au solde", () => {
  assert.deepEqual(readGroupPlan(SCHOOL, "contrat", [...t.students.keys()], NOW).targets, [], "aucun contrat à signer dans la démo");
  const store = globalThis as unknown as { __aeContractsV1: WeakMap<TenantState, { contracts: Array<{ studentId: string; status: string; submittedAt: string | null }> }> };
  const contract = store.__aeContractsV1.get(t)!.contracts.find((c) => c.status === "brouillon" && !t.students.get(c.studentId)!.profile.archived)!;
  Object.assign(contract, { status: "a_signer", submittedAt: "2026-12-10T09:00:00.000Z" });
  const plan = readGroupPlan(SCHOOL, "contrat", [contract.studentId, EMMA], NOW);
  assert.deepEqual([plan.targets.map((x) => x.studentId), plan.excluded.map((x) => x.studentId)], [[contract.studentId], [EMMA]]);
  assert.equal(run("contrat", [contract.studentId])[0].ok, true);
  assert.equal(journal(contract.studentId)[0].reason, "contrat");
  assert.match(readGroupPlan(SCHOOL, "contrat", [contract.studentId], NOW).excluded[0].reason, /Déjà relancé/);
});

test("archiver : l'élève choisi seulement, dossier et historique conservés", () => {
  const before = journal(EMMA).length;
  assert.equal(run("archiver", [EMMA])[0].ok, true);
  assert.equal(t.students.get(EMMA)!.profile.archived, true);
  assert.ok(journal(EMMA).length >= before);
  assert.ok(!t.students.get("u-jules")!.profile.archived);
  assert.equal(readGroupPlan(SCHOOL, "message", [EMMA], NOW).excluded[0].reason, "Dossier archivé");
});

test("fichiers : relus à l'identique, chaque version gardée, jamais lus depuis un autre dossier", () => {
  const s = t.students.get("u-jules")!;
  const doc = s.requiredDocuments.find((d) => d.status !== "valide") ?? s.requiredDocuments[0];
  doc.status = "manquant";
  const by = { by: "Claire Dupont", origin: "bureau" as const };
  const first = { version: randomUUID(), fileName: "justificatif.pdf", kind: "pdf" as const, bytes: new TextEncoder().encode("%PDF-1.4 un") };
  assert.ok(writeFile(SCHOOL, by, "u-jules", doc.id, first, NOW).ok);
  assert.equal(doc.status, "en_verification");
  assert.deepEqual(readFile(SCHOOL, "u-jules", doc.id, null, NOW)!.bytes, first.bytes);
  const count = s.files![doc.id].length;
  assert.ok(writeFile(SCHOOL, by, "u-jules", doc.id, first, NOW).ok, "même envoi répété");
  assert.equal(s.files![doc.id].length, count);
  const second = { ...first, version: randomUUID(), bytes: new TextEncoder().encode("%PDF-1.4 deux") };
  assert.equal(writeFile(SCHOOL, by, "u-jules", doc.id, { ...second, replaces: null }, NOW).ok, false, "un autre fichier est arrivé entre-temps");
  assert.ok(writeFile(SCHOOL, by, "u-jules", doc.id, { ...second, replaces: first.version }, NOW).ok);
  assert.deepEqual(readFile(SCHOOL, "u-jules", doc.id, first.version, NOW)!.bytes, first.bytes, "l'ancienne version reste lisible");
  assert.equal(readFile(SCHOOL, "s-lea", doc.id, second.version, NOW), null, "un autre dossier");
  doc.status = "valide";
  assert.equal(writeFile(SCHOOL, by, "u-jules", doc.id, { ...second, version: randomUUID() }, NOW).ok, false, "pièce contrôlée");
});
