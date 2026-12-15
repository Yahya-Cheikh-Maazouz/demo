import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatHours, formatMonthYear } from "@/lib/format";
import { addDays, mondayOf } from "@/lib/paris-time";
import type { BookingDayState, BookingMonth } from "@/lib/types";
import { planningHref, type PlanningQuery } from "../booking-query";
import { dayLabel, noon } from "./booking-format";

/** Id of the slots area: the day links land there (see RevealOnChange). */
export const SLOTS_ANCHOR = "creneaux";

const WEEKDAYS = [
  { short: "Lun.", long: "lundi" },
  { short: "Mar.", long: "mardi" },
  { short: "Mer.", long: "mercredi" },
  { short: "Jeu.", long: "jeudi" },
  { short: "Ven.", long: "vendredi" },
  { short: "Sam.", long: "samedi" },
  { short: "Dim.", long: "dimanche" },
];

/** Why a day of the month cannot be chosen, for screen readers (the grey says it visually). */
const CLOSED_REASON: Record<Exclude<BookingDayState, "libre" | "complet">, string> = {
  passe: "plus réservable",
  ferme: "auto-école fermée",
  hors_periode: "pas encore ouvert à la réservation",
};

/** "2026-11" → "2026-12" (or "2026-10" with -1). */
function shiftMonth(month: string, delta: 1 | -1): string {
  return (delta === 1 ? addDays(`${month}-01`, 31) : addDays(`${month}-01`, -1)).slice(0, 7);
}

type Cell = { date: string; inMonth: false } | { date: string; inMonth: true; state: BookingDayState; freeCount: number };

/** Monday-first weeks covering the month, with the leading and trailing days of the next/previous months. */
function weeksOf(days: BookingMonth["days"]): Cell[][] {
  const cells: Cell[] = [];
  const first = days[0]?.date;
  const last = days[days.length - 1]?.date;
  if (!first || !last) return [];
  for (let date = mondayOf(first); date < first; date = addDays(date, 1)) cells.push({ date, inMonth: false });
  for (const day of days) cells.push({ date: day.date, inMonth: true, state: day.state, freeCount: day.freeCount });
  for (let date = addDays(last, 1); cells.length % 7 !== 0; date = addDays(date, 1)) cells.push({ date, inMonth: false });
  const weeks: Cell[][] = [];
  for (let index = 0; index < cells.length; index += 7) weeks.push(cells.slice(index, index + 7));
  return weeks;
}

function MonthArrow({ href, direction, month }: { href: string | null; direction: "previous" | "next"; month: string }) {
  const Icon = direction === "previous" ? ChevronLeft : ChevronRight;
  const classes = "flex size-10 shrink-0 items-center justify-center rounded-xl border border-line bg-surface";
  if (!href) {
    return (
      <span className={cn(classes, "text-ink-subtle/40")} aria-hidden>
        <Icon className="size-5" />
      </span>
    );
  }
  return (
    <Link
      href={href}
      scroll={false}
      aria-label={`${direction === "previous" ? "Mois précédent" : "Mois suivant"} : ${formatMonthYear(noon(`${month}-01`)).toLowerCase()}`}
      className={cn(classes, "text-ink transition-colors hover:bg-subtle")}
    >
      <Icon className="size-5" aria-hidden />
    </Link>
  );
}

/**
 * Month calendar of section 1 (client's mockup): Monday-first grid, the days of the previous and
 * next months greyed, ‹ › limited to the bookable window. Days with free slots carry a green dot
 * and are links (as are full open days, which show why nothing is free); past days, closed days
 * and days after the window are greyed and inert. The selected day is a filled brand circle.
 */
export function MonthCalendar({ booking, query }: { booking: BookingMonth; query: PlanningQuery }) {
  const { month, firstMonth, lastMonth, selectedDate, instructor } = booking;
  const previous = month > firstMonth ? shiftMonth(month, -1) : null;
  const next = month < lastMonth ? shiftMonth(month, 1) : null;
  const title = formatMonthYear(noon(`${month}-01`));

  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-3">
        <MonthArrow href={previous && planningHref(query, { month: previous, date: null })} direction="previous" month={previous ?? month} />
        <p className="text-base font-bold text-ink" aria-live="polite">
          {title}
        </p>
        <MonthArrow href={next && planningHref(query, { month: next, date: null })} direction="next" month={next ?? month} />
      </div>

      <table className="mt-3 w-full table-fixed border-collapse">
        <caption className="sr-only">
          {title} : jours où {instructor.firstName} {instructor.lastName} a des créneaux libres. Choisissez un jour pour voir ses
          horaires.
        </caption>
        <thead>
          <tr>
            {WEEKDAYS.map((weekday) => (
              <th key={weekday.short} scope="col" className="pb-2 text-center text-[11px] font-bold tracking-[0.08em] text-ink-subtle uppercase">
                <span aria-hidden>{weekday.short}</span>
                <span className="sr-only">{weekday.long}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeksOf(booking.days).map((week) => (
            <tr key={week[0].date}>
              {week.map((cell) => (
                <td key={cell.date} className="px-0 py-0.5 text-center sm:p-1">
                  <DayCell cell={cell} selected={cell.date === selectedDate} query={query} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
        <span className="flex items-center gap-2">
          <span aria-hidden className="size-2 shrink-0 rounded-full bg-success" />
          Jours avec des créneaux disponibles
        </span>
        <span>Réservation au moins {formatHours(booking.rules.minNoticeHours)} à l&apos;avance</span>
      </p>
    </div>
  );
}

const CIRCLE =
  "relative mx-auto flex size-9 flex-col items-center justify-center rounded-full text-sm tabular-nums min-[380px]:size-10 sm:size-11 lg:size-9";

function DayCell({ cell, selected, query }: { cell: Cell; selected: boolean; query: PlanningQuery }) {
  const number = Number(cell.date.slice(8));
  if (!cell.inMonth) {
    return (
      <span aria-hidden className={cn(CIRCLE, "text-ink-subtle/40")}>
        {number}
      </span>
    );
  }
  const label = dayLabel(cell.date);
  if (cell.state !== "libre" && cell.state !== "complet") {
    return (
      <span className={cn(CIRCLE, "text-ink-subtle/50")}>
        <span aria-hidden>{number}</span>
        <span className="sr-only">
          {label}, {CLOSED_REASON[cell.state]}
        </span>
      </span>
    );
  }
  const free = cell.state === "libre";
  const name = free
    ? `${label}, ${cell.freeCount} ${cell.freeCount > 1 ? "créneaux disponibles" : "créneau disponible"}`
    : `${label}, complet`;
  return (
    <Link
      href={planningHref(query, { month: null, date: cell.date }, SLOTS_ANCHOR)}
      scroll={false}
      aria-label={name}
      aria-current={selected ? "date" : undefined}
      className={cn(
        CIRCLE,
        "transition-colors",
        selected
          ? "bg-brand font-bold text-on-brand shadow-sm"
          : free
            ? "font-bold text-ink hover:bg-brand-soft"
            : "font-medium text-ink-muted hover:bg-subtle",
      )}
    >
      <span aria-hidden>{number}</span>
      {free && (
        <span aria-hidden className={cn("absolute bottom-1 size-1.5 rounded-full", selected ? "bg-on-brand" : "bg-success")} />
      )}
    </Link>
  );
}
