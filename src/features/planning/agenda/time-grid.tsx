"use client";

import { useEffect, useRef, useState, type DragEvent, type ReactNode, type UIEvent } from "react";
import { BookOpen, Plus } from "lucide-react";
import { cn } from "@/lib/cn";
import { dayKey } from "@/lib/format";
import { parisMinutes } from "@/lib/paris-time";
import type { PlanningCodeSession, PlanningLesson, PlanningUnavailability } from "@/lib/types";
import { hhmm } from "./agenda-range";
import { ClusterCard, densityFor, LessonCard } from "./lesson-card";
import { HATCH_STYLE } from "./motif-meta";
import { UnavailabilityBlock, type UnavailabilityLines } from "./unavailability-card";

/**
 * Height of one hour (A04), kept as short as the cards allow. A 1-hour card holds student, time and
 * motif on one line, then initials and status on one row; a half-hour stays a 32 px target.
 */
export const HOUR_PX = 64;
/** « Vue globale »: the smallest hour that still holds a one-line card; below it the page scrolls. */
const MIN_FIT_HOUR_PX = 32;
const SNAP_MINUTES = 30;
const DAY_MINUTES = 24 * 60;

export function isFreeHalfHour(column: GridColumn, minutes: number, opening: MinuteRange): boolean {
  const occupied = column.occupancy ?? column;
  const overlaps = (start: number, end: number) => start < minutes + SNAP_MINUTES && end > minutes;
  return !occupied.lessons.some((lesson) => {
    if (lesson.status === "annule" || lesson.status === "a_replanifier") return false;
    return overlaps(...lessonMinutes(lesson, column.dayKey));
  }) && !occupied.unavailabilities.some((block) => {
    const span = unavailabilityMinutes(block, opening);
    return span !== null && overlaps(...span);
  }) && !occupied.codeSessions.some((session) => overlaps(parisMinutes(session.start), parisMinutes(session.end)));
}

/** Grid hours, minutes after midnight in Paris. */
export type MinuteRange = { start: number; end: number };

export type GridTarget = { dayKey: string; minutes: number; instructorId?: string | null };

export type GridColumn = {
  key: string;
  dayKey: string;
  /**
   * Day view: the column's instructor (null: « En salle »), used to create and to drop. Week view:
   * undefined (a drop keeps the lesson's instructor, a creation uses the instructor filter).
   */
  instructorId?: string | null;
  header: ReactNode;
  /** Accessible name of the column (« Mardi 1 décembre », « Sophie Laurent »). */
  label: string;
  /**
   * The column header (day view: one instructor, « En salle ») or the instructor filter (week view
   * with one instructor) already names the instructor of its lessons: compact cards drop it.
   */
  namesInstructor: boolean;
  isToday: boolean;
  lessons: PlanningLesson[];
  occupancy?: { lessons: PlanningLesson[]; unavailabilities: PlanningUnavailability[]; codeSessions: PlanningCodeSession[] };
  unavailabilities: PlanningUnavailability[];
  codeSessions: PlanningCodeSession[];
  /** Whether a dragged lesson may be dropped here (instructor columns refuse « En Salle » lessons and the reverse). */
  accepts: (lesson: PlanningLesson) => boolean;
};

type TimeGridProps = {
  columns: GridColumn[];
  range: MinuteRange;
  /** Opening range of the school (an all-day unavailability shows it: « 08:00–20:00 »). */
  defaultRange: MinuteRange;
  now: string;
  /** Week view with « Tous les moniteurs »: overlapping lessons of a day merge into « N RDV » blocks (F-9). */
  mergeOverlaps: boolean;
  /** Narrow columns (week view): an unavailability that a lesson overlaps becomes a side band. */
  blockBands: boolean;
  minColumnWidth: string;
  highlightId: string | null;
  selectedId: string | null;
  canCreate: boolean;
  showFreeSlots: boolean;
  /** « Vue globale »: the hour shrinks so the whole range fits the screen; short cards drop to one line (details in the tooltip and the sheet). */
  fit: boolean;
  isMovable: (lesson: PlanningLesson) => boolean;
  describeUnavailability: (occurrence: PlanningUnavailability) => UnavailabilityLines;
  onSelectLesson: (lessonId: string) => void;
  onOpenDay: (dayKey: string) => void;
  onSelectUnavailability: (occurrence: PlanningUnavailability) => void;
  onCreateAt: (target: GridTarget) => void;
  onMove: (lesson: PlanningLesson, target: GridTarget) => void;
  onResize: (lesson: PlanningLesson, durationMinutes: number) => void;
};

