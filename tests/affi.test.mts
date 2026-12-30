// The attestation de fin de formation initiale (AFFI): the hours it counts, the reviews, one
// version at a time, and what happens when a counted lesson is corrected.
import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { missingLines } from "@/features/parcours/training-meta";
import { writeCorrectClosing, writeTeachingAuthorization } from "@/lib/mock/closing";
import { officeContext, type OfficeState, type ProofRecord } from "@/lib/mock/instructor-office";
import { readInstructorAffi, readInstructorTraining, readStaffAffi, readStaffTraining, readStudentAffi, readStudentParcours, writeRequestReview, writeTrainingReview, writeValidateAffi } from "@/lib/mock/parcours";
import { ensureTrack } from "@/lib/mock/parcours-seed";
import { writeDeclarePresence } from "@/lib/mock/planning-staff";
import { computeBalance, findUserById, type StudentRecord, type TenantState } from "@/lib/mock/store";
import type { Lesson, User } from "@/lib/types";

const SCHOOL = "dupont";
const NOW = new Date("2026-12-23T10:30:00Z");
const gerant = findUserById("u-gerant-dupont") as User;
const SIGNATURE = `data:image/png;base64,${Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(120)]).toString("base64")}`;
let t: TenantState;
let state: OfficeState;
let s: StudentRecord;
let model: Lesson;

/** A lesson of Nina with Sophie, `day` days before today. */
function lesson(day: number, durationHours: number, change: Partial<Lesson> = {}): Lesson {
  const start = new Date(NOW.getTime() - day * 86_400_000 - 3 * 3_600_000);
  const l = { ...structuredClone(model), id: `test-${day}`, start: start.toISOString(), end: new Date(start.getTime() + durationHours * 3_600_000).toISOString(), durationHours, ...change } as Lesson;
  t.lessons.push(l);
  return l;
}
const training = () => readStaffTraining(SCHOOL, "s-nina", NOW)!;
const review = (favorable: boolean | null, comment = "") => writeTrainingReview(SCHOOL, "i-sophie", "Sophie", "test-1", { favorable, comment }, NOW);
const generate = (at = NOW) => writeValidateAffi(SCHOOL, "i-sophie", "Sophie", "test-1", SIGNATURE, at);

beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ["Date"], now: NOW });
  (globalThis as unknown as { __aeTenantStates: Map<string, unknown> }).__aeTenantStates.clear();
  ({ t, state } = officeContext(SCHOOL, NOW));
  s = t.students.get("s-nina")!;
  model = structuredClone(t.lessons.find((l) => l.studentId === "s-nina" && l.status === "effectue" && l.type === "conduite")!);
  t.lessons = t.lessons.filter((l) => l.studentId !== "s-nina");
  Object.assign(ensureTrack(s), { affi: null, affiHistory: [], reviews: [], reviewRequest: null, rdvPrealable: null, lessonKinds: {}, offRoadLessonIds: [] });
});

test("B01: 20 h booked are not 20 h done, nothing is generated", () => {
  for (let day = 1; day <= 10; day++) lesson(-day, 2, { status: "confirme" });
  assert.equal(training().track.hours.done, 0);
  assert.equal(training().track.affi, null);
  assert.ok(training().readiness.missing.includes("heures"));
});

test("B02: at 19 h 59 one minute is missing, and a review can already be asked for and made", () => {
  for (let day = 1; day <= 9; day++) lesson(day, 2);
  lesson(10, 1 + 59 / 60);
  assert.deepEqual(training().readiness.missing, ["heures", "bilan"]);
  assert.match(missingLines(training().readiness)[0].replaceAll("\u00a0", " "), /^1 min de conduite à faire \(19 h 59 sur 20 h\)$/);
  assert.ok(writeRequestReview(SCHOOL, gerant, "s-nina", NOW).ok);
  assert.equal(writeRequestReview(SCHOOL, gerant, "s-nina", NOW).ok, false);
  assert.ok(readInstructorTraining(SCHOOL, "i-sophie", "test-1", NOW)!.reviewRequest);
  assert.ok(review(true).ok);
  assert.equal(training().reviewRequest, null);
  const early = generate();
  assert.ok(!early.ok && early.code === "prerequis");
});

test("B03: a debited absence uses an hour and adds no practice", () => {
  lesson(1, 1);
  for (let day = 2; day <= 10; day++) lesson(day, 2);
  const last = lesson(0, 1, { status: "confirme" });
  const before = computeBalance(t, "s-nina", NOW).availableHours;
  const saved = writeDeclarePresence(SCHOOL, gerant, last.id, "absent", NOW);
  assert.ok(saved.ok, JSON.stringify(saved));
  assert.equal(computeBalance(t, "s-nina", NOW).availableHours, before - 1);
  assert.equal(training().track.hours.done, 19);
  assert.ok(review(true).ok);
  assert.equal(generate().ok, false);
  assert.equal(training().track.affi, null);
});

