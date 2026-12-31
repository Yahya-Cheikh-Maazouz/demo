import Link from "next/link";
import { ArrowLeft, ArrowRight, CalendarDays, CarFront, MapPin, UserRound } from "lucide-react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ButtonLink } from "@/components/ui/button";
import { dayKey, formatDateLong, formatHours, formatTimeRange, formatWeekdayShort } from "@/lib/format";
import { parisMinutes } from "@/lib/paris-time";
import type { PersonalCalendarEvent } from "@/lib/types";
import { LESSON_STATUS_META, LESSON_TYPE_META } from "./lesson-meta";
import { CATEGORY_STYLE } from "./agenda/motif-meta";
import { agendaDays, isCurrentPeriod, noonOf, periodLabel, shiftedDate, type AgendaQuery } from "./agenda/agenda-range";

type Params = Record<string, string | string[] | undefined>;
type PersonalCalendarProps = {
  title: string;
  audience: "student" | "instructor";
  href: string;
  query: AgendaQuery;
  todayKey: string;
  events: PersonalCalendarEvent[];
  searchParams: Params;
  viewKey?: string;
  dateKey?: string;
};

const HOUR_PX = 64;
const OPENING_START = 8 * 60;
const OPENING_END = 20 * 60;
const LEGEND_ORDER = ["conduite", "evaluation", "code", "examen", "examen_blanc", "rdv_pedagogique", "administration", "indisponibilite"] as const;

function hrefFor(props: PersonalCalendarProps, next: Partial<Pick<AgendaQuery, "view" | "date">>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(props.searchParams)) {
    if (key === (props.viewKey ?? "vue") || key === (props.dateKey ?? "date")) continue;
    if (typeof value === "string") params.set(key, value);
    else if (Array.isArray(value)) for (const item of value) params.append(key, item);
  }
  params.set(props.viewKey ?? "vue", next.view ?? props.query.view);
  params.set(props.dateKey ?? "date", next.date ?? props.query.date);
  return `${props.href}?${params.toString()}`;
}

function eventLabel(event: PersonalCalendarEvent) {
  if (event.kind === "indisponibilite") return "Indisponibilité";
  if (event.kind === "cours_code") return "Code de la route";
  return LESSON_TYPE_META[event.kind].label;
}

function eventStyle(event: PersonalCalendarEvent) {
  const category = event.kind === "cours_code" ? "code" : event.kind;
  return category === "indisponibilite" || category in CATEGORY_STYLE
    ? CATEGORY_STYLE[category as keyof typeof CATEGORY_STYLE]
    : CATEGORY_STYLE.conduite;
}

function eventRange(event: PersonalCalendarEvent, day: string) {
  const startDay = dayKey(event.start);
  const endDay = dayKey(event.end);
  if (endDay < day || startDay > day) return null;
  const start = startDay < day ? 0 : parisMinutes(event.start);
  const end = endDay > day ? 24 * 60 : parisMinutes(event.end);
  return end > start ? [start, end] as const : null;
}

type PositionedEvent = { event: PersonalCalendarEvent; start: number; end: number; lane: number; lanes: number };

function positionEvents(events: PersonalCalendarEvent[], day: string): PositionedEvent[] {
  const spans = events.flatMap((event) => {
    const range = eventRange(event, day);
    return range ? [{ event, start: range[0], end: range[1] }] : [];
  }).sort((a, b) => a.start - b.start || b.end - a.end || a.event.id.localeCompare(b.event.id));
  const result: PositionedEvent[] = [];
  let cluster: typeof spans = [];
  let clusterEnd = -1;
  const placeCluster = () => {
    if (cluster.length === 0) return;
    const laneEnds: number[] = [];
    const placed = cluster.map((span) => {
      let lane = laneEnds.findIndex((end) => end <= span.start);
      if (lane < 0) lane = laneEnds.length;
      laneEnds[lane] = span.end;
      return { ...span, lane };
    });
    for (const span of placed) result.push({ ...span, lanes: laneEnds.length });
    cluster = [];
    clusterEnd = -1;
  };
  for (const span of spans) {
    if (cluster.length > 0 && span.start >= clusterEnd) placeCluster();
    cluster.push(span);
    clusterEnd = Math.max(clusterEnd, span.end);
  }
  placeCluster();
  return result;
}

function displayedRange(events: PersonalCalendarEvent[], days: string[]) {
  let start = OPENING_START;
  let end = OPENING_END;
  for (const day of days) {
    for (const event of events) {
      const span = eventRange(event, day);
      if (!span) continue;
      start = Math.min(start, span[0]);
      end = Math.max(end, span[1]);
    }
  }
  return { start: Math.floor(start / 60) * 60, end: Math.ceil(end / 60) * 60 };
}