// ---------------------------------------------------------------------------
// Geometry (pure)

/** Start and end of a lesson on `day`, minutes (a lesson running past midnight stops at 24:00). */
export function lessonMinutes(lesson: Pick<PlanningLesson, "start" | "end">, day: string): [number, number] {
  const start = dayKey(lesson.start) < day ? 0 : parisMinutes(lesson.start);
  const end = dayKey(lesson.end) > day ? DAY_MINUTES : parisMinutes(lesson.end);
  return [start, Math.max(end, start + 15)];
}

/**
 * Displayed range of an unavailability occurrence (cut per Paris day by the API): a whole day shows
 * the opening range (V-13), and a bound at midnight (a period that goes on the day before or after)
 * stops at the opening bound instead of stretching the grid to 00:00 or 24:00.
 */
export function unavailabilityMinutes(occurrence: PlanningUnavailability, opening: MinuteRange): [number, number] | null {
  if (occurrence.allDay) return [opening.start, opening.end];
  const day = dayKey(occurrence.start);
  const rawStart = parisMinutes(occurrence.start);
  const rawEnd = dayKey(occurrence.end) > day ? DAY_MINUTES : parisMinutes(occurrence.end);
  const start = rawStart === 0 ? Math.min(opening.start, rawEnd) : rawStart;
  const end = rawEnd === DAY_MINUTES ? Math.max(opening.end, start) : rawEnd;
  return end > start ? [start, end] : null;
}

/** 08:00 → 20:00 by default, extended (to whole hours) to any event outside it (A04). */
export function gridHourRange(
  opening: MinuteRange,
  lessons: Array<{ lesson: PlanningLesson; day: string }>,
  unavailabilities: PlanningUnavailability[],
): MinuteRange {
  let start = opening.start;
  let end = opening.end;
  for (const { lesson, day } of lessons) {
    const [s, e] = lessonMinutes(lesson, day);
    start = Math.min(start, s);
    end = Math.max(end, e);
  }
  for (const u of unavailabilities) {
    const m = unavailabilityMinutes(u, opening);
    if (!m) continue;
    start = Math.min(start, m[0]);
    end = Math.max(end, m[1]);
  }
  return { start: Math.floor(start / 60) * 60, end: Math.min(DAY_MINUTES, Math.ceil(end / 60) * 60) };
}

/** `rank` breaks ties between spans of the same range: the lower one takes the left lane. */
type Span = { id: string; start: number; end: number; rank?: number };

/** Chains of overlapping spans (end = start does not overlap). */
function clustersOf<T extends Span>(spans: T[]): T[][] {
  const sorted = [...spans].sort(
    (a, b) => a.start - b.start || b.end - a.end || (a.rank ?? 0) - (b.rank ?? 0) || a.id.localeCompare(b.id),
  );
  const clusters: T[][] = [];
  let current: T[] = [];
  let currentEnd = -1;
  for (const span of sorted) {
    if (current.length > 0 && span.start >= currentEnd) {
      clusters.push(current);
      current = [];
      currentEnd = -1;
    }
    current.push(span);
    currentEnd = Math.max(currentEnd, span.end);
  }
  if (current.length > 0) clusters.push(current);
  return clusters;
}

type LessonSpan = Span & { lesson: PlanningLesson };

/**
 * What a column draws over its half-hours: a lesson, overlapping lessons merged into one « N RDV »
 * card (week view, all instructors), or an unavailability. They share one lane layout, so a lesson
 * that overlaps a block sits beside it instead of hiding its motif (I02), and they are rendered in
 * time order, so the keyboard reads a column from top to bottom (U05).
 */
type GridItem = Span &
  (
    | { kind: "lesson"; span: LessonSpan }
    | { kind: "cluster"; spans: LessonSpan[] }
    | { kind: "block"; occurrence: PlanningUnavailability }
  );

