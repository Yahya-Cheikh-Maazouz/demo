import { CalendarClock, CalendarSync, UserRound } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { IN_ROOM_LABEL, MOTIF_LABELS } from "@/lib/planning-motifs";
import { LessonReplacement } from "./lesson-replacement";
import type { ImpactedLesson, UnavailabilityRuleInput } from "@/lib/types";
import { shortDay, timeRange } from "./rule-format";

/**
 * The future active lessons a rule displaces (I03): student, date, time, motif, instructor. Shown
 * before the confirmation; done and cancelled lessons are never part of it (the API leaves them).
 */
export function ImpactedLessons({ lessons, labelledBy, rule, onReplaced }: { lessons: ImpactedLesson[]; labelledBy?: string; rule?: UnavailabilityRuleInput; onReplaced?: (lessonId: string) => void }) {
  return (
    <ul
      aria-labelledby={labelledBy}
      className="divide-y divide-line rounded-2xl border border-warning/30 bg-surface"
    >
      {lessons.map((lesson) => {
        const day = shortDay(lesson.start);
        const dayLabel = day.charAt(0).toUpperCase() + day.slice(1);
        return (
          <li key={lesson.lessonId} className="flex items-start gap-3 px-3.5 py-3">
            <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-warning-soft text-warning">
              <CalendarClock className="size-4" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-ink">{lesson.studentName}</p>
              <p className="text-sm text-ink-muted">
                {dayLabel} · <span className="tabular-nums">{timeRange(lesson.start, lesson.end)}</span> ·{" "}
                {MOTIF_LABELS[lesson.type]}
              </p>
              <p className="text-sm text-ink-muted">
                {lesson.instructorLabel === IN_ROOM_LABEL ? IN_ROOM_LABEL : `Moniteur : ${lesson.instructorLabel}`}
              </p>
              {rule && onReplaced && <LessonReplacement lessonId={lesson.lessonId} rule={rule} onReplaced={() => onReplaced(lesson.lessonId)} />}
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Link
                  href={`/gestion/planning?vue=jour&date=${encodeURIComponent(lesson.start.slice(0, 10))}&rdv=${encodeURIComponent(lesson.lessonId)}&action=edit`}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-2.5 text-xs font-bold text-ink-muted hover:border-brand hover:bg-brand-soft hover:text-brand"
                >
                  <UserRound className="size-3.5" aria-hidden /> Modifier le rendez-vous
                </Link>
                <Link
                  href={`/gestion/planning?vue=jour&date=${encodeURIComponent(lesson.start.slice(0, 10))}&rdv=${encodeURIComponent(lesson.lessonId)}&action=replanifier`}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-brand px-2.5 text-xs font-bold text-on-brand hover:bg-brand-strong"
                >
                  <CalendarSync className="size-3.5" aria-hidden /> Replanifier
                </Link>
              </div>
            </div>
            <Badge tone="warning" className="mt-0.5 hidden sm:inline-flex">
              À traiter
            </Badge>
          </li>
        );
      })}
    </ul>
  );
}
