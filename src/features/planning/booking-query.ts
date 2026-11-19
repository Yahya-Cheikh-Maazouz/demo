// Student planning URL (/eleve/planning?mois=2026-11&jour=2026-11-16&moniteur=i-karim&agence=…&vue=historique):
// the month and day of the booking calendar, the instructor and the office (meeting point) of
// section 1, the tab of « Mes réservations », and ?demande=<lesson id> after a booking. A reload
// or a shared link shows the same screen. Pure: used by Server and Client Components.

import type { BookingMonthQuery } from "@/lib/types";

export type PlanningQuery = {
  /** Displayed month of the calendar, "YYYY-MM" (?mois=); null: the API's default (first month with a free slot). */
  month: string | null;
  /** Selected day, "YYYY-MM-DD" (?jour=, or the former ?semaine=); null: the first day with a free slot. */
  date: string | null;
  /** Instructor whose slots are shown (?moniteur=); null: the referent. The API ignores one the student may not book. */
  instructor: string | null;
  /** One of the school's offices, the meeting point (?agence=); null: the student's office. */
  office: string | null;
  /** Tab of « 3. Mes réservations » (?vue=historique). */
  view: "upcoming" | "history";
  /** Lesson just booked (?demande=), for the confirmation banner and the highlighted row. */
  requestId: string | null;
};

type Params = Record<string, string | string[] | undefined>;
const text = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);
const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY_KEY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const ID = /^[\w:.-]{1,160}$/;

/** An office name as the URL carries it: the API checks it is one of the school's offices. */
function officeName(value: string | undefined): string | null {
  if (value === undefined) return null;
  const name = value.trim();
  return name !== "" && name.length <= 120 ? name : null;
}

export function parsePlanningQuery(params: Params): PlanningQuery {
  const month = text(params.mois);
  // ?semaine= (any day of a week) is what the former week grid and some links still send.
  const date = text(params.jour) ?? text(params.semaine);
  const request = text(params.demande);
  const instructor = text(params.moniteur);
  return {
    month: month && MONTH_KEY.test(month) ? month : null,
    date: date && DAY_KEY.test(date) ? date : null,
    instructor: instructor && ID.test(instructor) ? instructor : null,
    office: officeName(text(params.agence)),
    view: text(params.vue) === "historique" ? "history" : "upcoming",
    requestId: request && ID.test(request) ? request : null,
  };
}

/** Search params of the page (calendar, instructor, office, tab), without the confirmation banner. */
export function planningParams(query: PlanningQuery): URLSearchParams {
  const params = new URLSearchParams();
  if (query.month) params.set("mois", query.month);
  if (query.date) params.set("jour", query.date);
  if (query.instructor) params.set("moniteur", query.instructor);
  if (query.office) params.set("agence", query.office);
  if (query.view === "history") params.set("vue", "historique");
  return params;
}

/** "/eleve/planning?…#reserver" with some fields changed (always without ?demande=). */
export function planningHref(query: PlanningQuery, patch: Partial<PlanningQuery> = {}, hash = "reserver"): string {
  const search = planningParams({ ...query, requestId: null, ...patch }).toString();
  return `/eleve/planning${search ? `?${search}` : ""}${hash ? `#${hash}` : ""}`;
}

/** What section 1 asks the API (getBookingMonth). */
export function bookingMonthQuery(query: PlanningQuery): BookingMonthQuery {
  return { month: query.month, date: query.date, instructorId: query.instructor, office: query.office };
}