/** Unavailabilities take the left lane when they cover the same range as a lesson. */
const BLOCK_RANK = 0;
const LESSON_RANK = 1;

/** Width of the side band of an unavailability that a lesson overlaps in a narrow (week) column. */
const BAND_PX = 30;
/** Space kept on each side of a card in its lane. */
const GUTTER_PX = 3;

/**
 * Where an item sits in its column. `lanes`: how many full lanes share its range (a lesson gets the
 * 30-minute variant beyond 2). `band`: an unavailability drawn as a narrow side band.
 */
type Placement = { left: string; width: string; lanes: number; band: boolean };

/**
 * Side-by-side lanes inside each chain of overlapping items. Equal lanes by default (day view: wide
 * columns, a block keeps its card beside the lessons). With `bands` (week view: narrow columns), a
 * lane holding only unavailabilities next to lessons shrinks to a side band (lock and motif written
 * vertically), so the lesson cards keep a readable width. With `shared` (« Tous les moniteurs »), an
 * instructor's or vehicle's unavailability is always a band: a hatched column would read « agence
 * fermée » (client's review); only an agency closure still covers the column.
 */
function placeItems(items: GridItem[], bands: boolean, shared: boolean): Map<string, Placement> {
  const result = new Map<string, Placement>();
  for (const cluster of clustersOf(items)) {
    const laneEnds: number[] = [];
    const laneItems: GridItem[][] = [];
    const laneOf = new Map<string, number>();
    for (const item of cluster) {
      let index = laneEnds.findIndex((end) => end <= item.start);
      if (index === -1) {
        index = laneEnds.length;
        laneEnds.push(item.end);
        laneItems.push([]);
      } else {
        laneEnds[index] = item.end;
      }
      laneItems[index].push(item);
      laneOf.set(item.id, index);
    }
    const hasLessons = cluster.some((item) => item.kind !== "block");
    const isBand = laneItems.map(
      (list) =>
        bands && list.every((item) => item.kind === "block" && (hasLessons || (shared && item.occurrence.resource !== "agence"))),
    );
    const bandCount = isBand.filter(Boolean).length;
    const fullCount = laneItems.length - bandCount;
    const rest = `(100% - ${bandCount * BAND_PX}px)`;
    for (const item of cluster) {
      const lane = laneOf.get(item.id)!;
      const bandsBefore = isBand.slice(0, lane).filter(Boolean).length;
      const fullBefore = lane - bandsBefore;
      const share = fullCount > 0 ? ` + ${rest} * ${fullBefore} / ${fullCount}` : "";
      const left = `calc(${bandsBefore * BAND_PX}px${share} + ${GUTTER_PX}px)`;
      const width = isBand[lane] ? `${BAND_PX - 2 * GUTTER_PX}px` : `calc(${rest} / ${fullCount} - ${2 * GUTTER_PX}px)`;
      result.set(item.id, { left, width, lanes: fullCount, band: isBand[lane] });
    }
  }
  return result;
}

function columnItems(column: GridColumn, opening: MinuteRange, mergeOverlaps: boolean): GridItem[] {
  const lessonSpans: LessonSpan[] = column.lessons.map((lesson) => {
    const [start, end] = lessonMinutes(lesson, column.dayKey);
    return { id: lesson.id, start, end, lesson };
  });
  const groups = mergeOverlaps ? clustersOf(lessonSpans) : lessonSpans.map((span) => [span]);
  const lessons = groups.map((group): GridItem => {
    if (group.length === 1) return { kind: "lesson", id: `rdv:${group[0].id}`, start: group[0].start, end: group[0].end, rank: LESSON_RANK, span: group[0] };
    return {
      kind: "cluster",
      id: `rdv:${group.map((s) => s.id).join("+")}`,
      start: Math.min(...group.map((s) => s.start)),
      end: Math.max(...group.map((s) => s.end)),
      rank: LESSON_RANK,
      spans: group,
    };
  });
  const blocks = column.unavailabilities.flatMap((occurrence): GridItem[] => {
    const m = unavailabilityMinutes(occurrence, opening);
    return m ? [{ kind: "block", id: `indispo:${occurrence.id}`, start: m[0], end: m[1], rank: BLOCK_RANK, occurrence }] : [];
  });
  return [...blocks, ...lessons];
}

