// Demo data kept in memory or restored from the file may be older than the code that reads it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readStudentDirectory } from "@/lib/mock/student-directory";
import { readProspects } from "@/lib/mock/administratif";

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
