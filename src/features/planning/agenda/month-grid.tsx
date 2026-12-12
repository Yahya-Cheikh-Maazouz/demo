"use client";

import Link from "next/link";
import { cn } from "@/lib/cn";
import { formatDateLong, formatTime } from "@/lib/format";
import { IN_ROOM_LABEL, motifsLabel } from "@/lib/planning-motifs";
import type { PlanningLesson, PlanningUnavailability } from "@/lib/types";
import { hhmm, noonOf } from "./agenda-range";
import { UnavailablePill, AlertMark, HIGHLIGHT_CLASS, InstructorShort, lessonAccessibleName, StatusPill } from "./lesson-card";
import { cardFrame, isCancelled, isInRoom } from "./motif-meta";
import { unavailabilityMinutes, type MinuteRange } from "./time-grid";
import { UnavailabilityChip, type UnavailabilityLines } from "./unavailability-card";

const WEEKDAYS = ["Lun.", "Mar.", "Mer.", "Jeu.", "Ven.", "Sam.", "Dim."];
const MAX_ITEMS = 3;

type Item =
  | { kind: "lesson"; at: string; lesson: PlanningLesson }
  | { kind: "unavailability"; at: string; occurrence: PlanningUnavailability };

type MonthGridProps = {
  days: string[];
  /** "2026-12": the days of the other months are greyed (V-9) and empty (only the month is loaded). */
  month: string;
  todayKey: string;
  lessonsOn: (day: string) => PlanningLesson[];
  unavailabilitiesOn: (day: string) => PlanningUnavailability[];
  defaultRange: MinuteRange;
  describeUnavailability: (occurrence: PlanningUnavailability) => UnavailabilityLines;
  dayHref: (day: string) => string;
  highlightId: string | null;
  selectedId: string | null;
  onSelectLesson: (lessonId: string) => void;
  onSelectUnavailability: (occurrence: PlanningUnavailability) => void;
};

/**
 * Month view (A01): mini-cards « 08:00 · Prénom Nom », the motif ending with the instructor's
 * initials (or « En Salle »), then the status, 3 per day then « +N autres » (→ the day view). The day number opens the day view; a card opens
 * its sheet, an unavailability its rule.
 */
