// Enrolment in seven steps and without a formula, then the starting evaluation (client's return of 29 December 2026).
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import * as form from "@/features/eleves/student-form-data";
import { readEvaluatedHours, readEvaluationsOverview, writeValidateEvaluation } from "@/lib/mock/evaluation";
import { writeCreateLessons } from "@/lib/mock/planning-staff";
import { computeBalance, findUserById, tenantState, type TenantState } from "@/lib/mock/store";
import * as dossiers from "@/lib/mock/student-dossier";
import { readStudentFormOptions, writeCreateStudent } from "@/lib/mock/students-admin";
import { GRID_DOMAINS, QCM, emptyGrid } from "@/lib/school-grid";
import type { NewStudentInput } from "@/lib/types";

const SCHOOL = "dupont";
/** Tuesday 29 December 2026, 11:00 in Paris. */
const NOW = new Date("2026-12-29T10:00:00Z");
const TODAY = "2026-12-29";
const gerant = findUserById("u-gerant-dupont")!;
let t: TenantState;

type Result = { ok: boolean; code?: string; fieldErrors?: Partial<Record<string, string>> };
const ok = (result: Result) => assert.ok(result.ok, JSON.stringify(result));
const refusedKeys = (result: Result) => Object.keys(result.fieldErrors ?? {}).sort();

/** Student A of the test sheet: 20 years old, licence B, manual, no NEPH yet. */
const studentA = (): NewStudentInput => ({
  firstName: "Alix", lastName: "Aubin", birthDate: "2006-05-03", birthPlace: "Lyon, France", gender: "Homme", neph: null,
  email: "alix.aubin@example.invalid", phone: "0612345678", phoneSecondary: null, address: { line1: "1 rue des Lilas", postalCode: "75011", city: "Paris" },
  office: readStudentFormOptions(SCHOOL, NOW).offices[0], training: "B", gearbox: "manuelle", studentType: "Particulier", financer: "Personnel", accelerated: false,
  legalGuardian: null, referentInstructorId: readStudentFormOptions(SCHOOL, NOW).instructors[1].id, restrictedToReferent: true, availabilities: [],
  contactConsent: true, contactChannels: ["telephone", "email"], enrolledOn: TODAY,
});
const create = (over: Partial<NewStudentInput> = {}) => writeCreateStudent(SCHOOL, gerant, { ...studentA(), ...over }, NOW);
function enrol(over: Partial<NewStudentInput> = {}): string {
  const result = create(over);
  assert.ok(result.ok, JSON.stringify(result));
  return result.data.studentId;
}
const dossierOf = (id: string) => dossiers.readDossier(SCHOOL, id, NOW, gerant)!;
const evaluationOf = (id: string) => dossierOf(id).training.find((x) => x.id === "evaluation")!;

beforeEach(() => {
  (globalThis as unknown as { __aeTenantStates: Map<string, unknown> }).__aeTenantStates.clear();
  t = tenantState(SCHOOL, NOW);
});

test("sept étapes, dans l'ordre, sans choix de formule", () => {
  assert.deepEqual(form.FORM_SECTIONS.map((s) => s.label), ["Identité", "Formation suivie", "Suivi administratif", "Entourage", "Adresse", "Contact", "Moniteur référent"]);
  assert.ok(!form.FORM_SECTIONS.flatMap((s) => s.fields as readonly string[]).includes("packageId"));
  assert.deepEqual(form.sectionsInError({ gearbox: "x", financer: "x", "parents.0.name": "x" }).map((s) => s.id), ["formation", "suivi", "entourage"]);
});

