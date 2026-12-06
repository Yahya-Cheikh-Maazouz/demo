"use client";

import { ArrowUpRight, GraduationCap } from "lucide-react";
import { agendaHref, ALL_INSTRUCTORS } from "@/features/planning/agenda/agenda-range";
import { StatusPill } from "@/features/planning/agenda/lesson-card";
import { rdvPermisHref } from "@/features/planning/rdvpermis/href";
import { cn } from "@/lib/cn";
import { formatDayOfMonth, formatMonthShort, formatTime, formatWeekdayShort } from "@/lib/format";
import { instructorLabel, motifsLabel, motifsOf } from "@/lib/planning-motifs";
import type { PlanningLesson } from "@/lib/types";
import { CardFooterLink, DashboardCard, DashboardCardHeader } from "./card-header";
import { countOf, EXAM_WINDOW_DAYS } from "./labels";
import { useLessonSheet, type LessonSheetData } from "./lesson-sheet";

/** An exam that is still on: requested, confirmed or waiting for a payment. */
const ACTIVE = new Set<PlanningLesson["status"]>(["a_confirmer", "confirme", "attente_paiement"]);
const DAY_MS = 86_400_000;
/** Rows shown; the others are one click away (« Voir tous les examens »). */
const MAX_ROWS = 6;

/** « mer. 9 déc. à 10:00 » */
const when = (iso: string) => `${formatWeekdayShort(iso)} ${formatDayOfMonth(iso)} ${formatMonthShort(iso)} à ${formatTime(iso)}`;

/**
 * « Examens à venir » (D7): the « Examen » RDV of the next seven days on the planning, soonest
 * first; a row opens the planning's lesson sheet in place. « Voir tous les examens » → RdvPermis
 * « Mes examens » with "planning.rdvpermis", else the planning's week filtered on « Examen ».
 */
export function UpcomingExamsList(props: LessonSheetData) {
  const { planning, todayKey, permissions } = props;
  const sheet = useLessonSheet(props);
  const now = Date.parse(planning.now);
  const exams = planning.lessons
    .filter((l) => motifsOf(l).includes("examen") && ACTIVE.has(l.status) && Date.parse(l.start) >= now && Date.parse(l.start) < now + EXAM_WINDOW_DAYS * DAY_MS)
    .sort((a, b) => a.start.localeCompare(b.start));
  const shown = exams.slice(0, MAX_ROWS);
  const allHref = permissions.canRdvPermis
    ? rdvPermisHref("examens")
    : agendaHref({ view: "semaine", date: todayKey, instructor: ALL_INSTRUCTORS, motif: "examen", rdv: null });

  return (
    <DashboardCard labelledBy="examens-a-venir">
      <DashboardCardHeader id="examens-a-venir" icon={GraduationCap} title="Examens à venir" chip={`${EXAM_WINDOW_DAYS} jours`} chipLabel="à venir" />
      <div className="flex-1 px-5 pt-3 pb-4 sm:px-6">
        <p className="flex items-baseline gap-2 text-ink-muted">
          <span className="text-3xl leading-none font-extrabold tracking-[-0.02em] text-ink tabular-nums">{exams.length}</span>
          <span className="text-sm font-medium">{exams.length > 1 ? "examens au planning" : "examen au planning"}</span>
        </p>
        {exams.length === 0 ? (
          <p className="mt-3 text-sm text-ink-muted">Aucun examen au planning dans les {EXAM_WINDOW_DAYS} prochains jours.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {shown.map((lesson) => {
              const name = `${lesson.student.firstName} ${lesson.student.lastName}`;
              const details = `${motifsLabel(lesson)} · ${when(lesson.start)}`;
              return (
                <li key={lesson.id}>
                  <button
                    type="button"
                    data-lesson-id={lesson.id}
                    onClick={() => sheet.openLesson(lesson.id)}
                    aria-haspopup="dialog"
                    className={cn(
                      "group flex w-full items-start gap-3 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-subtle",
                      sheet.selectedId === lesson.id && "bg-brand-soft",
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold break-words text-ink">{name}</span>
                      <span className="mt-0.5 block text-sm text-ink-muted">{details}</span>
                      <span className="mt-0.5 block text-xs text-ink-subtle">{lesson.instructor ? `Avec ${instructorLabel(lesson)}` : instructorLabel(lesson)}</span>
                      {lesson.status !== "confirme" && (
                        <span className="mt-1.5 block">
                          <StatusPill lesson={lesson} />
                        </span>
                      )}
                    </span>
                    <ArrowUpRight className="mt-0.5 size-4 shrink-0 text-ink-subtle group-hover:text-brand" aria-hidden />
                    <span className="sr-only">: ouvrir la fiche du rendez-vous</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {exams.length > shown.length && (
          <p className="mt-2 px-2 text-sm text-ink-muted">
            Et {countOf(exams.length - shown.length, "autre examen", "autres examens")} cette semaine.
          </p>
        )}
      </div>
      <CardFooterLink href={allHref}>Voir tous les examens</CardFooterLink>
      {sheet.dialogs}
    </DashboardCard>
  );
}
