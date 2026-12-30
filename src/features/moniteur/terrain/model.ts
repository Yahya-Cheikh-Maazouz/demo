// Pure helpers of the « Terrain » view (tablet / phone, client feedback of 23 Nov 2026, M10–M11):
// statuses as the instructor reads them in the car, the balance light (never an amount), links
// (itinéraire, appel, SMS), the REMC summary of a card and the free gaps of a day. Safe on the client
// and the server: no mock import, no clock (`now` always comes from the API or the device clock of
// the sync engine).

import {
  CalendarClock,
  CircleAlert,
  CircleCheck,
  CirclePlay,
  CircleX,
  Clock3,
  Hourglass,
  PenLine,
  TriangleAlert,
  UserX,
  type LucideIcon,
} from "lucide-react";
import type { Tone } from "@/components/ui/tone";
import { formatHours, formatTime } from "@/lib/format";
import { parisDateTime, weekdayOf } from "@/lib/paris-time";
import { isDriving } from "@/lib/planning-motifs";
import type { Filiere, Lesson, LessonLight, LessonStatus, RemcCode, StudentBalanceLight } from "@/lib/types";
import type { TerrainStudentOption } from "./types";

const HOUR_MS = 3_600_000;
const HALF_HOUR_MS = 1_800_000;

// ---------------------------------------------------------------------------
// Status of a lesson in the Terrain view

/**
 * « À venir », « En cours », « À clôturer », « Clôturée », « Annulée » (or « Absent », « Absence excusée »), the
 * students' requests « À confirmer », and « À replanifier » (an unavailability rule took the lesson
 * out of the planning: nothing to start, close nor sign until the office re-plans it). Computed
 * with the device clock, so a card turns « En cours » at the lesson's start even offline.
 */
export type TerrainStatus = "a_confirmer" | "a_venir" | "en_cours" | "a_cloturer" | "cloturee" | "annulee" | "absent" | "excusee" | "a_replanifier";

type Meta = { label: string; tone: Tone; icon: LucideIcon };

export const TERRAIN_STATUS_META: Record<TerrainStatus, Meta> = {
  a_confirmer: { label: "Demande à confirmer", tone: "brand", icon: Hourglass },
  a_venir: { label: "À venir", tone: "info", icon: Clock3 },
  en_cours: { label: "En cours", tone: "brand", icon: CirclePlay },
  a_cloturer: { label: "À clôturer", tone: "warning", icon: PenLine },
  cloturee: { label: "Clôturée", tone: "success", icon: CircleCheck },
  annulee: { label: "Annulée", tone: "neutral", icon: CircleX },
  absent: { label: "Absent", tone: "danger", icon: UserX },
  excusee: { label: "Absence excusée", tone: "neutral", icon: UserX },
  a_replanifier: { label: "À replanifier", tone: "warning", icon: CalendarClock },
};

type StatusInput = { status: LessonStatus; noShow?: boolean; excused?: unknown; start: string; end: string; checkedInAt?: string | null };

/** `now`: the device clock (sync engine) or the API's `now`; "" while unknown. */
export function terrainStatusOf(lesson: StatusInput, now: string): TerrainStatus {
  if (lesson.status === "a_confirmer") return "a_confirmer";
  if (lesson.status === "annule") return lesson.excused ? "excusee" : lesson.noShow ? "absent" : "annulee";
  if (lesson.status === "effectue") return "cloturee";
  if (lesson.status === "a_replanifier") return "a_replanifier";
  if (now && lesson.end <= now) return "a_cloturer";
  if (lesson.checkedInAt || (now && lesson.start <= now)) return "en_cours";
  return "a_venir";
}

/** A lesson that may still be closed or cancelled from the field. */
export const isOpenLesson = (status: LessonStatus) => status === "confirme" || status === "attente_paiement";

/**
 * A lesson whose hours count as « heures de conduite » in the day's header: Conduite or Examen
 * blanc (with or without Code), the API's rule (planning-motifs isDriving). Code, Évaluation,
 * Examen, Rendez-vous pédagogique and Administration do not.
 */
export const isDrivingLesson = (lesson: Pick<Lesson, "type" | "motifs">) => isDriving(lesson);

/** Out of the day's work: cancelled, absent, or taken out of the planning (« À replanifier »). */
export const isOffLesson = (status: LessonStatus) => status === "annule" || status === "a_replanifier";

// ---------------------------------------------------------------------------
// Balance light: a dot, an icon and a word, never hours nor euros (M2)

export const BALANCE_LOOK: Record<StudentBalanceLight["color"], { tone: Tone; icon: LucideIcon; spoken: string }> = {
  vert: { tone: "success", icon: CircleCheck, spoken: "Feu vert" },
  orange: { tone: "warning", icon: TriangleAlert, spoken: "Feu orange" },
  rouge: { tone: "danger", icon: CircleAlert, spoken: "Feu rouge" },
};

/**
 * What a card shows: a lesson waiting for a payment (red lesson light) says so first; otherwise the
 * student's balance light, else the lesson's light. Null when nothing is known (request, cancelled).
 */
export function balanceOf(lessonLight: LessonLight | null, student: StudentBalanceLight | null): StudentBalanceLight | null {
  if (lessonLight === "rouge") return { color: "rouge", label: "Paiement à régulariser à l'accueil" };
  if (student) return student;
  if (lessonLight === "vert") return { color: "vert", label: "Solde OK" };
  return null;
}

// ---------------------------------------------------------------------------
// REMC summary of a card: the competence being worked (first one not acquired) and the global %

type RemcLike = { percent: number; competences: ReadonlyArray<{ code: RemcCode; label: string; percent: number }> };

