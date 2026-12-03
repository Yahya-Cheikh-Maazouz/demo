// « 3. Mes réservations » of the student planning: ONE list for the student's lessons (driving,
// mock exams, exams) and the code sessions they registered to, split into « À venir » / « Historique ».
// Pure: used by the Server Component (split and sort) and by the Client Components (drawer, actions).

import { formatDateLong, formatDayOfMonth, formatHours, formatMonthShort, formatTime, formatWeekdayShort } from "@/lib/format";
import { countsHours, motifsOf } from "@/lib/planning-motifs";
import type { BookingRules, Lesson, StudentCodeSession } from "@/lib/types";

export type ReservationView = "upcoming" | "history";

type Common = {
  id: string;
  start: string;
  end: string;
  /** The end has passed (server time): the reservation belongs to « Historique ». */
  ended: boolean;
};

export type LessonReservation = Common & { kind: "lesson"; lesson: Lesson };
export type CodeReservation = Common & { kind: "code"; session: StudentCodeSession };
export type Reservation = LessonReservation | CodeReservation;

/** Lesson and session ids are opaque: only check they look like ids. */
export const RESERVATION_ID_PATTERN = /^[\w:.-]{1,160}$/;

/** « Écrire à votre moniteur »: the messagerie with the instructor preselected, on the form. */
export const WRITE_TO_INSTRUCTOR_HREF = "/eleve/messagerie?destinataire=moniteur#nouveau-message";

/** Download of one reservation as an .ics file (Google Agenda, Apple Calendar, Outlook). */
export function agendaHref(id: string): string {
  return `/eleve/planning/agenda/${encodeURIComponent(id)}`;
}

/**
 * « À venir »: end not passed, not cancelled, not done, soonest first. « Historique »: the rest,
 * latest first. Code sessions: only the ones the student registered to.
 */
export function splitReservations(
  lessons: Lesson[],
  sessions: StudentCodeSession[],
  now: string,
): { upcoming: Reservation[]; history: Reservation[] } {
  const nowMs = Date.parse(now);
  const all = new Map<string, Reservation>();
  for (const lesson of lessons) {
    all.set(`lesson:${lesson.id}`, {
      kind: "lesson",
      id: lesson.id,
      start: lesson.start,
      end: lesson.end,
      ended: Date.parse(lesson.end) <= nowMs,
      lesson,
    });
  }
  for (const session of sessions) {
    if (!session.registered) continue;
    all.set(`code:${session.id}`, {
      kind: "code",
      id: session.id,
      start: session.start,
      end: session.end,
      ended: Date.parse(session.end) <= nowMs,
      session,
    });
  }
  const upcoming: Reservation[] = [];
  const history: Reservation[] = [];
  for (const item of all.values()) (isUpcoming(item) ? upcoming : history).push(item);
  upcoming.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  history.sort((a, b) => Date.parse(b.start) - Date.parse(a.start));
  return { upcoming, history };
}

function isUpcoming(item: Reservation): boolean {
  if (item.ended) return false;
  return item.kind === "code" || (item.lesson.status !== "annule" && item.lesson.status !== "effectue");
}

/**
 * What « Annuler » does for this lesson now (the API decides in the end, with the same rule):
 * - "request": a request not confirmed yet, always withdrawn for free;
 * - "free": more than freeCancellationHours before the start, the credit comes back;
 * - "late_free": late, but the lesson does not use paid hours (pending payment…): free;
 * - "justificatif": late, school rule « avec justificatif »: cancel with a proof, the hour stays due
 *   until the gérant accepts it;
 * - "blocage": late, school rule « blocage »: no online cancellation, contact the agency;
 * - "agence": an exam, managed by the agency only;
 * - "a_replanifier": an unavailability of the school took the lesson out of the planning; the school
 *   proposes a new time, nothing to cancel online (the API refuses it too: code "a_replanifier");
 * - null: started, over, done or already cancelled.
 */
export type CancelMode = "request" | "free" | "late_free" | "justificatif" | "blocage" | "agence" | "a_replanifier";

export function lessonCancelMode(
  lesson: Lesson,
  now: string,
  policy: BookingRules["lateCancellationPolicy"],
): CancelMode | null {
  if (lesson.status === "annule" || lesson.status === "effectue") return null;
  const nowMs = Date.parse(now);
  if (Date.parse(lesson.start) <= nowMs) return null;
  if (lesson.status === "a_replanifier") return "a_replanifier";
  if (motifsOf(lesson).includes("examen")) return "agence";
  if (lesson.status === "a_confirmer") return "request";
  const late = nowMs >= Date.parse(lesson.freeCancellationUntil);
  if (!late) return "free";
  // The API's rule (store.writeCancelLesson): a confirmed lesson that consumes the driving package.
  const chargeable = countsHours(lesson) && lesson.status === "confirme";
  if (!chargeable) return "late_free";
  return policy === "blocage" ? "blocage" : "justificatif";
}

/** « Reporter » = free cancellation, then back to section 1 with the same instructor (driving lessons only, Code included or not). */
export function canReport(lesson: Lesson, mode: CancelMode | null): boolean {
  return motifsOf(lesson).includes("conduite") && (mode === "request" || mode === "free");
}

/** Free cancellation notice of the lesson, in hours (start − freeCancellationUntil): « 48 h ». */
export function noticeHoursOf(lesson: Pick<Lesson, "start" | "freeCancellationUntil">): number {
  return Math.max(0, Math.round((Date.parse(lesson.start) - Date.parse(lesson.freeCancellationUntil)) / 3_600_000));
}

/** "jeudi 29 octobre à 18:00", in the middle of a sentence. */
export function atLabel(iso: string): string {
  return `${formatDateLong(iso).toLowerCase()} à ${formatTime(iso)}`;
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** « Lun. 16 Nov. » (client's mockup). */
export function shortDay(iso: string): string {
  return `${capitalize(formatWeekdayShort(iso))} ${formatDayOfMonth(iso)} ${capitalize(formatMonthShort(iso))}`;
}

/** « 1 h », « 1 h 30 », « 2 h » (non-breaking spaces, like formatHours). */
export function durationLabel(hours: number): string {
  const whole = Math.floor(hours);
  const minutes = Math.round((hours - whole) * 60);
  if (minutes === 0) return formatHours(whole);
  return `${whole} h ${String(minutes).padStart(2, "0")}`;
}

/** "tel:0143551234" from "01 43 55 12 34". */
export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}
