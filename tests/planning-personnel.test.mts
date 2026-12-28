import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { planningCodeSessions, readStudentCodeSessions } from "@/lib/mock/code-sessions";
import { readInstructorCalendar } from "@/lib/mock/instructor-space";
import { findUserById, readLessons, tenantState, type TenantState } from "@/lib/mock/store";
import { studentCalendarEvents } from "@/lib/mock/student-calendar";
import type { Lesson, StudentCodeSession } from "@/lib/types";

const SCHOOL = "dupont";
const NOW = new Date("2026-12-23T10:00:00Z");
let tenant: TenantState;

beforeEach(() => {
  (globalThis as unknown as { __aeTenantStates: Map<string, unknown> }).__aeTenantStates.clear();
  tenant = tenantState(SCHOOL, NOW);
});

test("le calendrier personnel du moniteur ne renvoie que ses rendez-vous et indisponibilités", () => {
  const [first, second] = tenant.staff.instructors;
  const [studentId, otherStudentId] = [...tenant.students.keys()];
  assert.ok(first && second && studentId && otherStudentId);
  const makeLesson = (id: string, instructor: typeof first, student: string): Lesson => ({
    id,
    studentId: student,
    type: "conduite",
    status: "confirme",
    start: "2026-12-23T12:00:00.000Z",
    end: "2026-12-23T13:00:00.000Z",
    durationHours: 1,
    instructor,
    vehicle: null,
    meetingPoint: "Agence",
    freeCancellationUntil: "2026-12-23T08:00:00.000Z",
    objective: "Travailler les priorités.",
  });
  tenant.lessons.push(makeLesson("calendar-own", first, studentId), makeLesson("calendar-other", second, otherStudentId));
  tenant.leaves.push(
    { id: "leave-own", instructorId: first.id, start: "2026-12-23T14:00:00.000Z", end: "2026-12-23T15:00:00.000Z", reason: "Formation" },
    { id: "leave-other", instructorId: second.id, start: "2026-12-23T14:00:00.000Z", end: "2026-12-23T15:00:00.000Z", reason: "Congés" },
  );

  const events = readInstructorCalendar(SCHOOL, first.id, "2026-12-23T09:00:00.000Z", "2026-12-23T17:00:00.000Z", NOW);
  const ids = events.map((event) => event.id);
  assert.ok(ids.includes("calendar-own"));
  assert.ok(ids.includes("indisponibilite:leave-own"));
  assert.ok(!ids.includes("calendar-other"));
  assert.ok(!ids.includes("indisponibilite:leave-other"));
  assert.equal("studentId" in events[0], false);
  assert.equal("phone" in events[0], false);
});

test("le calendrier de l'élève ne projette que ses leçons et ses cours de code inscrits", () => {
  const [instructor] = tenant.staff.instructors;
  const [studentId, otherStudentId] = [...tenant.students.keys()];
  assert.ok(instructor && studentId && otherStudentId);
  const makeLesson = (id: string, student: string): Lesson => ({
    id,
    studentId: student,
    type: "conduite",
    status: "confirme",
    start: "2026-12-23T12:00:00.000Z",
    end: "2026-12-23T13:00:00.000Z",
    durationHours: 1,
    instructor,
    vehicle: null,
    meetingPoint: "Agence",
    freeCancellationUntil: "2026-12-23T08:00:00.000Z",
    objective: "Travailler les priorités.",
  });
  tenant.lessons.push(makeLesson("student-calendar-own", studentId), makeLesson("student-calendar-other", otherStudentId));
  const session: StudentCodeSession = {
    id: "code-own",
    start: "2026-12-23T15:00:00.000Z",
    end: "2026-12-23T16:30:00.000Z",
    durationHours: 1.5,
    theme: "Priorités",
    instructor,
    office: "Agence",
    room: "Salle 1",
    capacity: 15,
    registeredCount: 1,
    registered: true,
    attendance: "absent",
    unregisterUntil: "2026-12-23T13:00:00.000Z",
    full: false,
  };
  const unregistered = { ...session, id: "code-other", registered: false };

  const events = studentCalendarEvents(readLessons(studentId, NOW), [session, unregistered], "2026-12-23T09:00:00.000Z", "2026-12-23T18:00:00.000Z");
  assert.deepEqual(events.map((event) => event.id), ["student-calendar-own", "cours-code:code-own"]);
  assert.equal(events[1]?.status, null);
  assert.equal("studentId" in events[0]!, false);
  assert.equal("phone" in events[0]!, false);
});

test("le planning d'un élève sans compte se lit depuis sa fiche", () => {
  const ids = [...tenant.students.keys()];
  assert.ok(ids.some((id) => !findUserById(id)));
  for (const id of ids) assert.doesNotThrow(() => readStudentCodeSessions(SCHOOL, id, NOW), id);
});

test("le moniteur voit les cours de code qu'il anime, et ceux-là seulement, comme le gérant", () => {
  const [from, to] = ["2026-12-01T00:00:00.000Z", "2027-01-31T00:00:00.000Z"];
  const all = planningCodeSessions(tenant, NOW, Date.parse(from), Date.parse(to));
  assert.ok(all.length > 0);
  for (const { id } of tenant.staff.instructors) {
    const own = readInstructorCalendar(SCHOOL, id, from, to, NOW).filter((e) => e.kind === "cours_code");
    assert.deepEqual(own.map((e) => e.id).sort(), all.filter((s) => s.instructorId === id).map((s) => `cours-code:${s.id}`).sort());
    assert.ok(own.every((e) => e.instructions && e.studentName === null));
  }
});

test("les statuts du moniteur sont ceux du planning du gérant, sans la facturation", () => {
  const [instructor] = tenant.staff.instructors;
  const [studentId] = [...tenant.students.keys()];
  assert.ok(instructor && studentId);
  const add = (id: string, hour: number, patch: Partial<Lesson>) => tenant.lessons.push({
    id, studentId, type: "conduite", status: "confirme", start: `2026-12-22T${hour}:00:00.000Z`, end: `2026-12-22T${hour + 1}:00:00.000Z`,
    durationHours: 1, instructor, vehicle: null, meetingPoint: "Agence", freeCancellationUntil: "2026-12-20T08:00:00.000Z", ...patch,
  });
  add("st-passee", 10, {});
  add("st-signee", 11, { status: "effectue", presence: { kind: "signee", declaredBy: "Sophie", declaredAt: NOW.toISOString() } });
  add("st-absent", 12, { status: "annule", noShow: true, chargedHours: 1 });
  add("st-annulee", 13, { status: "annule" });
  add("st-venir", 14, { start: "2026-12-24T14:00:00.000Z", end: "2026-12-24T15:00:00.000Z" });
  const events = readInstructorCalendar(SCHOOL, instructor.id, "2026-12-22T00:00:00.000Z", "2026-12-25T00:00:00.000Z", NOW);
  const label = (id: string) => events.find((e) => e.id === id)?.statusLabel;
  assert.deepEqual(["st-passee", "st-signee", "st-absent", "st-annulee", "st-venir"].map(label), ["À signer", "Effectué · signé", "Absent", "Annulé", "Confirmé"]);
  assert.equal(events.some((e) => "chargedHours" in e), false);
});
