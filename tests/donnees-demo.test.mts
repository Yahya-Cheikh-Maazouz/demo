import assert from "node:assert/strict";
import { test } from "node:test";
import { dayKey } from "@/lib/format";
import { addDays } from "@/lib/paris-time";
import { SCHEMA_TEMPLATES } from "@/lib/pedagogy";
import { readStudentBillingDocuments } from "@/lib/mock/administratif";
import { readContractDetail, readContractList, readStudentContractSummary } from "@/lib/mock/contracts";
import { pipelineStatusOf } from "@/lib/mock/dashboard";
import { fillDemo } from "@/lib/mock/demo-fill";
import { officeContext } from "@/lib/mock/instructor-office";
import { computeBalance, tenantState } from "@/lib/mock/store";

const NOW = new Date();
const SLUGS = ["dupont", "conduite-plus"];

/** What must survive as it was: every id, and the money and hours already recorded. */
function snapshot(slug: string) {
  const { t, state } = officeContext(slug, NOW);
  return {
    students: [...t.students.keys()],
    lessons: t.lessons.map((l) => `${l.id} ${l.studentId} ${l.start} ${l.status}`),
    payments: [...t.students.values()].flatMap((s) => s.payments.map((p) => `${p.id} ${p.amount}`)),
    invoices: t.invoices.map((i) => `${i.id} ${i.number}`),
    schemas: state.schemas.map((s) => `${s.id} ${s.title}`),
    mockExams: state.mockExams.map((e) => e.id),
    preparations: [...state.preparations.keys()],
    requests: state.requests.map((r) => `${r.id} ${r.status}`),
  };
}

/** Pairs of lessons that hold the same instructor or student at the same time (the seeds have some on purpose). */
function overlaps(slug: string): string[] {
  const lessons = tenantState(slug, NOW).lessons.filter((l) => l.status !== "annule");
  return lessons.flatMap((a, i) =>
    lessons
      .slice(i + 1)
      .filter((b) => a.start < b.end && b.start < a.end && ((a.instructor && a.instructor.id === b.instructor?.id) || a.studentId === b.studentId))
      .map((b) => `${a.id} / ${b.id}`),
  );
}

test("le remplissage de démonstration complète les données sans rien retirer, et une seule fois", (context) => {
  const errors = context.mock.method(console, "error", () => {});
  const before = SLUGS.map(snapshot);
  const doubled = SLUGS.map(overlaps);
  fillDemo(NOW);
  assert.deepEqual(errors.mock.calls.map((c) => c.arguments.join(" ")), []);
  const after = SLUGS.map(snapshot);
  for (const [i, state] of before.entries()) {
    for (const [key, ids] of Object.entries(state)) {
      const kept = new Set(after[i][key as keyof typeof state]);
      assert.deepEqual(ids.filter((id) => !kept.has(id)), [], `${SLUGS[i]} : ${key}`);
    }
  }
  assert.deepEqual(SLUGS.map(overlaps), doubled);

  fillDemo(NOW);
  assert.deepEqual(SLUGS.map(snapshot), after);
});

test("un état déjà rempli par la version 1 ne reçoit que les étapes ajoutées depuis", () => {
  const { __aeDemoFill: fill } = globalThis as unknown as { __aeDemoFill: { version: number } };
  const after = SLUGS.map(snapshot);
  fill.version = 1;
  fillDemo(NOW);
  // Everything added since is already there: nothing twice.
  assert.deepEqual(SLUGS.map(snapshot), after);
});

test("chaque espace a de quoi être montré", () => {
  const { t, state } = officeContext("dupont", NOW);
  assert.deepEqual(new Set(state.schemas.map((s) => s.templateId)), new Set(SCHEMA_TEMPLATES.map((s) => s.id)));
  const active = [...t.students.values()].filter((s) => !s.profile.archived);
  for (const { profile, internalNotes } of active) {
    assert.ok(internalNotes?.length, `note interne : ${profile.lastName}`);
    // Adèle only comes to the code lessons: nothing drawn for her yet.
    if (profile.email !== "adele.renaud@exemple.fr") assert.ok(state.schemas.some((x) => x.studentId === profile.id), `schéma : ${profile.lastName}`);
    // Hugo is the student who runs out of hours with lessons still booked.
    if (profile.id !== "s-hugo") assert.ok(computeBalance(t, profile.id, NOW).afterReservationsHours >= 0, `heures réservées : ${profile.lastName}`);
  }
  const adele = active.filter((s) => s.profile.email === "adele.renaud@exemple.fr");
  assert.equal(adele.length, 1);
  assert.equal(pipelineStatusOf(t, adele[0], t.lessons.filter((l) => l.studentId === adele[0].profile.id), NOW), "code");
  for (const id of ["u-jules", "s-lea", "s-nina"]) assert.ok(t.lessons.some((l) => l.studentId === id && state.lessonFiles?.get(l.id)?.requested), `bilan à signer : ${id}`);
  assert.ok(readStudentBillingDocuments("dupont", "s-nina", NOW).some((d) => d.kind === "devis"));
  const thea = readStudentContractSummary(t, "s-thea", NOW);
  assert.equal(thea.state, "signe_verrouille");
  assert.ok(thea.pendingAmendment);
  const { counts } = readContractList("dupont", {}, NOW);
  for (const status of ["brouillon", "a_signer", "signe_verrouille", "annule"] as const) assert.ok(counts[status] > 0, `contrat ${status}`);
  assert.ok(readContractList("conduite-plus", {}, NOW).counts.brouillon >= 3);
});

test("une démo laissée plusieurs jours : séances closes, dates du contrat et du dossier accordées", () => {
  const { __aeDemoFill: fill } = globalThis as unknown as { __aeDemoFill: { version: number } };
  const { t } = officeContext("dupont", NOW);
  const evaluationOf = (id: string) => readContractDetail("dupont", [], false, readStudentContractSummary(t, id, NOW).contractId!, NOW)!.contract;
  const lea = t.students.get("s-lea")!;
  // As in a state saved before: the file and the contract, already signed by two people, name two dates.
  const paper = lea.paperEvaluation!;
  lea.paperEvaluation = { ...paper, date: addDays(paper.date, -7) };
  const signed = evaluationOf("s-lea").signers.filter((x) => x.signature).map((x) => x.role);
  assert.deepEqual(signed, ["etablissement", "eleve"]);

  const later = new Date(NOW.getTime() + 6 * 86_400_000);
  const today = dayKey(later.toISOString());
  const past = () => t.lessons.filter((l) => dayKey(l.start) < today && ["confirme", "a_confirmer", "attente_paiement"].includes(l.status));
  assert.ok(past().length > 1);
  const upcoming = t.lessons.filter((l) => dayKey(l.start) >= today).map((l) => `${l.id} ${l.status}`);
  const hours = [...t.students.keys()].map((id) => computeBalance(t, id, later).availableHours);
  fill.version = 3;
  fillDemo(later);

  assert.deepEqual(past().map((l) => l.id).filter((id) => id !== "s-lea-j0"), []);
  assert.deepEqual(t.lessons.filter((l) => dayKey(l.start) >= today).map((l) => `${l.id} ${l.status}`), upcoming);
  assert.ok(hours.some((h, i) => computeBalance(t, [...t.students.keys()][i], later).availableHours < h));
  const contract = evaluationOf("s-lea");
  assert.equal(contract.evaluation!.date, lea.paperEvaluation.date);
  assert.equal(contract.status, "a_signer");
  assert.equal(contract.payment.instalments[0].dueDate, today);
  assert.deepEqual(contract.signers.filter((x) => x.signature).map((x) => x.role), signed);
});
