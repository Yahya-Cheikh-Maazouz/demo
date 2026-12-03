// Tab 1 « Planning & préparation » (M5): the week (Monday to Saturday, previous / next), the filter
// Toutes / À préparer / Clôturées, the lessons by day; a lesson opens its preparation panel.

import Link from "next/link";
import { Suspense } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, ClipboardList } from "lucide-react";
import { buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getInstructorOfficeWeek } from "@/lib/api/moniteur";
import { cn } from "@/lib/cn";
import { dayKey, formatDateLong, formatHours, formatTimeRange } from "@/lib/format";
import type { OfficeLesson } from "@/lib/types";
import { WEEK_FILTERS, dayIso, weekTitle } from "./meta";
import { FiliereBadge, OfficeStatusBadge } from "./pieces";
import { lessonAnchor, planningHref, type WeekQuery } from "./params";
import { PreparationPanel, PreparationPanelSkeleton } from "./preparation-panel";

/** The lesson shown in the panel when none is chosen: the next one to prepare, else the next one, else the first. */
function defaultLesson(lessons: OfficeLesson[], now: string): OfficeLesson | undefined {
  const upcoming = lessons.filter((l) => l.end > now);
  return upcoming.find((l) => l.officeStatus === "a_preparer") ?? upcoming[0] ?? lessons[0];
}

function LessonRow({ lesson, query, selected }: { lesson: OfficeLesson; query: WeekQuery; selected: boolean }) {
  const name = `${lesson.student.firstName} ${lesson.student.lastName}`;
  // Cancelled, or taken out of the planning by the office (« À replanifier »): its time no longer holds.
  const cancelled = lesson.officeStatus === "annulee" || lesson.officeStatus === "a_replanifier";
  return (
    <li id={lessonAnchor(lesson.id)} className="scroll-mt-28">
      <Link
        href={planningHref({ ...query, lessonId: lesson.id })}
        scroll={false}
        aria-current={selected ? "true" : undefined}
        className={cn(
          "group flex items-center gap-3 rounded-2xl border bg-surface px-3.5 py-3 transition-[border-color,box-shadow] sm:gap-4 sm:px-4",
          selected ? "border-brand ring-2 ring-brand/25" : "border-line hover:border-line-strong hover:shadow-card",
        )}
      >
        <span className="w-[6.5rem] shrink-0">
          <span className={cn("block text-sm font-bold text-ink tabular-nums", cancelled && "text-ink-subtle line-through")}>
            {formatTimeRange(lesson.start, lesson.end)}
          </span>
          <span className="block text-xs text-ink-subtle">{formatHours(lesson.durationHours)}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className={cn("font-bold text-ink", cancelled && "text-ink-muted")}>{name}</span>
            <FiliereBadge filiere={lesson.student.filiere} />
          </span>
          <span className="mt-0.5 block truncate text-sm text-ink-muted">
            {lesson.kindLabel} · {lesson.meetingPoint}
          </span>
          {lesson.objective && !cancelled && (
            <span className="mt-0.5 block truncate text-xs text-ink-subtle">
              <span className="font-semibold">Objectif :</span> {lesson.objective}
            </span>
          )}
        </span>
        <span className="hidden shrink-0 sm:block">
          <OfficeStatusBadge status={lesson.officeStatus} />
        </span>
        <ChevronRight className="size-5 shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Link>
      {/* The status stays readable on a phone, under the row. */}
      <span className="mt-1 ml-3.5 block sm:hidden">
        <OfficeStatusBadge status={lesson.officeStatus} />
      </span>
    </li>
  );
}

