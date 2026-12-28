// Demo data kept in memory or restored from the file may be older than the code that reads it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readStudentDirectory } from "@/lib/mock/student-directory";
import { readBillingFormOptions, readProspects } from "@/lib/mock/administratif";
import { tenantState } from "@/lib/mock/store";

const NOW = new Date("2026-12-23T10:00:00Z");

test("a billing state older than the prospects is completed, its documents kept", () => {
  assert.equal(readProspects("dupont", NOW).length, 3);
  const billing = (globalThis as unknown as { __aeBilling: Map<string, { docs: unknown[]; prospects?: unknown[] }> }).__aeBilling.get("dupont")!;
  const documents = billing.docs.length;
  delete billing.prospects;
  assert.equal(readStudentDirectory("dupont", NOW, true).rows.filter((row) => row.id.startsWith("p-")).length, 3);
  assert.equal(billing.docs.length, documents);
  // Everyone enrolled: an empty list is a real answer, not a missing one.
  billing.prospects = [];
  assert.equal(readProspects("dupont", NOW).length, 0);
});

test("an evaluation validated before its « support » field still opens the editor of a quote", () => {
  const states = (globalThis as unknown as { __aeEvaluationsV5: WeakMap<object, Map<string, { current: { validation?: { grid: { general: { support?: string } } } } | null }>> }).__aeEvaluationsV5;
  readBillingFormOptions("dupont", NOW);
  const { general } = states.get(tenantState("dupont", NOW))!.get("u-jules")!.current!.validation!.grid;
  const read = () => readBillingFormOptions("dupont", NOW).clients.find((c) => c.id === "u-jules")!.file!.evaluation;
  general.support = "tablette";
  assert.equal(read()?.support, "tablette");
  delete general.support;
  assert.deepEqual([read()?.source, read()?.support], ["fiche", null]);
});

test("a team saved before the demo accountant gets this account, and keeps what the gérant changed", () => {
  const { team } = tenantState("dupont", NOW);
  team.delete("u-comptable-dupont");
  team.get("i-karim")!.status = "desactive";
  // Read back from the file: another object, seen for the first time.
  const states = (globalThis as unknown as { __aeTenantStates: Map<string, object> }).__aeTenantStates;
  states.set("dupont", { ...states.get("dupont")! });
  const restored = tenantState("dupont", NOW).team;
  assert.deepEqual([restored.get("u-comptable-dupont")?.status, restored.get("u-comptable-dupont")?.offices, restored.get("i-karim")?.status], ["actif", ["Paris République"], "desactive"]);
  restored.get("i-karim")!.status = "actif";
});