test("« Suivant » dit la même chose que le serveur, champ par champ", () => {
  const minor = { birthDate: "2009-10-01" };
  const person = (name: string, phone: string, email: string) => ({ name, phone, email });
  /** Field, what is typed (null: half a date), what the server receives. */
  const cases: Array<[key: string, typed: string | null, over: Partial<NewStudentInput>]> = [
    ["firstName", "", { firstName: "" }], ["firstName", "  ", { firstName: "  " }], ["lastName", "", { lastName: "" }],
    ["gender", "", { gender: "" as never }], ["birthPlace", "", { birthPlace: null }],
    ["birthDate", "", { birthDate: "" }], ["birthDate", null, { birthDate: "2006-02-31" }], ["birthDate", "2027-01-05", { birthDate: "2027-01-05" }],
    ["birthDate", "2016-05-03", { birthDate: "2016-05-03" }], ["birthDate", "1906-05-03", { birthDate: "1906-05-03" }],
    ["neph", "123", { neph: "123" }],
    ["enrolledOn", null, { enrolledOn: "2026-02-31" }], ["enrolledOn", "2026-12-30", { enrolledOn: "2026-12-30" }], ["enrolledOn", "2006-01-10", { enrolledOn: "2006-01-10" }],
    ["address.line1", "", { address: { line1: "", postalCode: "75011", city: "Paris" } }], ["address.city", "", { address: { line1: "1 rue", postalCode: "75011", city: "" } }],
    ["address.postalCode", "", { address: { line1: "1 rue", postalCode: "", city: "Paris" } }], ["address.postalCode", "75", { address: { line1: "1 rue", postalCode: "75", city: "Paris" } }],
    ["phone", "", { phone: "" }], ["phone", "06", { phone: "06" }], ["email", "", { email: "" }], ["email", "a@b", { email: "a@b" }],
    ["phoneSecondary", "06", { phoneSecondary: "06" }], ["emailSecondary", "a@b", { emailSecondary: "a@b" }],
    ["contactChannels", "telephone", { contactChannels: [] }], ["contactConsent", "1", { contactConsent: false }],
    ["office", "", { office: "" }], ["financer", "", { financer: "" }], ["referentInstructorId", "", { referentInstructorId: "" }],
    ["parents.0.name", "", { parents: [person("", "0612345678", ""), null] }], ["parents.0.phone", "06", { parents: [person("Jo", "06", ""), null] }], ["parents.1.email", "a@b", { parents: [null, person("Jo", "", "a@b")] }],
    ["companion.name", "", { companion: person("", "0612345678", "") }], ["companion.phone", "", { companion: person("Jo", "", "") }],
    ["legalGuardian.name", "", { legalGuardian: person("", "0612345678", "") }], ["legalGuardian.email", "", { legalGuardian: person("Jo", "", "") }], ["legalGuardian.phone", "06", { legalGuardian: person("Jo", "06", "") }],
    ...(["name", "phone", "email"] as const).map((x): [string, string, Partial<NewStudentInput>] => [`legalGuardian.${x}`, "", { ...minor, legalGuardian: person("", "", "") }]),
  ];
  for (const [key, typed, over] of cases) {
    const result: Result = create(over);
    assert.equal(form.fieldMessage(key, typed, TODAY, over.birthDate === minor.birthDate), result.fieldErrors?.[key], `${key} « ${typed} »`);
  }
});

test("inscription : ni formule, ni prix, ni volume, ni dette ; le suivi administratif et les anciens forfaits restent", () => {
  const before = [...t.students].map(([id, s]) => [id, structuredClone(s.package)] as const);
  const id = enrol();
  const s = t.students.get(id)!;
  assert.deepEqual([s.package, s.installments, s.payments], [null, [], []]);
  const { state, packageName, packageHours, packagePrice, toCoverHours } = computeBalance(t, id, NOW);
  assert.deepEqual([state, packageName, packageHours, packagePrice, toCoverHours], ["undetermined", "", 0, 0, 0]);
  const { financer, studentType, training, gearbox, neph, restrictedToReferent } = s.profile;
  assert.deepEqual([financer, studentType, training, gearbox, neph, restrictedToReferent], ["Personnel", "Particulier", "B", "manuelle", null, true]);
  assert.equal(s.profile.referentInstructor.id, studentA().referentInstructorId);
  assert.ok(before.length > 10 && before.every(([, pkg]) => pkg));
  for (const [other, pkg] of before) assert.deepEqual(t.students.get(other)!.package, pkg);
  assert.equal((create() as Result).code, "doublon");
});

test("formation accélérée : une indication de suivi, sans formule ni prix", () => {
  const id = enrol({ accelerated: true });
  assert.deepEqual([t.students.get(id)!.profile.accelerated, t.students.get(id)!.package], [true, null]);
});