/** The week list and its panel. Render inside <Suspense> after the "planning.voir" check. */
export async function WeekPlanning({ query }: { query: WeekQuery }) {
  const week = await getInstructorOfficeWeek(query.week, query.filter);
  const lessons = week.days.flatMap((d) => d.lessons);
  const explicit = query.lessonId !== null;
  const selectedId = query.lessonId ?? defaultLesson(lessons, week.now)?.id ?? null;
  // Links keep the week asked as its Monday, so the URL stays canonical.
  const base: WeekQuery = { ...query, week: week.isCurrentWeek ? null : week.weekStart };
  const today = dayKey(week.now);

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(24rem,28rem)] xl:items-start">
      <section aria-labelledby="semaine-titre" className={cn(explicit && "hidden xl:block")}>
        <Card className="p-4 sm:p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              <h2 id="semaine-titre" className="text-xl font-extrabold tracking-[-0.02em] text-ink">
                {weekTitle(week.weekStart)}
              </h2>
              <p className="mt-1 text-sm text-ink-muted">Choisissez une séance pour préparer l&apos;objectif qui s&apos;affichera sur votre tablette.</p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Link
                href={planningHref({ ...base, week: week.prevWeekStart, lessonId: null })}
                aria-label="Semaine précédente"
                className="flex size-11 items-center justify-center rounded-xl text-ink-muted hover:bg-subtle hover:text-ink"
              >
                <ChevronLeft className="size-5" aria-hidden />
              </Link>
              {!week.isCurrentWeek && (
                <Link href={planningHref({ ...base, week: null, lessonId: null })} className={buttonStyles({ variant: "secondary", size: "sm", className: "h-11" })}>
                  Cette semaine
                </Link>
              )}
              <Link
                href={planningHref({ ...base, week: week.nextWeekStart, lessonId: null })}
                aria-label="Semaine suivante"
                className="flex size-11 items-center justify-center rounded-xl text-ink-muted hover:bg-subtle hover:text-ink"
              >
                <ChevronRight className="size-5" aria-hidden />
              </Link>
            </div>
          </div>

          <nav aria-label="Filtrer les séances" className="mt-4">
            <ul className="inline-flex flex-wrap gap-1 rounded-xl border border-line bg-subtle/60 p-1">
              {WEEK_FILTERS.map(({ filter, label }) => {
                const current = week.filter === filter;
                return (
                  <li key={filter}>
                    <Link
                      href={planningHref({ ...base, filter })}
                      scroll={false}
                      aria-current={current ? "true" : undefined}
                      className={cn(
                        "inline-flex h-10 items-center gap-2 rounded-lg px-3.5 text-sm font-semibold transition-colors",
                        current ? "bg-surface text-brand shadow-card" : "text-ink-muted hover:text-ink",
                      )}
                    >
                      {label}
                      <span className={cn("rounded-full px-1.5 text-xs tabular-nums", current ? "bg-brand-soft" : "bg-surface")}>{week.counts[filter]}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          {lessons.length === 0 ? (
            <EmptyState
              icon={week.filter === "toutes" ? CalendarDays : ClipboardList}
              title={week.filter === "a_preparer" ? "Aucune séance à préparer" : week.filter === "cloturees" ? "Aucune séance clôturée" : "Aucune séance cette semaine"}
              description={week.filter === "toutes" ? "Vos leçons de la semaine apparaîtront ici." : "Changez de filtre pour voir les autres séances de la semaine."}
            />
          ) : (
            <div className="mt-5 space-y-5">
              {week.days.map((day) => {
                if (day.lessons.length === 0 && week.filter !== "toutes") return null;
                const headingId = `jour-${day.date}`;
                return (
                  <section key={day.date} aria-labelledby={headingId}>
                    <h3 id={headingId} className="mb-2 flex items-center gap-2 text-xs font-bold tracking-[0.12em] text-ink-subtle uppercase">
                      {formatDateLong(dayIso(day.date))}
                      {day.date === today && <span className="rounded-full bg-brand-soft px-2 py-0.5 tracking-normal text-brand normal-case">Aujourd&apos;hui</span>}
                    </h3>
                    {day.lessons.length === 0 ? (
                      <p className="rounded-2xl border border-dashed border-line px-4 py-3 text-sm text-ink-subtle">Aucune séance</p>
                    ) : (
                      <ul className="space-y-2">
                        {day.lessons.map((lesson) => (
                          <LessonRow key={lesson.id} lesson={lesson} query={base} selected={lesson.id === selectedId} />
                        ))}
                      </ul>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </Card>
      </section>

      {selectedId ? (
        // Side by side, the panel stays in view and scrolls on its own when taller than the screen.
        <div className={cn("xl:sticky xl:top-24 xl:max-h-[calc(100dvh-7rem)] xl:overflow-y-auto xl:overscroll-contain xl:rounded-3xl", !explicit && "hidden xl:block")}>
          <Suspense key={selectedId} fallback={<PreparationPanelSkeleton />}>
            <PreparationPanel
              lessonId={selectedId}
              focus={explicit}
              backHref={planningHref({ ...base, lessonId: null }, lessonAnchor(selectedId))}
            />
          </Suspense>
        </div>
      ) : (
        <Card className="hidden xl:block">
          <EmptyState icon={ClipboardList} title="Aucune séance à préparer" description="Choisissez une autre semaine pour préparer vos séances." />
        </Card>
      )}
    </div>
  );
}

export function WeekPlanningSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(24rem,28rem)] xl:items-start">
      <Card className="p-4 sm:p-5">
        <LoadingLabel>Chargement de votre semaine…</LoadingLabel>
        <Skeleton className="h-7 w-72" />
        <Skeleton className="mt-2 h-4 w-80 max-w-full" />
        <Skeleton className="mt-4 h-12 w-72 rounded-xl" />
        <div className="mt-5 space-y-5">
          {[0, 1, 2].map((d) => (
            <div key={d}>
              <Skeleton className="mb-2 h-3 w-32" />
              <div className="space-y-2">
                {[0, 1].map((i) => (
                  <Skeleton key={i} className="h-[4.5rem] rounded-2xl" />
                ))}
              </div>
            </div>
          ))}
        </div>
      </Card>
      <div className="hidden xl:block">
        <PreparationPanelSkeleton />
      </div>
    </div>
  );
}
