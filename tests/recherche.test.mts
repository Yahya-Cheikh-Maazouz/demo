// The search shared by the student fields and the drop-down lists, and who a new quote is proposed for.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readBillingClients, readAllBillingDocuments } from "@/lib/mock/administratif";
import { fillDemo } from "@/lib/mock/demo-fill";
import { evaluatedClients, studentsToEvaluate } from "@/lib/quote-rules";
import { matchesWords, searchIn } from "@/lib/search";

const NOW = new Date();

test("la recherche ignore accents, majuscules, tirets et ordre des mots", () => {
  assert.ok(matchesWords("Léa Fontaine", "fontaine lea"));
  assert.ok(matchesWords("Jean-Pierre D’Almeida", "jean pierre d'al"));
  assert.ok(matchesWords("06 12 34 56 78", "0612"));
  assert.ok(matchesWords("Formule B manuelle 35 h", "35h manu"));
  assert.ok(matchesWords("Tom Girard", "  "));
  assert.ok(!matchesWords("Tom Girard", "tom lea"));
  assert.ok(!matchesWords("Léa Fontaine", "af"));
});

test("les noms qui commencent par la saisie passent d'abord", () => {
  const names = ["Camille Roux", "Hugo Lefèvre", "Emma Dubois", "Sarah Mercier"];
  assert.deepEqual(searchIn(names, "me", (n) => n), ["Sarah Mercier"]);
  assert.deepEqual(searchIn(names, "m", (n) => n), ["Sarah Mercier", "Camille Roux", "Emma Dubois"]);
  assert.deepEqual(searchIn(names, "", (n) => n), names);
});

test("un nouveau devis ne propose que les élèves dont l'évaluation est enregistrée", () => {
  fillDemo(NOW);
  const all = readBillingClients("dupont", NOW);
  const proposed = evaluatedClients(all);
  const ids = new Set(proposed.map((c) => c.id));
  for (const id of ["u-jules", "s-hugo", "s-nina", "s-mehdi", "s-lea", "s-tom"]) assert.ok(ids.has(id), id);
  assert.ok(proposed.length < all.length);
  assert.ok(proposed.every((c) => c.kind === "eleve"));
  // The other students are listed after them, to do their evaluation; prospects are in neither list.
  const waiting = studentsToEvaluate(all);
  assert.ok(waiting.some((c) => c.name === "Adèle Renaud"));
  assert.equal(proposed.length + waiting.length, all.filter((c) => c.kind === "eleve").length);
  assert.ok(waiting.every((c) => c.kind === "eleve" && !ids.has(c.id)));
  // The demo's own quotes: an evaluation for each student, dated before the first of them.
  for (const slug of ["dupont", "conduite-plus"]) {
    const clients = readBillingClients(slug, NOW);
    const quotes = readAllBillingDocuments(slug, NOW).filter((d) => d.kind === "devis" && d.client.kind === "eleve");
    assert.ok(quotes.length > 0);
    for (const { number, issuedAt, client } of quotes) {
      const evaluation = clients.find((c) => c.id === client.refId)?.file?.evaluation;
      assert.ok(evaluation && evaluation.date < issuedAt.slice(0, 10), `${number}, ${client.name} : évaluation du ${evaluation?.date}, devis du ${issuedAt}`);
    }
  }
});