test("hébergement : la réponse de l'étape Adresse décide de l'attestation à fournir", () => {
  const need = (id: string) => dossierOf(id).pieces.find((p) => p.id === "doc-hebergement")!.need;
  assert.equal(need(enrol()), "non_requis");
  assert.equal(need(enrol({ email: "heberge@example.invalid", lodged: true })), "requis");
});

test("évaluation : trois accès sans forfait, un rendez-vous d'évaluation ne crée ni solde ni dette", () => {
  const id = enrol();
  assert.deepEqual(evaluationOf(id).actions.map((a) => a.label), ["Planifier l’évaluation", "Réaliser l’évaluation", "Reporter un compte rendu papier"]);
  ok(writeCreateLessons(SCHOOL, gerant, {
    studentId: id, motifs: ["evaluation"], adminTopic: null, date: "2027-01-07", startTime: "12:00", durationMinutes: 60, status: "confirme",
    instructorId: null, vehicle: "auto", meetingPoint: "", office: "", licence: "", gearbox: null, series: null, financialException: false,
  }, { allowException: false }, NOW));
  assert.deepEqual([evaluationOf(id).status, evaluationOf(id).done], ["Planifiée", false]);
  assert.equal(computeBalance(t, id, NOW).state, "undetermined");
});

test("compte rendu papier : contrôlé, reporté une seule fois, corrigeable, puis la grille de l'application compte", () => {
  const id = enrol();
  const report = { date: "2026-12-26", hours: "20", evaluator: "Claire Dupont", role: "gerant", support: "tablette", confirmed: true };
  const copy = (over: Partial<typeof report> = {}) => dossiers.writePaperEvaluation(SCHOOL, "Claire Dupont", id, { ...report, ...over }, NOW);
  const traces = () => t.students.get(id)!.journal!.filter((x) => x.label.includes("compte rendu papier")).map((x) => x.label.split(" ").at(-1));

  assert.deepEqual(refusedKeys(copy({ date: "2026-12-30", hours: "0", evaluator: " ", role: "", support: "", confirmed: false })), ["confirmed", "date", "evaluator", "hours", "role", "support"]);
  assert.equal(readEvaluatedHours(SCHOOL, id, NOW), null);

  ok(copy());
  ok(copy());
  assert.deepEqual(traces(), ["reporté"]);
  assert.equal(readEvaluatedHours(SCHOOL, id, NOW)?.hours, 20);
  assert.deepEqual([evaluationOf(id).status, evaluationOf(id).done], ["Reportée", true]);
  assert.match(evaluationOf(id).detail, /^20\sh · compte rendu papier du 26\/12\/2026 · Claire Dupont \(Gérant\) · Tablette$/);
  const row = readEvaluationsOverview(SCHOOL, NOW).rows.find((x) => x.studentId === id)!;
  assert.deepEqual([row.paper, row.saved?.date, row.saved?.instructor, row.saved?.hours], [true, "2026-12-26", "Claire Dupont", 20]);
  // The volume of the report is a proposal for the quote: it is not a package.
  assert.equal(computeBalance(t, id, NOW).state, "undetermined");
  ok(copy({ hours: "22,5" }));
  assert.equal(readEvaluatedHours(SCHOOL, id, NOW)?.hours, 22.5);
  assert.deepEqual(traces().sort(), ["corrigé", "reporté"]);

  const { profile } = t.students.get(id)!;
  const grid = emptyGrid();
  for (const item of GRID_DOMAINS.flatMap((d) => d.items)) grid.scores[item.id] = 2;
  for (const q of QCM) grid.qcm[q.id] = q.answer;
  Object.assign(grid.general, { fullName: "Alix Aubin", birthDate: profile.birthDate.slice(0, 10), phone: profile.phone, email: profile.email, date: TODAY, instructor: "Karim Benali", mode: "voiture", support: "tablette", plannedGearbox: "manuelle" });
  Object.assign(grid.decision, { gearbox: "manuelle", validator: "Sophie Laurent", hours: "27", candidate: "accepte", date: TODAY, analysed: true });
  ok(writeValidateEvaluation(SCHOOL, id, grid, "Claire Dupont", NOW));
  assert.equal((copy({ hours: "30" }) as Result).code, "etat");
  assert.equal(readEvaluatedHours(SCHOOL, id, NOW)?.hours, 27);
});