function EventCard({ event, audience, compact = false }: { event: PersonalCalendarEvent; audience: PersonalCalendarProps["audience"]; compact?: boolean }) {
  const style = eventStyle(event);
  const Icon = style.icon;
  const status = event.statusLabel ?? (event.status ? LESSON_STATUS_META[event.status].label : null);
  const heading = audience === "instructor" && event.studentName ? event.studentName : eventLabel(event);
  const title = [heading, formatTimeRange(event.start, event.end), status].filter(Boolean).join(" · ");
  const content = (
    <>
      <div className="flex min-w-0 items-center gap-1.5">
        <Icon className={`size-3.5 shrink-0 ${style.text}`} aria-hidden />
        <span className="truncate text-xs font-bold text-ink">{heading}</span>
      </div>
      <p className="mt-0.5 truncate text-[11px] font-semibold text-ink-muted">
        {formatTimeRange(event.start, event.end)}{compact ? status && ` · ${status}` : ` · ${eventLabel(event)}`}
      </p>
      {!compact && (event.instructorName || event.vehicleLabel || event.meetingPoint || event.instructions || status) && (
        <div className="mt-1 space-y-0.5 border-t border-current/10 pt-1 text-[10px] leading-tight text-ink-muted">
          {/* First: a narrow or short card cuts its last lines. */}
          {status && <p className="inline-flex rounded-full bg-surface/75 px-1.5 py-0.5 font-bold">{status}</p>}
          {audience === "student" && event.instructorName && <p className="flex items-center gap-1"><UserRound className="size-3 shrink-0" aria-hidden />{event.instructorName}</p>}
          {event.vehicleLabel && <p className="flex items-center gap-1"><CarFront className="size-3 shrink-0" aria-hidden />{event.vehicleLabel}</p>}
          {event.meetingPoint && <p className="flex items-center gap-1"><MapPin className="size-3 shrink-0" aria-hidden />{event.meetingPoint}</p>}
          {event.instructions && <p className="truncate">{event.instructions}</p>}
        </div>
      )}
    </>
  );
  const className = `block min-w-0 rounded-lg border border-l-4 ${style.card} ${compact ? "px-1.5 py-1" : "h-full overflow-hidden px-2 py-1.5"}`;
  // Only a lesson has a sheet to open.
  return audience === "instructor" && event.kind !== "indisponibilite" && event.kind !== "cours_code" ? (
    <Link href={`/moniteur/lecons/${encodeURIComponent(event.id)}`} title={title} className={`${className} transition-shadow hover:shadow-card focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-brand`}>
      {content}
    </Link>
  ) : (
    <div title={title} className={className}>{content}</div>
  );
}

function MonthGrid({ props, days, byDay }: { props: PersonalCalendarProps; days: string[]; byDay: Map<string, PersonalCalendarEvent[]> }) {
  return (
    <div className="border-t border-line pt-3">
      <div className="grid grid-cols-7 border-l border-t border-line">
        {["Lun.", "Mar.", "Mer.", "Jeu.", "Ven.", "Sam.", "Dim."].map((label) => <div key={label} className="border-b border-r border-line bg-subtle py-2 text-center text-[11px] font-bold text-ink-muted">{label}</div>)}
        {days.map((day) => {
          const dayEvents = byDay.get(day) ?? [];
          const inMonth = day.startsWith(props.query.date.slice(0, 7));
          const today = day === props.todayKey;
          return <div key={day} className={`min-h-28 border-b border-r border-line p-1.5 max-md:min-h-16 max-md:p-1 max-md:text-center ${inMonth ? "bg-surface" : "bg-subtle/70"}`}>
            <Link href={hrefFor(props, { view: "jour", date: day })} aria-current={today ? "date" : undefined} className={`inline-flex size-7 items-center justify-center rounded-lg text-xs font-bold tabular-nums ${today ? "bg-brand text-on-brand" : inMonth ? "text-ink hover:bg-subtle" : "text-ink-subtle hover:bg-subtle"}`}>{Number(day.slice(8))}</Link>
            {/* A phone has no room for the cards: how many, and the day opens on a tap. */}
            {dayEvents.length > 0 && <p className="mx-auto w-fit rounded-full bg-brand-soft px-1.5 text-[11px] font-bold text-brand tabular-nums md:hidden">{dayEvents.length}<span className="sr-only"> rendez-vous</span></p>}
            <div className="mt-1 space-y-1 max-md:hidden">{dayEvents.slice(0, 4).map((event) => <EventCard key={event.id} event={event} audience={props.audience} compact />)}{dayEvents.length > 4 && <p className="px-1 text-[10px] font-semibold text-ink-muted">+{dayEvents.length - 4} rendez-vous</p>}</div>
          </div>;
        })}
      </div>
    </div>
  );
}

