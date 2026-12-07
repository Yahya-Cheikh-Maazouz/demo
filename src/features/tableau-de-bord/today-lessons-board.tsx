"use client";

import Link from "next/link";
import { ArrowRight, BookOpen, CalendarDays, Users } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { agendaHref, ALL_INSTRUCTORS } from "@/features/planning/agenda/agenda-range";
import { AlertMark, lessonAccessibleName, StatusPill } from "@/features/planning/agenda/lesson-card";
import { CATEGORY_STYLE, cardFrame, isInRoom } from "@/features/planning/agenda/motif-meta";
import { cn } from "@/lib/cn";
import { dayKey, formatDuration, formatTime, initials } from "@/lib/format";
import { motifsLabel } from "@/lib/planning-motifs";
import type { PlanningLesson } from "@/lib/types";
import { DashboardCard, DashboardCardHeader } from "./card-header";
import { countOf } from "./labels";
import { useLessonSheet, type LessonSheetData } from "./lesson-sheet";

/** RDV that take place today (the alerts card's « Rendez-vous du jour » counts the same ones). */
const takesPlace = (lesson: PlanningLesson) => lesson.status !== "annule" && lesson.status !== "a_replanifier";

type Column = {
  key: string;
  name: string;
  initials: string | null;
  lessons: PlanningLesson[];
  hours: number;
  /** « Indisponible aujourd'hui · Congés, RTT ou repos » (a whole-day block of the instructor). */
  away: string | null;
};

/** Beyond it, a column links to the planning: the board stays one screen high (client's review). */
const MAX_LESSONS = 3;

const sumHours = (lessons: PlanningLesson[]) => lessons.reduce((total, l) => total + l.durationHours, 0);

/**
 * « Leçons du jour » (D6): today's RDV per instructor, by time (one column each, « En salle » for
 * code without an instructor), each opening the planning's lesson sheet in place. The columns
 * scroll inside the card on a phone. « Ouvrir le planning » → the day view of every instructor.
 */