test("B04, B05: no review, an unfavourable one, then a favourable one; two clicks make one version", () => {
  for (let day = 1; day <= 10; day++) lesson(day, 2);
  assert.equal(training().track.hours.done, 20);
  assert.deepEqual(training().readiness.missing, ["bilan"]);
  assert.equal(generate().ok, false);
  // The text decides nothing.
  const unsaid = review(null, "Avis favorable");
  assert.ok(!unsaid.ok && unsaid.fieldErrors?.avis);
  assert.ok(review(false, "Insertion à revoir").ok);
  assert.match(missingLines(training().readiness)[0], /défavorable/);
  const refused = generate();
  assert.ok(!refused.ok && refused.error.includes("défavorable"));

  assert.ok(review(true).ok);
  assert.deepEqual(training().reviews.map((r) => r.favorable), [true, false]);
  assert.ok(generate().ok);
  const second = generate();
  assert.ok(!second.ok && second.code === "deja_validee");
  assert.equal(training().track.affi!.version, 1);
  assert.equal(training().track.affiHistory.length, 0);
  assert.equal(training().readiness.review!.favorable, true);
  assert.ok(training().track.affi!.subject!.fileReference);

  // Hers only, and the comments stay with the team.
  const user = [...t.students.values()].find((x) => x.profile.id !== "s-nina" && x.profile.training !== "B")!.profile.id;
  assert.ok(readStudentAffi("s-nina", null, NOW));
  assert.equal(readStudentAffi(user, null, NOW)?.subject.studentName === "Nina Petit", false);
  assert.equal(readInstructorAffi(SCHOOL, "i-karim", "test-1", null, NOW), null);
  assert.equal(readStaffAffi(SCHOOL, "s-nina", 2, NOW), null);
  assert.equal(JSON.stringify(readStudentParcours("s-nina", NOW)).includes("Insertion à revoir"), false);
});

test("B06: an automatic car follows its own minimum, an unknown one is said and never guessed", () => {
  for (let day = 1; day <= 6; day++) lesson(day, 2);
  lesson(7, 1);
  s.profile.gearbox = "automatique";
  assert.equal(training().readiness.hours.required, 13);
  assert.ok(review(true).ok);
  s.profile.gearbox = "inconnue" as never;
  assert.deepEqual(training().readiness.missing, ["filiere"]);
  assert.match(missingLines(training().readiness)[0], /à préciser/);
  assert.equal(generate().ok, false);
  s.profile.gearbox = "automatique";
  assert.equal(training().readiness.missing.some((m) => ["filiere", "heures", "voies_ouvertes", "bilan"].includes(m)), false);
  s.profile.training = "B";
  assert.equal(review(true).ok, false);
});

test("B07: a corrected lesson asks for a revision, keeps the first version, then makes a second one", () => {
  for (let day = 1; day <= 10; day++) lesson(day, 2);
  assert.ok(review(true).ok);
  assert.ok(generate().ok);
  const first = structuredClone(training().track.affi!);
  state.proofs.set("test-4", { fingerprint: "a".repeat(64), durationHours: 2 } as ProofRecord);
  assert.ok(writeCorrectClosing(SCHOOL, gerant, "test-4", { durationHours: 1.5, reason: "Fin avancée", seen: "a".repeat(64) }, NOW).ok);
  assert.match(training().track.affiRevision!, /1\u00a0h\u00a030/);
  assert.equal(training().track.hours.done, 19.5);
  assert.deepEqual(training().track.affi, first);
  assert.equal(generate().ok, false);

  // One more lesson after the first version completes the hours.
  const later = new Date(NOW.getTime() + 2 * 86_400_000);
  lesson(-1, 1);
  assert.ok(generate(later).ok);
  assert.equal(training().track.affi!.version, 2);
  assert.equal(training().track.affiRevision, null);
  assert.deepEqual(readStaffAffi(SCHOOL, "s-nina", 1, NOW)!.affi, first);
  assert.equal(readStaffAffi(SCHOOL, "s-nina", null, NOW)!.affi.version, 2);
});

test("an instructor without a valid teaching authorisation neither reviews nor generates", () => {
  for (let day = 1; day <= 10; day++) lesson(day, 2);
  assert.ok(writeTeachingAuthorization(SCHOOL, gerant, "i-sophie", { number: "A 01", validUntil: "2026-12-01" }, NOW).ok);
  const refused = review(true);
  assert.ok(!refused.ok && refused.code === "autorisation");
});
