// School's grid: values shown on arrival, volume proposed, locked grid in the student's file.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { readBillingFormOptions } from "@/lib/mock/administratif";
import { writeValidateEvaluation } from "@/lib/mock/evaluation";
import { findUserById, tenantState } from "@/lib/mock/store";
import { readDossier } from "@/lib/mock/student-dossier";
import { GRID_DOMAINS, METHOD_OPTIONS, QCM, SUPPORT_OPTIONS, emptyGrid, optionLabel, parseGrid, suggestedHours, LICENCE_OPTIONS, PRACTICE_OPTIONS, ZONE_OPTIONS } from "@/lib/school-grid";

const SCHOOL = "dupont";
const NOW = new Date("2026-12-23T10:00:00Z");

/** Every item at `score`, the QCM right. */
function filled(score: number, gearbox: string) {
  const grid = emptyGrid();
  for (const item of GRID_DOMAINS.flatMap((d) => d.items)) grid.scores[item.id] = score;
  for (const q of QCM) grid.qcm[q.id] = q.answer;
  grid.decision.gearbox = gearbox;
  return grid;
}

beforeEach(() => {
  (globalThis as unknown as { __aeTenantStates: Map<string, unknown> }).__aeTenantStates.clear();
});

test("domaine 2 : sans expérience par défaut, avec des valeurs de la liste", () => {
  const { licence, practice, zone } = emptyGrid().experience;
  assert.deepEqual([optionLabel(LICENCE_OPTIONS, licence), optionLabel(PRACTICE_OPTIONS, practice), optionLabel(ZONE_OPTIONS, zone)], ["Aucun", "Aucune pratique", "Non concerné"]);
});

test("méthode et support : distincts, avec reprise de l'ancien mode ordinateur sans deviner la méthode", () => {
  assert.deepEqual(METHOD_OPTIONS.map((item) => item.value), ["voiture", "simulateur"]);
  assert.deepEqual(SUPPORT_OPTIONS.map((item) => item.value), ["tablette", "ordinateur"]);
  const legacy = parseGrid({ general: { mode: "ordinateur" } });
  assert.deepEqual([legacy.general.mode, legacy.general.support], ["", "ordinateur"]);
});

test("volume proposé : milieu de la fourchette, minimum sans maximum, rien sans boîte", () => {
  assert.equal(suggestedHours(filled(2, "manuelle"), false), "27");
  assert.equal(suggestedHours(filled(2, "automatique"), false), "17");
  assert.equal(suggestedHours(filled(1, "manuelle"), false), "30");
  assert.equal(suggestedHours(filled(2, ""), false), "");
});

test("dossier : une grille verrouillée avant l'élève n'est plus « À planifier »", () => {
  const viewer = findUserById("u-gerant-dupont")!;
  const step = () => readDossier(SCHOOL, "s-mehdi", NOW, viewer)!.training.find((x) => x.id === "evaluation")!;
  assert.equal(step().done, false);
  const { profile } = tenantState(SCHOOL, NOW).students.get("s-mehdi")!;
  const grid = filled(2, "manuelle");
  Object.assign(grid.general, { fullName: "Mehdi Ait Ouali", birthDate: profile.birthDate.slice(0, 10), phone: profile.phone, email: profile.email, date: "2026-12-23", instructor: "Karim Benali", mode: "voiture", support: "tablette", plannedGearbox: "manuelle" });
  Object.assign(grid.decision, { validator: "Sophie Laurent", hours: suggestedHours(grid, false), candidate: "accepte", date: "2026-12-23", analysed: true });
  const result = writeValidateEvaluation(SCHOOL, "s-mehdi", grid, "Claire Dupont", NOW);
  assert.ok(result.ok, JSON.stringify(result));
  assert.equal(step().status, "Grille validée");
  assert.deepEqual(step().actions.map((a) => a.label), ["Voir la fiche"]);
  // Validated by the school: the quote relies on it, before the student signs.
  const { evaluation, sheet } = readBillingFormOptions(SCHOOL, NOW).clients.find((c) => c.id === "s-mehdi")!.file!;
  assert.deepEqual([evaluation?.source, evaluation?.hours, evaluation?.estimated, evaluation?.gearbox, sheet?.href], ["fiche", 27, false, "manuelle", "/gestion/evaluations/s-mehdi/grille"]);
});