export function TodayLessonsBoard(props: LessonSheetData) {
  const { planning, todayKey } = props;
  const sheet = useLessonSheet(props);

  const today = planning.lessons.filter((l) => dayKey(l.start) === todayKey && takesPlace(l)).sort((a, b) => a.start.localeCompare(b.start));
  const awayOf = (instructorId: string) =>
    planning.unavailabilities.find((u) => u.instructorId === instructorId && u.allDay && !u.conditional && dayKey(u.start) === todayKey) ?? null;

  const columns: Column[] = planning.instructors.map((instructor) => {
    const lessons = today.filter((l) => l.instructor?.id === instructor.id);
    const away = awayOf(instructor.id);
    return {
      key: instructor.id,
      name: `${instructor.firstName} ${instructor.lastName}`,
      initials: initials(instructor.firstName, instructor.lastName),
      lessons,
      hours: sumHours(lessons),
      away: away && lessons.length === 0 ? `Indisponible aujourd'hui · ${away.motifLabel}` : null,
    };
  });
  // An instructor no longer listed (left the school) keeps his RDV of the day in a column of his own.
  const listed = new Set(planning.instructors.map((i) => i.id));
  for (const lesson of today) {
    const instructor = lesson.instructor;
    if (!instructor || listed.has(instructor.id)) continue;
    listed.add(instructor.id);
    const lessons = today.filter((l) => l.instructor?.id === instructor.id);
    columns.push({
      key: instructor.id,
      name: `${instructor.firstName} ${instructor.lastName}`,
      initials: initials(instructor.firstName, instructor.lastName),
      lessons,
      hours: sumHours(lessons),
      away: null,
    });
  }
  const inRoom = today.filter(isInRoom);
  if (inRoom.length > 0) columns.push({ key: "en-salle", name: "En salle", initials: null, lessons: inRoom, hours: sumHours(inRoom), away: null });

  const totalHours = sumHours(today);
  const summary = `${countOf(today.length, "leçon", "leçons")} · ${formatDuration(totalHours)}`;
  const dayHref = agendaHref({ view: "jour", date: todayKey, instructor: ALL_INSTRUCTORS, motif: null, rdv: null });

  return (
    <DashboardCard labelledBy="lecons-du-jour">
      <DashboardCardHeader
        id="lecons-du-jour"
        icon={CalendarDays}
        title="Leçons du jour"
        chip={summary}
        action={
          <Link href={dayHref} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-bold text-brand hover:bg-brand-soft">
            <span className="hidden sm:inline">Ouvrir le planning</span>
            <span className="sm:hidden">Planning</span>
            <span className="sr-only"> du jour</span>
            <ArrowRight className="size-4 shrink-0" aria-hidden />
          </Link>
        }
      />
      <div className="flex-1 px-5 pt-4 pb-5 sm:px-6 sm:pb-6">
        {columns.length === 0 ? (
          <p className="flex items-center gap-2 rounded-2xl border border-dashed border-line px-4 py-6 text-sm text-ink-muted">
            <Users className="size-5 shrink-0 text-ink-subtle" aria-hidden />
            Aucune leçon aujourd&apos;hui. Ajoutez un moniteur dans Réglages → Équipe pour planifier des leçons de conduite.
          </p>
        ) : (
          <div
            role="region"
            aria-label="Leçons du jour par moniteur"
            tabIndex={0}
            // `relative`: the sr-only texts (absolute) stay inside the scroller instead of widening the page.
            className="relative -mx-1 overflow-x-auto rounded-2xl px-1 pb-1 focus-visible:outline-offset-0"
          >
            <ul className="grid auto-cols-[minmax(11rem,1fr)] grid-flow-col gap-2.5">
              {columns.map((column) => (
                <li key={column.key} className="flex min-w-0 flex-col rounded-2xl border border-line bg-subtle/60">
                  <ColumnHeader column={column} />
                  <div className="flex-1 p-2 pt-0">
                    {column.lessons.length === 0 ? (
                      <p className="px-1.5 py-2 text-sm text-ink-muted">{column.away ?? "Aucune leçon aujourd'hui."}</p>
                    ) : (
                      <>
                        <ol className="space-y-2" aria-label={`Leçons de ${column.name}`}>
                          {column.lessons.slice(0, MAX_LESSONS).map((lesson) => (
                            <li key={lesson.id}>
                              <LessonButton lesson={lesson} selected={sheet.selectedId === lesson.id} onOpen={() => sheet.openLesson(lesson.id)} />
                            </li>
                          ))}
                        </ol>
                        {column.lessons.length > MAX_LESSONS && (
                          <Link href={dayHref} className="mt-1 flex min-h-11 items-center gap-1 rounded-xl px-1.5 text-sm font-bold text-brand hover:bg-brand-soft">
                            +{countOf(column.lessons.length - MAX_LESSONS, "autre leçon", "autres leçons")}
                            <span className="sr-only"> de {column.name} dans le planning</span>
                            <ArrowRight className="size-4 shrink-0" aria-hidden />
                          </Link>
                        )}
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {sheet.dialogs}
    </DashboardCard>
  );
}

function ColumnHeader({ column }: { column: Column }) {
  return (
    <div className="flex items-center gap-2 px-3 pt-2.5 pb-2">
      {column.initials ? (
        <Avatar initials={column.initials} size="sm" />
      ) : (
        <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-motif-code-soft text-motif-code">
          <BookOpen className="size-4" />
        </span>
      )}
      <h3 className="min-w-0 flex-1 text-sm leading-tight font-bold text-ink">{column.name}</h3>
      <span className="shrink-0 text-xs font-bold text-ink-muted tabular-nums">
        {formatDuration(column.hours)}
        <span className="sr-only"> de rendez-vous</span>
      </span>
    </div>
  );
}

function LessonButton({ lesson, selected, onOpen }: { lesson: PlanningLesson; selected: boolean; onOpen: () => void }) {
  const meta = CATEGORY_STYLE[lesson.type];
  const details = [motifsLabel(lesson), formatDuration(lesson.durationHours), lesson.vehicle?.label].filter(Boolean).join(" · ");
  return (
    <button
      type="button"
      data-lesson-id={lesson.id}
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={`${lessonAccessibleName(lesson)} : ouvrir la fiche`}
      className={cn(
        "flex w-full min-w-0 items-start gap-2 rounded-xl border border-l-4 px-2.5 py-2 text-left shadow-card transition-shadow hover:shadow-raised",
        cardFrame(lesson),
        isInRoom(lesson) && "border-dashed",
        selected && "ring-2 ring-brand",
      )}
    >
      <span className="pt-px text-sm font-extrabold text-ink tabular-nums">{formatTime(lesson.start)}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm leading-snug font-bold break-words text-ink">
          {lesson.student.firstName} {lesson.student.lastName}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs leading-snug text-ink-muted">
          <meta.icon className={cn("size-3.5 shrink-0", meta.text)} aria-hidden />
          <span className="min-w-0 break-words">{details}</span>
          <StatusPill lesson={lesson} />
          <AlertMark lesson={lesson} />
        </span>
      </span>
    </button>
  );
}
