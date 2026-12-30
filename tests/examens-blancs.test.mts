// Several mock exams for one student: stable numbers, corrections one at a time, appointments apart.
import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { officeContext, readStaffFieldRecord, readStudentMockExams, writeCorrectMockExam, writeOfficeMockExam, type OfficeState } from "@/lib/mock/instructor-office";
import { writeCancelLessonByStaff, writeCreateLessons } from "@/lib/mock/planning-staff";
import { computeBalance, findUserById, type TenantState } from "@/lib/mock/store";
import type { LessonDraft, MockExamInput, User } from "@/lib/types";

const SCHOOL = "dupont";
const NOW = new Date("2026-12-23T10:30:00Z");
const gerant = findUserById("u-gerant-dupont") as User;
let t: TenantState;
let state: OfficeState;

const grid = (route: number, takenAt = ""): MockExamInput => ({ studentId: "u-jules", lessonId: null, scores: { vehicule: 2, route, partage: 6, autonomie: 4, courtoisie: 3 }, eliminatingError: false, report: `Route ${route}`, takenAt });
const read = () => readStudentMockExams(SCHOOL, "i-karim", "u-jules", NOW)!;
const add = (route: number, takenAt?: string) => {
  const saved = writeOfficeMockExam(SCHOOL, "i-karim", grid(route, takenAt), NOW);
  assert.ok(saved.ok, JSON.stringify(saved));
  return saved.data.mockExam;
};

beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ["Date"], now: NOW });
  (globalThis as unknown as { __aeTenantStates: Map<string, unknown> }).__aeTenantStates.clear();
  ({ t, state } = officeContext(SCHOOL, NOW));
  state.mockExams = state.mockExams.filter((x) => x.studentId !== "u-jules");
  t.lessons = t.lessons.filter((l) => l.studentId !== "u-jules" || l.type !== "examen_blanc");
});

test("D01: an old single exam stays one, a new file has none, however often it is read", () => {
  assert.equal(read().exams.length, 0);
  const old = add(5, "2026-12-01T09:00");
  delete state.mockExams.find((x) => x.id === old.id)!.number;
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(read().exams.map((x) => [x.id, x.number]), [[old.id, 1]]);
    assert.equal(officeContext(SCHOOL, NOW).state.mockExams.filter((x) => x.studentId === "u-jules").length, 1);
  }
});

test("D02, D03: two more the same day, then the second one is corrected and no other", () => {
  const old = add(5, "2026-12-01T09:00");
  delete state.mockExams.find((x) => x.id === old.id)!.number;
  const second = add(6, "2026-12-22T09:00");
  const third = add(8, "2026-12-22T15:30");
  assert.deepEqual(read().exams.map((x) => x.number), [3, 2, 1]);
  assert.equal(new Set(read().exams.map((x) => x.id)).size, 3);
  assert.equal(read().exams[0].date, "2026-12-22T14:30:00.000Z");

  const before = read().exams;
  const evaluation = JSON.stringify(t.students.get("u-jules")!.profile);
  // Dated before the first one: the numbers stay.
  const corrected = writeCorrectMockExam(SCHOOL, "i-karim", second.id, grid(9, "2026-11-20T09:00"), NOW);
  assert.ok(corrected.ok, JSON.stringify(corrected));
  const after = new Map(read().exams.map((x) => [x.id, x]));
  assert.deepEqual(after.get(old.id), before[2]);
  assert.deepEqual(after.get(third.id), before[0]);
  assert.equal(after.get(second.id)!.number, 2);
  assert.equal(after.get(second.id)!.total, 24);
  assert.equal(after.get(second.id)!.corrections![0].previous.total, 21);
  assert.equal(JSON.stringify(t.students.get("u-jules")!.profile), evaluation);
  assert.equal(add(4).number, 4);
});

test("an exam cannot be dated to come, nor corrected by someone else", () => {
  const future = writeOfficeMockExam(SCHOOL, "i-karim", grid(5, "2026-12-24T09:00"), NOW);
  assert.ok(!future.ok && future.fieldErrors?.takenAt);
  const wrong = writeOfficeMockExam(SCHOOL, "i-karim", grid(5, "2026-02-31T09:00"), NOW);
  assert.ok(!wrong.ok && wrong.fieldErrors?.takenAt);
  const exam = add(5);
  assert.equal(writeCorrectMockExam(SCHOOL, "i-sophie", exam.id, grid(9), NOW).ok, false);
  assert.equal(read().exams[0].total, 20);
});

test("D04: a booked mock exam then cancelled gives no result, and a report moves no hour", () => {
  const draft: LessonDraft = {
    studentId: "u-jules", motifs: ["examen_blanc"], adminTopic: null, date: "2026-12-29", startTime: "11:00", durationMinutes: 60, status: "confirme",
    instructorId: "i-karim", vehicle: "auto", meetingPoint: "", office: "", licence: "", gearbox: null, series: null, financialException: true,
  };
  t.lessons = t.lessons.filter((l) => !(l.start.startsWith("2026-12-29") && (l.studentId === "u-jules" || l.instructor?.id === "i-karim")));
  const saved = writeCreateLessons(SCHOOL, gerant, draft, { allowException: true }, NOW);
  assert.ok(saved.ok, JSON.stringify(saved));
  assert.deepEqual(read().appointments.map((a) => a.cancelled), [false]);
  assert.equal(read().exams.length, 0);
  const lesson = t.lessons.find((l) => l.id === read().appointments[0].lessonId)!;
  assert.ok(writeCancelLessonByStaff(SCHOOL, gerant, lesson.id, { kind: "autre", comment: "Moniteur absent" }, NOW).ok);
  assert.deepEqual(read().appointments.map((a) => a.cancelled), [true]);
  assert.equal(read().exams.length, 0);
  assert.deepEqual(readStaffFieldRecord(SCHOOL, "u-jules", NOW)!.mockExamAppointments, read().appointments);

  const balance = JSON.stringify(computeBalance(t, "u-jules", NOW));
  add(7);
  assert.equal(JSON.stringify(computeBalance(t, "u-jules", NOW)), balance);
});
