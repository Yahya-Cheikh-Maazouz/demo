"use client";

import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatRelativeDay } from "@/lib/format";
import { motifsLabel } from "@/lib/planning-motifs";
import type { PlanningLesson, PlanningUnavailability } from "@/lib/types";
import { hhmm, noonOf } from "./agenda-range";
import { UnavailablePill, AlertMark, HIGHLIGHT_CLASS, instructorLine, lessonAccessibleName, shortRange, StatusPill } from "./lesson-card";
import { CATEGORY_STYLE, cardFrame, isCancelled, isInRoom } from "./motif-meta";
import { unavailabilityMinutes, type MinuteRange } from "./time-grid";
import { UnavailabilityChip, type UnavailabilityLines } from "./unavailability-card";

type AgendaListProps = {
  days: string[];
  now: string;
  lessonsOn: (day: string) => PlanningLesson[];
  unavailabilitiesOn: (day: string) => PlanningUnavailability[];
  defaultRange: MinuteRange;
  describeUnavailability: (occurrence: PlanningUnavailability) => UnavailabilityLines;
  highlightId: string | null;
  onSelectLesson: (lessonId: string) => void;
  onSelectUnavailability: (occurrence: PlanningUnavailability) => void;
};

/** Day and week views on a phone (U04): one list per day instead of the 7-column hour grid. */
export function AgendaList({
  days,
  now,
  lessonsOn,
  unavailabilitiesOn,
  defaultRange,
  describeUnavailability,
  highlightId,
  onSelectLesson,
  onSelectUnavailability,
}: AgendaListProps) {
  return (
    <div className="space-y-6">
      {days.map((day) => {
        const lessons = lessonsOn(day);
        const blocks = unavailabilitiesOn(day);
        return (
          <section key={day} aria-labelledby={`jour-${day}`}>
            <h3 id={`jour-${day}`} className="mb-2 text-sm font-bold text-ink">
              {formatRelativeDay(noonOf(day), now)}
            </h3>
            {blocks.length > 0 && (
              <ul className="mb-2 space-y-1.5">
                {blocks.map((occurrence) => {
                  const m = unavailabilityMinutes(occurrence, defaultRange) ?? [defaultRange.start, defaultRange.end];
                  const range = `${hhmm(m[0])}–${hhmm(m[1])}`;
                  return (
                    <li key={occurrence.id}>
                      <UnavailabilityChip
                        occurrence={occurrence}
                        lines={describeUnavailability(occurrence)}
                        time={range}
                        range={range}
                        onOpen={onSelectUnavailability}
                        className="min-h-11 px-3 py-2 text-xs"
                      />
                    </li>
                  );
                })}
              </ul>
            )}
            {lessons.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-line px-4 py-3 text-sm text-ink-subtle">Aucun RDV</p>
            ) : (
              <ul className="space-y-2">
                {lessons.map((lesson) => {
                  const meta = CATEGORY_STYLE[lesson.type];
                  const cancelled = isCancelled(lesson);
                  return (
                    <li key={lesson.id}>
                      <button
                        type="button"
                        data-lesson-id={lesson.id}
                        onClick={() => onSelectLesson(lesson.id)}
                        aria-label={lessonAccessibleName(lesson)}
                        aria-haspopup="dialog"
                        className={cn(
                          "flex w-full items-center gap-3 rounded-2xl border border-l-4 py-3 pr-3 pl-3.5 text-left",
                          cardFrame(lesson),
                          isInRoom(lesson) && "border-dashed",
                          cancelled ? "text-ink-muted" : "text-ink",
                          lesson.id === highlightId ? HIGHLIGHT_CLASS : "shadow-card",
                        )}
                      >
                        <meta.icon className={cn("size-5 shrink-0", cancelled ? "text-ink-subtle" : meta.text)} aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className={cn("block truncate font-bold", cancelled && "line-through")}>
                            {lesson.student.firstName} {lesson.student.lastName}
                          </span>
                          <span className="block text-sm text-ink-muted">
                            <span className="tabular-nums">{shortRange(lesson.start, lesson.end)}</span> · {motifsLabel(lesson)}
                          </span>
                          <span className="block truncate text-sm font-semibold">{instructorLine(lesson)}</span>
                          <span className="mt-1.5 flex flex-wrap items-center gap-2">
                            <StatusPill lesson={lesson} />
                            <AlertMark lesson={lesson} />
                          </span>
                        </span>
                        <ChevronRight className="size-5 shrink-0 text-ink-subtle" aria-hidden />
                      </button>
                      <UnavailablePill lesson={lesson} />
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
