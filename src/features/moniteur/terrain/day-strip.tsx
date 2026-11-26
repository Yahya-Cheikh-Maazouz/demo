"use client";

// « Séances du jour » at the top of the lesson sheet (client's tablet): the day's lessons as a row
// of chips (time, student, status, hours réalisées / évaluées, never an amount), to go from one
// student to the next without leaving the sheet. Built from the tablet's local copy: works offline.

import Link from "next/link";
import { useFieldSnapshot } from "@/components/moniteur/sync/use-sync";
import { TONE_SOFT } from "@/components/ui/tone";
import { hoursRatio } from "@/features/moniteur/bureau/meta";
import { cn } from "@/lib/cn";
import { dayKey, formatTime } from "@/lib/format";
import { TERRAIN_STATUS_META, lessonHref, terrainStatusOf } from "./model";

export function DayStrip({ lessonId, day, now }: { lessonId: string; day: string; now: string }) {
  const { snapshot } = useFieldSnapshot();
  // Requests are answered from « Demandes »: the strip holds the planned lessons of the day.
  const lessons = snapshot?.lessons.filter((l) => dayKey(l.start) === day && l.status !== "a_confirmer") ?? [];
  if (lessons.length < 2 || !lessons.some((l) => l.id === lessonId)) return null;
  const students = new Map(snapshot?.students.map((s) => [s.id, s]));

  return (
    <nav aria-label="Séances du jour" className="-mx-4 mb-3 sm:-mx-6 @5xl:mx-0">
      <p className="mb-1.5 px-4 text-[0.6875rem] font-bold tracking-[0.12em] text-ink-subtle uppercase sm:px-6 @5xl:px-0">Séances du jour</p>
      {/* `relative`: the chips' sr-only words (absolute) stay inside this scroll box instead of widening the page. */}
      <ul className="relative flex snap-x gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:thin] sm:px-6 @5xl:px-0">
        {lessons.map((lesson) => {
          const current = lesson.id === lessonId;
          const status = TERRAIN_STATUS_META[terrainStatusOf({ ...lesson, noShow: Boolean(lesson.noShow) }, now)];
          const Icon = status.icon;
          const student = students.get(lesson.studentId);
          return (
            <li key={lesson.id} className="shrink-0 snap-start">
              <Link
                href={lessonHref(lesson.id)}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "flex min-h-14 items-center gap-2.5 rounded-2xl border px-3.5 py-2 text-left transition-colors",
                  current ? "border-brand bg-brand-soft" : "border-line bg-surface hover:border-line-strong",
                )}
              >
                <span className="text-sm font-extrabold text-ink tabular-nums">{formatTime(lesson.start)}</span>
                <span className="min-w-0">
                  <span className="block max-w-40 truncate text-sm font-bold text-ink">
                    {lesson.student.firstName} {lesson.student.lastName.charAt(0)}.
                  </span>
                  <span className="flex items-center gap-1.5 text-xs text-ink-muted">
                    <span className={cn("inline-flex items-center gap-1 rounded-full px-1.5 py-px font-semibold", TONE_SOFT[status.tone])}>
                      <Icon className="size-3" aria-hidden />
                      {status.label}
                    </span>
                    {student && (
                      <span className="tabular-nums">
                        <span className="sr-only">heures réalisées / évaluées : </span>
                        {hoursRatio(student.hours)}
                      </span>
                    )}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
