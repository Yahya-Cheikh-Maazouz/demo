"use client";

import Link from "next/link";
import { ChevronDown, ChevronLeft, ChevronRight, Plus, Search, SlidersHorizontal } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { PlanningInstructor } from "@/lib/types";
import { ALL_INSTRUCTORS, isCurrentPeriod, periodLabel, shiftedDate, type AgendaQuery, type AgendaView } from "./agenda-range";

const STEP_LABELS: Record<AgendaView, [string, string]> = {
  semaine: ["Semaine précédente", "Semaine suivante"],
  jour: ["Jour précédent", "Jour suivant"],
  mois: ["Mois précédent", "Mois suivant"],
};

type AgendaToolbarProps = {
  query: AgendaQuery;
  todayKey: string;
  href: (patch: Partial<AgendaQuery>) => string;
  instructors: PlanningInstructor[];
  /** Instructor id or ALL_INSTRUCTORS. */
  instructorId: string;
  onInstructorChange: (instructorId: string) => void;
  canUnavailability: boolean;
  canCreate: boolean;
  onNewUnavailability: () => void;
  onNewLesson: () => void;
  studentQuery: string;
  onStudentQueryChange: (value: string) => void;
  showFreeSlots: boolean;
  onToggleFreeSlots: () => void;
};

/**
 * Date navigation (A01), instructor filter (A02) and the two creation buttons. Changing the view or
 * the period keeps the instructor and the legend filter (they are part of every link).
 */
export function AgendaToolbar({
  query,
  todayKey,
  href,
  instructors,
  instructorId,
  onInstructorChange,
  canUnavailability,
  canCreate,
  onNewUnavailability,
  onNewLesson,
  studentQuery,
  onStudentQueryChange,
  showFreeSlots,
  onToggleFreeSlots,
}: AgendaToolbarProps) {
  const [previousLabel, nextLabel] = STEP_LABELS[query.view];
  const control = "max-lg:h-11 lg:h-9 lg:gap-1 lg:px-2 lg:text-xs";
  const arrow = "flex size-11 shrink-0 lg:size-9 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-subtle hover:text-ink";

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1 rounded-xl border border-line bg-surface p-1 shadow-card xl:flex-nowrap">
      {/* Greyed out once today is on screen (client's review: an active button that does nothing). */}
      {isCurrentPeriod(query, todayKey) ? (
        <Button variant="secondary" size="sm" className={control} disabled>
          Aujourd&apos;hui
        </Button>
      ) : (
        <ButtonLink href={href({ date: todayKey, rdv: null })} variant="secondary" size="sm" className={control}>
          Aujourd&apos;hui
        </ButtonLink>
      )}
      <Link href={href({ date: shiftedDate(query, -1), rdv: null })} aria-label={previousLabel} className={arrow}>
        <ChevronLeft className="size-5" aria-hidden />
      </Link>
      <Link href={href({ date: shiftedDate(query, 1), rdv: null })} aria-label={nextLabel} className={arrow}>
        <ChevronRight className="size-5" aria-hidden />
      </Link>
      <h2 aria-live="polite" className="min-w-0 text-sm leading-4 font-extrabold tracking-[-0.01em] text-ink">
        {periodLabel(query)}
      </h2>
      <span className="sr-only">Filtres</span>
      <label
        className={cn(
          "relative flex h-11 w-44 max-w-full min-w-36 items-center gap-1.5 rounded-lg border border-line-strong bg-surface pl-2 text-xs lg:h-9 2xl:w-52",
          "focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/15",
        )}
      >
        <span className="sr-only 2xl:not-sr-only 2xl:font-bold 2xl:text-ink">Moniteur :</span>
        <select
          value={instructorId}
          onChange={(event) => onInstructorChange(event.target.value)}
          aria-label="Filtrer par moniteur"
          className="h-full min-w-0 flex-1 cursor-pointer appearance-none truncate rounded-r-lg bg-transparent pr-7 font-medium text-ink focus:outline-none"
        >
          <option value={ALL_INSTRUCTORS}>Tous les moniteurs</option>
          {instructors.map((instructor) => (
            <option key={instructor.id} value={instructor.id}>
              {instructor.firstName} {instructor.lastName}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2.5 size-4 text-ink-muted" aria-hidden />
      </label>
      {canUnavailability && (
        <Button
          variant="secondary"
          size="sm"
          className={control}
          onClick={onNewUnavailability}
          aria-haspopup="dialog"
          icon={<Plus className="size-4" aria-hidden />}
        >
          Indisponibilité
        </Button>
      )}
      <Button variant={showFreeSlots ? "primary" : "secondary"} size="sm" className={control} onClick={onToggleFreeSlots} aria-pressed={showFreeSlots} icon={<SlidersHorizontal className="size-4" aria-hidden />}>
        Créneaux libres
      </Button>
      <label className="relative flex h-11 min-w-32 flex-[1_1_9rem] items-center gap-1 rounded-lg border border-line-strong bg-canvas px-2 text-xs focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/15 lg:h-9 xl:ml-auto xl:max-w-64">
        <Search className="size-4 shrink-0 text-ink-muted" aria-hidden />
        <span className="sr-only">Rechercher un élève</span>
        <input
          value={studentQuery}
          onChange={(event) => onStudentQueryChange(event.target.value)}
          placeholder="Rechercher un élève"
          aria-label="Rechercher un élève dans le planning"
          className="min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-ink-muted"
        />
      </label>
      {canCreate && (
        <Button size="sm" className={control} onClick={onNewLesson} aria-haspopup="dialog" icon={<Plus className="size-4" aria-hidden />}>
          Nouveau RDV
        </Button>
      )}
    </div>
  );
}
