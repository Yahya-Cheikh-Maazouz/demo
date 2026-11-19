// Display helpers of the code sessions, shared by the student section, the staff page and the
// student file. Pure: safe on the server and the client.

import { formatDayOfMonth, formatMonthShort, formatTime, formatWeekdayShort } from "@/lib/format";
import type { CodeSession, CodeSessionAttendance } from "@/lib/types";

/** "mer. 18 nov." (Paris time). */
export function formatSessionDay(iso: string): string {
  return `${formatWeekdayShort(iso)} ${formatDayOfMonth(iso)} ${formatMonthShort(iso)}`;
}

/** "mer. 18 nov. 18:00" (Paris time). */
export function formatSessionStart(iso: string): string {
  return `${formatSessionDay(iso)} ${formatTime(iso)}`;
}

/** "1 h", "1 h 30", "2 h" (non-breaking spaces, so the unit never wraps alone). */
export function formatSessionDuration(hours: number): string {
  const whole = Math.floor(hours);
  const minutes = Math.round((hours - whole) * 60);
  if (minutes === 0) return `${whole} h`;
  if (whole === 0) return `${minutes} min`;
  return `${whole} h ${String(minutes).padStart(2, "0")}`;
}

/** Places still free: capacity − every registration (the ones taken at the agency included). */
export function remainingPlaces(session: Pick<CodeSession, "capacity" | "registeredCount">): number {
  return Math.max(0, session.capacity - session.registeredCount);
}

/** Attendance counts of a sheet. `pending`: registered students not marked yet. */
export function attendanceCounts(attendees: ReadonlyArray<{ attendance: CodeSessionAttendance | null }>) {
  const present = attendees.filter((a) => a.attendance === "present").length;
  const absent = attendees.filter((a) => a.attendance === "absent").length;
  return { present, absent, pending: attendees.length - present - absent, total: attendees.length };
}