/** A phone shows the week as a list, the days one under the other: seven columns would leave the screen. */
function DayList({ props, days }: { props: PersonalCalendarProps; days: string[] }) {
  return (
    <ol className="space-y-3 p-3 md:hidden">
      {days.map((day) => {
        const events = props.events.filter((event) => eventRange(event, day));
        return events.length > 0 && (
          <li key={day}>
            <h3 className="mb-1.5 text-sm font-bold text-ink first-letter:uppercase">{formatDateLong(noonOf(day))}{day === props.todayKey && <span className="ml-2 rounded-full bg-brand px-2 py-0.5 text-xs text-on-brand">Aujourd&apos;hui</span>}</h3>
            <ul className="space-y-1.5">{events.map((event) => <li key={event.id}><EventCard event={event} audience={props.audience} /></li>)}</ul>
          </li>
        );
      })}
    </ol>
  );
}

function TimeGrid({ props, days }: { props: PersonalCalendarProps; days: string[] }) {
  const range = displayedRange(props.events, days);
  const height = ((range.end - range.start) / 60) * HOUR_PX;
  const toPx = (minutes: number) => ((Math.min(Math.max(minutes, range.start), range.end) - range.start) / 60) * HOUR_PX;
  const hours = Array.from({ length: (range.end - range.start) / 60 + 1 }, (_, index) => range.start + index * 60);
  const halfHours = Array.from({ length: (range.end - range.start) / 30 }, (_, index) => range.start + index * 30);
  // The whole week fits from 768 px.
  const minimumColumn = props.query.view === "jour" ? "12rem" : "5.75rem";
  const minimumWidth = 64 + days.length * (props.query.view === "jour" ? 192 : 92);
  const gridStyle = { gridTemplateColumns: `4rem repeat(${days.length}, minmax(${minimumColumn}, 1fr))`, minWidth: `${minimumWidth}px` };
  return (
    <div role="region" aria-label="Grille horaire, heure de Paris" className={`overflow-x-auto rounded-xl border border-line bg-surface ${props.query.view === "semaine" ? "max-md:hidden" : ""}`}>
      <div className="grid" style={gridStyle}>
        <div className="sticky left-0 z-20 bg-surface" />
        {days.map((day) => <div key={day} className={`border-b border-l border-line px-2 py-2 text-center ${day === props.todayKey ? "bg-brand-soft/45" : "bg-surface"}`}>
          <Link href={hrefFor(props, { view: "jour", date: day })} aria-current={day === props.todayKey ? "date" : undefined} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 hover:bg-subtle">
            <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">{formatWeekdayShort(noonOf(day))}</span>
            <span className={`text-base font-extrabold tabular-nums ${day === props.todayKey ? "rounded-full bg-brand px-2 py-0.5 text-on-brand" : "text-ink"}`}>{Number(day.slice(8))}</span>
          </Link>
        </div>)}
      </div>
      <div className="relative grid" style={{ ...gridStyle, height }}>
          <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 left-16 z-0">
            {halfHours.map((minutes) => <div key={minutes} className={`absolute inset-x-0 border-t ${minutes % 60 === 0 ? "border-line" : "border-dashed border-line/80"}`} style={{ top: toPx(minutes) }} />)}
          </div>
          <div aria-hidden className="sticky left-0 z-20 bg-surface" style={{ height }}>
            {hours.slice(0, -1).map((minutes, index) => <span key={minutes} className={`absolute right-2 text-[11px] font-semibold tabular-nums text-ink-subtle ${index === 0 ? "top-1" : "-translate-y-1/2"}`} style={index === 0 ? undefined : { top: toPx(minutes) }}>{`${String(Math.floor(minutes / 60)).padStart(2, "0")}:00`}</span>)}
          </div>
          {days.map((day) => <div key={day} role="group" aria-label={formatDateLong(noonOf(day))} className={`relative min-w-0 border-l border-line ${day === props.todayKey ? "bg-brand-soft/15" : "bg-surface"}`} style={{ height }}>
            {positionEvents(props.events, day).map(({ event, start, end, lane, lanes }) => {
              const top = toPx(start) + 2;
              const cardHeight = Math.max(toPx(end) - toPx(start) - 4, 40);
              return <div key={event.id} className="absolute z-10 px-0.5" style={{ top, height: cardHeight, left: `${(lane / lanes) * 100}%`, width: `${100 / lanes}%` }}><EventCard event={event} audience={props.audience} compact={cardHeight < 84} /></div>;
            })}
          </div>)}
      </div>
    </div>
  );
}

