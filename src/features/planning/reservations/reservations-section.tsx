import Link from "next/link";
import { CalendarDays, History, MessageSquareText, type LucideIcon } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getBookingRules, getCodeSessions, getLessons } from "@/lib/api/eleve";
import { isReadOnly } from "@/lib/api/subscription-status";
import { cn } from "@/lib/cn";
import { getTenant } from "@/lib/tenant";
import { splitReservations, WRITE_TO_INSTRUCTOR_HREF, type ReservationView } from "./model";
import { ReservationsList } from "./reservations-list";

type ReservationsSectionProps = {
  view: ReservationView;
  /** Lesson just requested (?demande=): its row is highlighted. */
  highlightId: string | null;
  /** Links of the two tabs (the page keeps its other query parameters in them). */
  tabHrefs: { upcoming: string; history: string };
};

const TABS: Array<{ view: ReservationView; label: string; icon: LucideIcon }> = [
  { view: "upcoming", label: "À venir", icon: CalendarDays },
  { view: "history", label: "Historique", icon: History },
];

function SectionHeading() {
  return (
    <div className="min-w-0">
      <p className="eyebrow mb-2">Mes rendez-vous</p>
      <h2 className="text-xl leading-tight font-extrabold tracking-[-0.02em] text-ink sm:text-2xl">
        <span className="text-brand">3.</span> Mes réservations
      </h2>
    </div>
  );
}

/** Outlined in the brand colour like the client's mockup (own classes: cn does not merge Tailwind variants). */
function WriteToInstructor() {
  return (
    <Link
      href={WRITE_TO_INSTRUCTOR_HREF}
      className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-brand/30 bg-brand-soft/40 px-4 text-sm font-semibold whitespace-nowrap text-brand transition-colors duration-150 hover:bg-brand-soft active:scale-[0.98]"
    >
      <MessageSquareText className="size-4" aria-hidden />
      Écrire à votre moniteur
    </Link>
  );
}

/**
 * Section 3 « Mes réservations » of the student planning (client's mockups of 18 Nov 2026): ONE
 * list of the driving lessons, mock exams, exams and code sessions the student registered to,
 * « À venir » (soonest first) / « Historique » (latest first), each row opening « Détails du
 * rendez-vous » with the cancellation process. Render inside <Suspense> and inside the page's
 * <PlanningFeedbackProvider> (the confirmations are announced there).
 */
export async function ReservationsSection({ view, highlightId, tabHrefs }: ReservationsSectionProps) {
  const [lessons, codeSessions, rules, readOnly, tenant] = await Promise.all([
    getLessons(),
    getCodeSessions(),
    getBookingRules(),
    isReadOnly(),
    getTenant(),
  ]);
  const { now } = lessons;
  const split = splitReservations(
    [...lessons.upcoming, ...lessons.history],
    [...codeSessions.upcoming, ...codeSessions.history],
    now,
  );
  const items = view === "history" ? split.history : split.upcoming;

  return (
    <Card id="mes-rendez-vous" className="scroll-mt-24 p-5 sm:p-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:gap-6">
          <SectionHeading />
          <nav aria-label="Affichage des réservations">
            <ul className="inline-grid grid-cols-2 gap-1 rounded-2xl bg-subtle p-1">
              {TABS.map((tab) => {
                const active = tab.view === view;
                const count = tab.view === "history" ? split.history.length : split.upcoming.length;
                return (
                  <li key={tab.view}>
                    <Link
                      href={tab.view === "history" ? tabHrefs.history : tabHrefs.upcoming}
                      scroll={false}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors",
                        active ? "bg-surface text-brand shadow-card" : "text-ink-muted hover:text-ink",
                      )}
                    >
                      <tab.icon className={cn("size-4", active ? "text-brand" : "text-ink-subtle")} aria-hidden />
                      {tab.label}
                      <span className="text-xs text-ink-subtle tabular-nums">
                        {count}
                        <span className="sr-only"> rendez-vous</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
        <div className="shrink-0">
          <WriteToInstructor />
        </div>
      </div>

      {items.length === 0 ? (
        <EmptyState
          className="mt-4 border-t border-line"
          icon={view === "history" ? History : CalendarDays}
          title={view === "history" ? "Pas encore d'historique" : "Aucun rendez-vous à venir"}
          description={
            view === "history"
              ? "Vos leçons effectuées, vos cours de code passés et vos annulations apparaîtront ici."
              : "Réservez une leçon ou inscrivez-vous à un cours de code : vos rendez-vous apparaîtront ici."
          }
          action={
            view === "upcoming" && !readOnly ? (
              <ButtonLink href="#reserver" variant="secondary" icon={<CalendarDays className="size-4" aria-hidden />}>
                Réserver une leçon
              </ButtonLink>
            ) : undefined
          }
        />
      ) : (
        <ReservationsList
          items={items}
          now={now}
          highlightId={highlightId}
          policy={rules.lateCancellationPolicy}
          agencyPhone={tenant?.phone ?? null}
          readOnly={readOnly}
        />
      )}
    </Card>
  );
}

/** Same frame as the loaded section: heading, tabs, button, then four 76px rows. */
export function ReservationsSectionSkeleton() {
  return (
    <Card id="mes-rendez-vous" className="scroll-mt-24 p-5 sm:p-6">
      <LoadingLabel>Chargement de vos réservations…</LoadingLabel>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:gap-6">
          <div>
            <Skeleton className="mb-2 h-3 w-32" />
            <Skeleton className="h-7 w-56 max-w-full sm:h-8" />
          </div>
          <Skeleton className="h-13 w-64 rounded-2xl" />
        </div>
        <Skeleton className="h-11 w-56 rounded-xl" />
      </div>
      <ul className="mt-4 divide-y divide-line border-t border-line">
        {[0, 1, 2, 3].map((i) => (
          <li key={i} className="flex items-center gap-3 px-2 py-4.5 sm:gap-5 sm:px-3">
            <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-5">
              <Skeleton className="h-5 w-28 sm:w-36" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-5 w-24" />
                <Skeleton className="h-4 w-52 max-w-full" />
              </div>
              <Skeleton className="h-6 w-28 rounded-full" />
            </div>
            <Skeleton className="size-10 rounded-full" />
          </li>
        ))}
      </ul>
    </Card>
  );
}