/** « C2 · Appréhender la route 62 % »: the first competence under 75 % (the livret's « acquis »). */
export function currentCompetence(remc: RemcLike): { code: RemcCode; label: string; percent: number } | null {
  return remc.competences.find((c) => c.percent < 75) ?? null;
}

/** An active student (Bureau list or tablet copy) as « + RDV » and the day cards need it. */
export function studentOptionOf(s: {
  id: string;
  firstName: string;
  lastName: string;
  filiere: Filiere;
  balance: StudentBalanceLight;
  fileIncomplete?: boolean;
  remc: RemcLike;
}): TerrainStudentOption {
  return {
    id: s.id,
    firstName: s.firstName,
    lastName: s.lastName,
    filiere: s.filiere,
    balance: s.balance,
    fileIncomplete: s.fileIncomplete ?? false,
    remc: { percent: s.remc.percent, competences: s.remc.competences.map((c) => ({ code: c.code, label: c.label, percent: c.percent })) },
  };
}

// ---------------------------------------------------------------------------
// Links of a card and of the lesson sheet

/** Google Maps directions to the meeting point (the instructor's phone or tablet opens the app). */
export const googleMapsHref = (place: string) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(place)}`;

/** Waze navigation to the meeting point. */
export const wazeHref = (place: string) => `https://waze.com/ul?q=${encodeURIComponent(place)}&navigate=yes`;

/** « sms:0612345690?&body=… » (works on iOS and Android). */
export function smsHref(phone: string, body: string): string {
  return `sms:${phone.replace(/[^\d+]/g, "")}?&body=${encodeURIComponent(body)}`;
}

/**
 * Text of « SMS RDV »: the time and the meeting point, signed by the instructor. `toGuardian`: the
 * legal guardian of a minor without direct contact receives it (« rendez-vous de Léa »).
 */
export function rdvSmsText(input: { firstName: string; start: string; meetingPoint: string; dayLabel: string; instructor: string; toGuardian?: boolean }): string {
  const day = input.dayLabel === "Aujourd'hui" || input.dayLabel === "Demain" ? input.dayLabel.toLowerCase() : `le ${input.dayLabel.toLowerCase()}`;
  const opening = input.toGuardian ? `Bonjour, rendez-vous de ${input.firstName}` : `Bonjour ${input.firstName}, rendez-vous`;
  return `${opening} ${day} à ${formatTime(input.start)} : ${input.meetingPoint}. À tout à l'heure ! ${input.instructor}`.trim();
}

/** Tabs of the lesson sheet (M11); also the URL fragment that opens one (« #cloture »). */
export type SheetTab = "livret" | "schemas" | "evaluation" | "cloture";

export const SHEET_TABS: ReadonlyArray<SheetTab> = ["livret", "schemas", "evaluation", "cloture"];

export const isSheetTab = (value: string): value is SheetTab => (SHEET_TABS as ReadonlyArray<string>).includes(value);

/** Lesson sheet of a lesson; `#cloture` opens « Clôturer & signer » (a fragment, not a query: the page kept offline still matches). */
export const lessonHref = (lessonId: string, tab?: SheetTab) => `/moniteur/lecons/${encodeURIComponent(lessonId)}${tab ? `#${tab}` : ""}`;

/** `?date=YYYY-MM-DD` of the day route; null (today) when absent or malformed. The API checks it is a real day. */
export function parseDayParam(params: Record<string, string | string[] | undefined>): string | null {
  const value = params.date;
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

// ---------------------------------------------------------------------------
// Free gaps of a day (« Disponible » with « + Ajouter »)

/**
 * Opening hours shown as « Disponible » (the school's planning rules: 8 h–20 h, Saturday 8 h–13 h,
 * closed on Sunday). Display only: « + Ajouter » asks the API for the real free slots.
 */
const OPENING: Record<"weekday" | "saturday", [number, number]> = { weekday: [8, 20], saturday: [8, 13] };

export type DayGap = { start: string; end: string };

const iso = (ms: number) => new Date(ms).toISOString();

/**
 * Gaps of at least `minHours` between the busy intervals of `date` (lessons not cancelled, leaves),
 * within the opening hours, from the next half hour when the day is today. Empty for a past day.
 */
export function freeGaps(date: string, busy: ReadonlyArray<{ start: string; end: string }>, now: string, minHours = 1): DayGap[] {
  const weekday = weekdayOf(date);
  if (weekday === 0) return [];
  const [from, to] = weekday === 6 ? OPENING.saturday : OPENING.weekday;
  let cursor = parisDateTime(date, from).getTime();
  const close = parisDateTime(date, to).getTime();
  const nowMs = now ? Date.parse(now) : Number.NaN;
  if (!Number.isNaN(nowMs)) {
    if (nowMs >= close) return [];
    // Paris is a whole number of hours from UTC: half hours line up.
    if (nowMs > cursor) cursor = Math.ceil(nowMs / HALF_HOUR_MS) * HALF_HOUR_MS;
  }
  const intervals = busy
    .map((b) => [Date.parse(b.start), Date.parse(b.end)] as const)
    .filter(([s, e]) => !Number.isNaN(s) && !Number.isNaN(e) && e > cursor && s < close)
    .sort((a, b) => a[0] - b[0]);
  const gaps: DayGap[] = [];
  for (const [s, e] of intervals) {
    if (s - cursor >= minHours * HOUR_MS) gaps.push({ start: iso(cursor), end: iso(s) });
    cursor = Math.max(cursor, e);
  }
  if (close - cursor >= minHours * HOUR_MS) gaps.push({ start: iso(cursor), end: iso(close) });
  return gaps;
}

/** « 2 h de conduite », « 1,5 h de conduite ». */
export const drivingLabel = (hours: number) => `${formatHours(hours)} de conduite`;

/** « 1 action », « 3 actions ». */
export const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;
