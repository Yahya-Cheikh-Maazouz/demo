import type { Lesson, PersonalCalendarEvent, StudentCodeSession } from "@/lib/types";

/** Project one student's own lessons and registered code sessions into a safe calendar shape. */
export function studentCalendarEvents(
  lessons: Lesson[],
  sessions: StudentCodeSession[],
  fromIso: string,
  toIso: string,
): PersonalCalendarEvent[] {
  const from = Date.parse(fromIso);
  const to = Date.parse(toIso);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return [];
  const intersects = (item: { start: string; end: string }) => Date.parse(item.start) < to && Date.parse(item.end) > from;
  const lessonEvents: PersonalCalendarEvent[] = lessons.filter(intersects).map((lesson) => ({
    id: lesson.id,
    kind: lesson.type,
    status: lesson.status,
    start: lesson.start,
    end: lesson.end,
    durationHours: lesson.durationHours,
    instructorName: lesson.instructor ? `${lesson.instructor.firstName} ${lesson.instructor.lastName}` : null,
    studentName: null,
    vehicleLabel: lesson.vehicle?.label ?? null,
    meetingPoint: lesson.meetingPoint || null,
    instructions: lesson.objective ?? null,
  }));
  const codeEvents: PersonalCalendarEvent[] = sessions.filter((session) => session.registered && intersects(session)).map((session) => ({
    id: `cours-code:${session.id}`,
    kind: "cours_code",
    status: session.attendance === "present" ? "effectue" : null,
    start: session.start,
    end: session.end,
    durationHours: session.durationHours,
    instructorName: `${session.instructor.firstName} ${session.instructor.lastName}`,
    studentName: null,
    vehicleLabel: null,
    meetingPoint: session.room ? `${session.office} · ${session.room}` : session.office,
    instructions: session.theme,
  }));
  return [...lessonEvents, ...codeEvents].sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
}