// ---------------------------------------------------------------------------

/**
 * Hour grid of the week and day views (A04): Europe/Paris hours, solid full-hour lines, dashed
 * half-hours, days pinned to the top of the page (one vertical scroll), red « now » line. A click on a free half-hour
 * creates there (mouse shortcut; « + Nouveau RDV » is the keyboard way); a movable card can be
 * dragged to another half-hour, day or instructor column (the sheet's « Modifier le rendez-vous »
 * is the keyboard way).
 */
export function TimeGrid({
  columns,
  range,
  defaultRange,
  now,
  mergeOverlaps,
  blockBands,
  minColumnWidth,
  highlightId,
  selectedId,
  canCreate,
  showFreeSlots,
  fit,
  isMovable,
  describeUnavailability,
  onSelectLesson,
  onOpenDay,
  onSelectUnavailability,
  onCreateAt,
  onMove,
  onResize,
}: TimeGridProps) {
  const dragging = useRef<{ lesson: PlanningLesson; duration: number; grabOffset: number; mode: "move" | "resize"; column: string } | null>(null);
  const [preview, setPreview] = useState<{ column: string; minutes: number; duration: number; valid: boolean } | null>(null);

  const rangeHours = (range.end - range.start) / 60;
  const bodyRef = useRef<HTMLDivElement>(null);
  const [fitHourPx, setFitHourPx] = useState<number | null>(null);
  useEffect(() => {
    if (!fit) return;
    // shortcut: measured on load and window resize only; a taller header (open « À replanifier ») scrolls a little until the next resize.
    const measure = () => {
      const top = (bodyRef.current?.getBoundingClientRect().top ?? 0) + window.scrollY;
      // Even, so every half-hour line lands on a whole pixel; 16 px for the page's bottom padding.
      const px = Math.floor((window.innerHeight - top - 16) / rangeHours / 2) * 2;
      setFitHourPx(Math.min(HOUR_PX, Math.max(MIN_FIT_HOUR_PX, px)));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [fit, rangeHours]);
  const hourPx = fit && fitHourPx ? fitHourPx : HOUR_PX;
  const halfPx = hourPx / 2;
  // A card never shorter than its one line, nor taller than its half-hour once the hour shrinks.
  const minCardPx = Math.min(34, halfPx - 2);

  const height = rangeHours * hourPx;
  const toPx = (minutes: number) => ((Math.min(Math.max(minutes, range.start), range.end) - range.start) / 60) * hourPx;
  const nowMinutes = parisMinutes(now);
  const nowMs = Date.parse(now);
  const nowDay = dayKey(now);
  const template = {
    gridTemplateColumns: `4rem repeat(${columns.length}, minmax(var(--planning-column-min, ${minColumnWidth}), 1fr))`,
    minWidth: `calc(4rem + ${columns.length} * var(--planning-column-min, ${minColumnWidth}))`,
  };
  const headerRef = useRef<HTMLDivElement>(null);
  const followScroll = (event: UIEvent<HTMLDivElement>) => {
    if (headerRef.current) headerRef.current.scrollLeft = event.currentTarget.scrollLeft;
  };
  const halfHours = Array.from({ length: (range.end - range.start) / 30 }, (_, i) => range.start + i * 30);
  const hours = Array.from({ length: (range.end - range.start) / 60 + 1 }, (_, i) => range.start + i * 60);

  const minutesAt = (event: DragEvent<HTMLElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return range.start + ((event.clientY - rect.top) / hourPx) * 60;
  };

  function dropMinutes(event: DragEvent<HTMLDivElement>): number | null {
    const drag = dragging.current;
    if (!drag) return null;
    const raw = drag.mode === "resize" ? minutesAt(event) : minutesAt(event) - drag.grabOffset;
    const minutes = Math.round(raw / SNAP_MINUTES) * SNAP_MINUTES;
    if (drag.mode === "resize") return Math.min(Math.max(minutes, parisMinutes(drag.lesson.start) + SNAP_MINUTES), range.end);
    return Math.min(Math.max(minutes, range.start), range.end - drag.duration);
  }

  return (
    <div
      role="region"
      aria-label="Grille horaire (heure de Paris)"
      className="relative overflow-clip print:[--planning-column-min:0rem] rounded-2xl border border-line bg-surface shadow-card md:rounded-t-none"
    >
      {/* One vertical scroll, the page's (client's review): the days stay pinned under the top of the
          screen (under the phone bar below lg, under the pinned legend from lg); they follow the body's horizontal scroll. Empty corner
          over the hours: one time zone, the region's name says Paris. */}
      <div
        ref={headerRef}
        className="sticky top-(--staff-bar-height) z-30 overflow-hidden border-b border-line bg-surface lg:top-[calc(var(--staff-bar-height)+var(--planning-sticky-gap,var(--planning-legend-height,2.25rem)))] print:static"
      >
        <div className="grid" style={template}>
          <div className="sticky left-0 z-10 bg-surface" />
          {columns.map((column) => (
            <div key={column.key} className={cn("min-w-0 border-l border-line", column.isToday && "bg-brand-soft/50")}>
              {column.header}
            </div>
          ))}
        </div>
      </div>

      {/* Horizontal scroll only (narrow screens, many instructors): the wheel scrolls the page. */}
      <div ref={bodyRef} onScroll={followScroll} className="overflow-x-auto overflow-y-hidden overscroll-x-contain">
        <div className="relative grid" style={template}>
          {/* Hour lines (solid) and half-hour lines (dashed), behind everything. */}
          <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 left-16">
            {halfHours.map((minutes) => (
              <div
                key={minutes}
                className={cn("absolute inset-x-0 border-t", minutes % 60 === 0 ? "border-line" : "border-dashed border-line/80")}
                style={{ top: toPx(minutes) }}
              />
            ))}
          </div>

          {/* Hours axis. */}
          <div aria-hidden className="sticky left-0 z-20 bg-surface" style={{ height }}>
            {hours.slice(0, -1).map((minutes, i) => (
              <span
                key={minutes}
                className={cn(
                  "absolute right-2 text-[11px] font-semibold text-ink-subtle tabular-nums",
                  i === 0 ? "top-1" : "-translate-y-1/2",
                )}
                style={i === 0 ? undefined : { top: toPx(minutes) }}
              >
                {hhmm(minutes)}
              </span>
            ))}
          </div>

          {columns.map((column) => {
            const items = columnItems(column, defaultRange, mergeOverlaps);
            const placements = placeItems(items, blockBands, mergeOverlaps);
            const placeOf = (item: GridItem): Placement =>
              placements.get(item.id) ?? { left: `${GUTTER_PX}px`, width: `calc(100% - ${2 * GUTTER_PX}px)`, lanes: 1, band: false };
            // DOM order = time order (an unavailability before the lessons of the same range): Tab reads the column from top to bottom.
            const ordered = [...items].sort((a, b) => a.start - b.start || (a.rank ?? 0) - (b.rank ?? 0) || b.end - a.end);
            const isNowColumn = column.dayKey === nowDay && nowMinutes >= range.start && nowMinutes <= range.end;

            return (
              <div
                key={column.key}
                role="group"
                aria-label={column.label}
                className={cn("relative min-w-0 border-l border-line", column.isToday && "bg-brand-soft/25")}
                style={{ height }}
                onDragOver={(event) => {
                  const drag = dragging.current;
                  const minutes = dropMinutes(event);
                  if (!drag || minutes === null) return;
                  const valid = column.accepts(drag.lesson) && (drag.mode === "move" || drag.column === column.key);
                  if (valid) {
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "move";
                  } else {
                    event.dataTransfer.dropEffect = "none";
                  }
                  setPreview({
                    column: column.key,
                    minutes: drag.mode === "resize" ? parisMinutes(drag.lesson.start) : minutes,
                    duration: drag.mode === "resize" ? minutes - parisMinutes(drag.lesson.start) : drag.duration,
                    valid,
                  });
                }}
                onDragLeave={(event) => {
                  if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
                  setPreview(null);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const drag = dragging.current;
                  const minutes = dropMinutes(event);
                  dragging.current = null;
                  setPreview(null);
                  if (!drag || minutes === null || !column.accepts(drag.lesson) || (drag.mode === "resize" && drag.column !== column.key)) return;
                  if (drag.mode === "resize") {
                    onResize(drag.lesson, Math.max(SNAP_MINUTES, minutes - parisMinutes(drag.lesson.start)));
                  } else {
                    onMove(drag.lesson, { dayKey: column.dayKey, minutes, instructorId: column.instructorId });
                  }
                }}
              >
                {/* Free half-hours: a click creates there (prefilled day, time and instructor column, V-4). */}
                {canCreate &&
                  halfHours.filter((minutes) => isFreeHalfHour(column, minutes, defaultRange)).map((minutes) => {
                    const future = column.dayKey > nowDay || (column.dayKey === nowDay && minutes >= nowMinutes);
                    // Include the cards' minimum rendered height, even when cancelled lessons no longer occupy the slot.
                    const underCard = ordered.some((item) => item.kind !== "block" &&
                      toPx(item.start) + 1 < toPx(minutes) + halfPx &&
                      toPx(item.start) + 1 + Math.max(toPx(item.end) - toPx(item.start) - 2, minCardPx) > toPx(minutes));
                    const markedFree = showFreeSlots && future && !underCard;
                    return (
                    <div
                      key={minutes}
                      aria-hidden
                      title={`Nouveau RDV à ${hhmm(minutes)}`}
                      onClick={() => onCreateAt({ dayKey: column.dayKey, minutes, instructorId: column.instructorId })}
                      className={cn("group/slot absolute inset-x-0 z-0 flex cursor-cell items-start justify-end px-1.5 pt-0.5 transition-colors hover:bg-brand-soft/70", markedFree && "bg-success/10")}
                      style={{ top: toPx(minutes), height: halfPx }}
                    >
                      <span className={cn("items-center gap-0.5 text-[10px] font-semibold text-brand", markedFree ? "flex" : "hidden group-hover/slot:flex")}>
                        <Plus className="size-3" strokeWidth={2.5} />
                        {markedFree ? "Libre" : hhmm(minutes)}
                      </span>
                    </div>
                    );
                  })}

                {/* Code sessions (cours de code en salle) the column's instructor teaches: busy, not clickable. */}
                {column.codeSessions.map((session) => {
                  const start = parisMinutes(session.start);
                  const end = parisMinutes(session.end);
                  return (
                    <div
                      key={session.id}
                      className="pointer-events-none absolute inset-x-1 z-[4] flex items-start rounded-lg border border-dashed border-motif-code/50 px-2 pt-1"
                      style={{ ...HATCH_STYLE, top: toPx(start) + 1, height: Math.max(toPx(end) - toPx(start) - 2, 20) }}
                    >
                      <span className="flex min-w-0 items-center gap-1 rounded-full bg-surface/90 px-2 py-0.5 text-[11px] font-semibold text-ink-muted">
                        <BookOpen className="size-3 shrink-0 text-motif-code" aria-hidden />
                        <span className="truncate">
                          Cours de code · {session.theme} · {hhmm(start)}–{hhmm(end)}
                        </span>
                      </span>
                    </div>
                  );
                })}

                {isNowColumn && (
                  <div aria-hidden className="pointer-events-none absolute inset-x-0 z-[25]" style={{ top: toPx(nowMinutes) }}>
                    <div className="h-0.5 bg-danger" />
                    <div className="absolute -top-1 -left-1 size-2.5 rounded-full bg-danger" />
                  </div>
                )}

                {preview?.column === column.key && (
                  <div
                    aria-hidden
                    className={cn(
                      "pointer-events-none absolute inset-x-1 z-[15] flex items-start rounded-lg border-2 border-dashed px-2 pt-1 text-[11px] font-bold",
                      preview.valid ? "border-brand bg-brand-soft/70 text-brand" : "border-danger bg-danger-soft/80 text-danger",
                    )}
                    style={{ top: toPx(preview.minutes), height: (preview.duration / 60) * hourPx }}
                  >
                    {hhmm(preview.minutes)}
                  </div>
                )}

                {ordered.map((item) => {
                  const place = placeOf(item);
                  const position = { left: place.left, width: place.width };
                  const top = toPx(item.start);

                  // Unavailabilities: grey hatched blocks (I02), in a lane of their own when a lesson overlaps them, a side band under « Tous les moniteurs ».
                  if (item.kind === "block") {
                    const blockHeight = Math.max(toPx(item.end) - top, halfPx);
                    return (
                      <UnavailabilityBlock
                        key={item.id}
                        occurrence={item.occurrence}
                        lines={describeUnavailability(item.occurrence)}
                        range={`${hhmm(item.start)}–${hhmm(item.end)}`}
                        heightPx={blockHeight}
                        band={place.band}
                        style={{ top: top + 1, height: blockHeight - 2, ...position }}
                        onOpen={onSelectUnavailability}
                      />
                    );
                  }

                  if (item.kind === "cluster") {
                    const group = item.spans;
                    const first = group.reduce((a, b) => (a.lesson.start <= b.lesson.start ? a : b)).lesson;
                    const last = group.reduce((a, b) => (a.lesson.end >= b.lesson.end ? a : b)).lesson;
                    const clusterHeight = Math.max(toPx(item.end) - top - 2, minCardPx);
                    return (
                      <ClusterCard
                        key={item.id}
                        lessons={group.map((s) => s.lesson)}
                        start={first.start}
                        end={last.end}
                        heightPx={clusterHeight}
                        highlighted={highlightId !== null && group.some((s) => s.id === highlightId)}
                        onOpenDay={() => onOpenDay(column.dayKey)}
                        onSelectLesson={onSelectLesson}
                        className={Date.parse(last.end) <= nowMs ? "saturate-50 hover:saturate-100" : undefined}
                        style={{ position: "absolute", top: top + 1, height: clusterHeight, ...position }}
                      />
                    );
                  }

                  const span = item.span;
                  const lesson = span.lesson;
                  const cardHeight = Math.max(toPx(span.end) - top - 2, minCardPx);
                  const movable = isMovable(lesson);
                  // The density thresholds speak of minutes at full height: in « Vue globale » a card counts as shorter.
                  const minutes = ((span.end - span.start) * hourPx) / HOUR_PX;
                  // Half a narrow (week) column: under 1 h 30 the full card's zone 2 no longer fits, the compact one does.
                  const narrowLane = blockBands && place.lanes === 2 && minutes >= 45 && minutes < 90;
                  // The global grid can shrink a two-hour slot to about 90 effective minutes.
                  // Keep that card compact so a wrapped motif (e.g. « Examen blanc ») doesn't push
                  // the signature status into the bottom border.
                  const compactInGlobal = fit && minutes > 60 && minutes <= 90;
                  const wanted = place.lanes > 2
                    ? "mini"
                    : narrowLane || compactInGlobal
                      ? "compact"
                      : densityFor(minutes);
                  // The compact card is drawn for a full-height hour: any lower, its status would be cut by the bottom border.
                  const density = wanted === "compact" && cardHeight < HOUR_PX - 2 ? "short" : wanted;
                  return (
                    <LessonCard
                      key={item.id}
                      lesson={lesson}
                      density={density}
                      compactMargins={!fit}
                      instructorInColumn={column.namesInstructor}
                      // Past slots step back: muted colours, full colours again under the pointer.
                      className={Date.parse(lesson.end) <= nowMs ? "saturate-50 hover:saturate-100" : undefined}
                      highlighted={lesson.id === highlightId}
                      selected={lesson.id === selectedId}
                      draggable={movable}
                      onSelect={onSelectLesson}
                      onDragStart={(event) => {
                        const rect = event.currentTarget.getBoundingClientRect();
                        dragging.current = {
                          lesson,
                          duration: span.end - span.start,
                          grabOffset: Math.round(((event.clientY - rect.top) / hourPx) * 60),
                          mode: "move",
                          column: column.key,
                        };
                        event.dataTransfer.effectAllowed = "move";
                        event.dataTransfer.setData("text/plain", lesson.id);
                      }}
                      onResizeStart={(event) => {
                        event.stopPropagation();
                        dragging.current = {
                          lesson,
                          duration: span.end - span.start,
                          grabOffset: 0,
                          mode: "resize",
                          column: column.key,
                        };
                        event.dataTransfer.effectAllowed = "move";
                        event.dataTransfer.setData("text/plain", `${lesson.id}:resize`);
                      }}
                      onDragEnd={() => {
                        dragging.current = null;
                        setPreview(null);
                      }}
                      style={{ position: "absolute", top: top + 1, height: cardHeight, ...position }}
                    />
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
