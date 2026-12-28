import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { readStudentCodeSessions } from "@/lib/mock/code-sessions";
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