export function MonthGrid({
  days,
  month,
  todayKey,
  lessonsOn,
  unavailabilitiesOn,
  defaultRange,
  describeUnavailability,
  dayHref,
  highlightId,
  selectedId,
  onSelectLesson,
  onSelectUnavailability,
}: MonthGridProps) {
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card md:rounded-t-none">
      <div aria-hidden className="grid grid-cols-7 border-b border-line bg-subtle">
        {WEEKDAYS.map((label) => (
          <span key={label} className="px-2 py-2.5 text-center text-xs font-bold text-ink-muted">
            {label}
          </span>
        ))}
      </div>
      <ul className="grid grid-cols-7">
        {days.map((day, index) => {
          const inMonth = day.startsWith(month);
          const isToday = day === todayKey;
          const items: Item[] = inMonth
            ? [
                ...lessonsOn(day).map((lesson): Item => ({ kind: "lesson", at: lesson.start, lesson })),
                ...unavailabilitiesOn(day).map((occurrence): Item => ({ kind: "unavailability", at: occurrence.start, occurrence })),
              ].sort((a, b) => a.at.localeCompare(b.at))
            : [];
          const hidden = items.length - MAX_ITEMS;
          const dayName = formatDateLong(noonOf(day)).toLowerCase();
          return (
            <li
              key={day}
              className={cn(
                "flex min-h-20 min-w-0 flex-col gap-1 border-line p-1 sm:min-h-36 sm:p-1.5",
                index % 7 !== 0 && "border-l",
                index >= 7 && "border-t",
                inMonth ? (isToday ? "bg-brand-soft/40" : "bg-surface") : "bg-canvas",
              )}
            >
              <span className="flex items-center justify-between gap-1">
                <Link
                  href={dayHref(day)}
                  aria-label={`${formatDateLong(noonOf(day))} : ${items.length === 0 ? (inMonth ? "aucun créneau" : "autre mois") : `${items.length} créneau${items.length > 1 ? "x" : ""}`}, voir la journée`}
                  aria-current={isToday ? "date" : undefined}
                  className={cn(
                    "flex size-8 items-center justify-center rounded-lg text-sm tabular-nums transition-colors",
                    // Another month (V-9): a lighter weight and grey text on the grey cell, still ≥ 4.5:1 (a working link).
                    isToday
                      ? "bg-brand font-bold text-on-brand hover:bg-brand-strong"
                      : inMonth
                        ? "font-bold text-ink hover:bg-subtle"
                        : "font-medium text-ink-muted hover:bg-subtle hover:text-ink",
                  )}
                >
                  {Number(day.slice(8))}
                </Link>
                {items.length > 0 && (
                  <span className="rounded-full bg-subtle px-1.5 text-[11px] font-semibold text-ink-muted tabular-nums sm:hidden" aria-hidden>
                    {items.length}
                  </span>
                )}
              </span>
              {items.length > 0 && (
                <ul className="hidden min-w-0 flex-col gap-1 sm:flex">
                  {items.slice(0, MAX_ITEMS).map((item) =>
                    item.kind === "lesson" ? (
                      <li key={item.lesson.id} className="min-w-0">
                        <MonthLessonChip
                          lesson={item.lesson}
                          highlighted={item.lesson.id === highlightId}
                          selected={item.lesson.id === selectedId}
                          onSelect={onSelectLesson}
                        />
                      </li>
                    ) : (
                      <li key={item.occurrence.id} className="min-w-0">
                        <UnavailabilityChip
                          occurrence={item.occurrence}
                          lines={describeUnavailability(item.occurrence)}
                          time={rangeOf(item.occurrence, defaultRange)[0]}
                          range={rangeOf(item.occurrence, defaultRange).join("–")}
                          onOpen={onSelectUnavailability}
                        />
                      </li>
                    ),
                  )}
                </ul>
              )}
              {hidden > 0 && (
                <Link
                  href={dayHref(day)}
                  className="hidden self-start rounded-md px-1 text-xs font-bold text-brand hover:underline sm:block"
                  aria-label={`${hidden} autre${hidden > 1 ? "s" : ""} créneau${hidden > 1 ? "x" : ""} le ${dayName} : voir la journée`}
                >
                  +{hidden} autre{hidden > 1 ? "s" : ""}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function rangeOf(occurrence: PlanningUnavailability, defaultRange: MinuteRange): [string, string] {
  const m = unavailabilityMinutes(occurrence, defaultRange) ?? [defaultRange.start, defaultRange.end];
  return [hhmm(m[0]), hhmm(m[1])];
}

function MonthLessonChip({
  lesson,
  highlighted,
  selected,
  onSelect,
}: {
  lesson: PlanningLesson;
  highlighted: boolean;
  selected: boolean;
  onSelect: (lessonId: string) => void;
}) {
  const cancelled = isCancelled(lesson);
  const showStatus = lesson.displayStatus !== "confirme";
  return (
    <div className="min-w-0">
    <button
      type="button"
      data-lesson-id={lesson.id}
      onClick={() => onSelect(lesson.id)}
      aria-label={lessonAccessibleName(lesson)}
      aria-haspopup="dialog"
      className={cn(
        "@container/card flex w-full min-w-0 flex-col rounded-md border border-l-[3px] px-1.5 py-1 text-left text-[11px] leading-[14px] transition-shadow",
        cardFrame(lesson),
        isInRoom(lesson) && "border-dashed",
        cancelled ? "text-ink-muted" : "text-ink",
        highlighted ? HIGHLIGHT_CLASS : cn("hover:shadow-card", selected && "ring-2 ring-brand/70"),
      )}
    >
      <span className={cn("truncate", cancelled && "line-through")}>
        <span className="tabular-nums">{formatTime(lesson.start)}</span> · {lesson.student.firstName} {lesson.student.lastName}
      </span>
      <span className="flex min-w-0 items-center gap-1">
        <span className="min-w-0 flex-1 truncate text-ink-muted">{motifsLabel(lesson)}</span>
        {isInRoom(lesson) ? (
          <span className="shrink-0 font-bold">{IN_ROOM_LABEL}</span>
        ) : (
          lesson.instructor && (
            <InstructorShort
              firstName={lesson.instructor.firstName}
              lastName={lesson.instructor.lastName}
              visibility="@min-[0rem]/card:flex"
            />
          )
        )}
      </span>
      {(showStatus || lesson.alerts.length > 0) && (
        <span className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1">
          {showStatus && <StatusPill lesson={lesson} inCard />}
          <AlertMark lesson={lesson} />
        </span>
      )}
    </button>
    <UnavailablePill lesson={lesson} />
    </div>
  );
}