/** Read-only personal agenda using the staff planning's week grid, period controls and motif colors. */
export function PersonalCalendar(props: PersonalCalendarProps) {
  const days = agendaDays(props.query);
  const byDay = new Map<string, PersonalCalendarEvent[]>();
  for (const event of props.events) {
    const day = dayKey(event.start);
    byDay.set(day, [...(byDay.get(day) ?? []), event]);
  }
  const tabs = (["semaine", "jour", "mois"] as const).map((view) => ({ view, label: view === "semaine" ? "Semaine" : view === "jour" ? "Journée" : "Mois" }));
  const legend = LEGEND_ORDER.filter((category) => category !== "indisponibilite" || props.audience === "instructor");
  const activeEvents = props.events.filter((event) => event.kind === "indisponibilite" || event.status !== "annule");
  const appointments = activeEvents.filter((event) => event.kind !== "indisponibilite");
  const bookedHours = appointments.reduce((total, event) => total + (event.durationHours ?? 0), 0);
  const exams = activeEvents.filter((event) => event.kind === "examen" || event.kind === "examen_blanc").length;
  const extraLabel = props.audience === "instructor" ? "Indisponibilités" : "Cours de code";
  const extraCount = activeEvents.filter((event) => event.kind === (props.audience === "instructor" ? "indisponibilite" : "cours_code")).length;

  return (
    <Card role="region" aria-label={props.title} className="min-w-0 overflow-hidden p-0 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2.5 sm:px-4">
        <div className="inline-flex flex-wrap rounded-xl border border-line bg-surface p-0.5">
          {tabs.map((tab) => <Link key={tab.view} href={hrefFor(props, { view: tab.view })} aria-current={props.query.view === tab.view ? "page" : undefined} className={`rounded-lg px-3 py-2 text-xs font-bold ${props.query.view === tab.view ? "bg-brand-soft text-brand" : "text-ink-muted hover:bg-subtle hover:text-ink"}`}>{tab.label}</Link>)}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[["Rendez-vous", String(appointments.length)], ["Heures", formatHours(bookedHours)], ["Examens", String(exams)], [extraLabel, String(extraCount)]].map(([label, value]) => <div key={label} className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] text-ink-muted"><span className="font-semibold">{label}</span><strong className="ml-1.5 text-sm text-ink">{value}</strong></div>)}
        </div>
        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-line bg-surface p-1">
          <ButtonLink href={hrefFor(props, { view: props.query.view, date: props.todayKey })} variant="secondary" className="min-h-9 px-3 text-xs">Aujourd&apos;hui</ButtonLink>
          <ButtonLink href={hrefFor(props, { date: shiftedDate(props.query, -1) })} variant="ghost" className="min-h-9 px-2" aria-label="Période précédente"><ArrowLeft className="size-4" aria-hidden /></ButtonLink>
          <ButtonLink href={hrefFor(props, { date: shiftedDate(props.query, 1) })} variant="ghost" className="min-h-9 px-2" aria-label="Période suivante"><ArrowRight className="size-4" aria-hidden /></ButtonLink>
          <span className="min-w-0 px-2 text-sm font-extrabold text-ink max-sm:basis-full max-sm:py-1 sm:min-w-56">{periodLabel(props.query)}</span>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-3 py-2.5 sm:px-4" aria-label="Légende des rendez-vous">
        {legend.map((category) => {
          const style = CATEGORY_STYLE[category];
          const Icon = style.icon;
          return <span key={category} className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted"><Icon className={`size-4 ${style.text}`} aria-hidden />{style.label}</span>;
        })}
      </div>
      {props.events.length === 0 ? <EmptyState className="m-3 border border-line" icon={CalendarDays} title="Aucun rendez-vous sur cette période" description="Vos rendez-vous apparaîtront ici." /> : props.query.view === "mois" ? <MonthGrid props={props} days={days} byDay={byDay} /> : <>{props.query.view === "semaine" && <DayList props={props} days={days} />}<TimeGrid props={props} days={days} /></>}
      {isCurrentPeriod(props.query, props.todayKey) && <p className="sr-only" role="status">Planning de la période actuelle.</p>}
    </Card>
  );
}
