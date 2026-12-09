"use client";

import { CalendarClock, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { motifsLabel } from "@/lib/planning-motifs";
import type { PlanningLesson } from "@/lib/types";
import { instructorLine, shortDate, shortRange } from "./lesson-card";

type ReplanListProps = {
  /** Planning.toReplan: every future lesson « À replanifier », whatever the period. */
  lessons: PlanningLesson[];
  open: boolean;
  onToggle: () => void;
  onOpenLesson: (lessonId: string) => void;
};

/**
 * « À replanifier (N) » (F-8): the lessons an unavailability rule displaced, above the grid. Each
 * line opens the lesson sheet, where « Replanifier » chooses a new slot.
 */
export function ReplanList({ lessons, open, onToggle, onOpenLesson }: ReplanListProps) {
  if (lessons.length === 0) return null;
  return (
    <div className="min-w-0 shrink-0 has-[ul]:w-full">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="a-replanifier-liste"
        onClick={onToggle}
        className="inline-flex h-11 items-center lg:h-9 gap-1.5 rounded-full border border-warning/50 bg-warning-soft px-2 text-xs font-bold text-warning transition-colors hover:border-warning"
      >
        <ChevronRight className={cn("size-4 transition-transform", open && "rotate-90")} aria-hidden />
        <CalendarClock className="size-3.5" aria-hidden />À replanifier ({lessons.length})
      </button>
      {open && (
        <ul id="a-replanifier-liste" className="mt-2 divide-y divide-warning/20 overflow-hidden rounded-2xl border border-warning/40 bg-warning-soft/60">
          {lessons.map((lesson) => (
            <li key={lesson.id}>
              <button
                type="button"
                onClick={() => onOpenLesson(lesson.id)}
                aria-haspopup="dialog"
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm transition-colors hover:bg-warning-soft"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-ink">
                    {lesson.student.firstName} {lesson.student.lastName}
                    <span className="font-semibold text-ink-muted"> · {motifsLabel(lesson)}</span>
                  </span>
                  <span className="block text-ink-muted">
                    Prévu le {shortDate(lesson.replan?.previousStart ?? lesson.start)} ·{" "}
                    <span className="tabular-nums">{shortRange(lesson.replan?.previousStart ?? lesson.start, lesson.replan?.previousEnd ?? lesson.end)}</span> ·{" "}
                    {instructorLine(lesson)}
                    {lesson.replan?.reason ? ` · ${lesson.replan.reason}` : ""}
                  </span>
                </span>
                <span className="hidden shrink-0 text-xs font-bold text-warning sm:block">Ouvrir la fiche</span>
                <ChevronRight className="size-4 shrink-0 text-warning" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
