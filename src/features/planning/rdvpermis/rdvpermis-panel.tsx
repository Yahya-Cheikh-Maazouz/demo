// The « RdvPermis » view of the staff planning (decision P8), demo mode: sub-tabs Réserver ·
// Mes examens · Bordereaux (/gestion/planning?vue=rdvpermis&onglet=…) under a permanent banner.
// Async server component: render it inside <Suspense> (each tab has its own skeleton inside).

import { Suspense } from "react";
import Link from "next/link";
import { FlaskConical } from "lucide-react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getStaffUser } from "@/lib/api/gestion";
import { cn } from "@/lib/cn";
import { can } from "@/lib/permissions";
import type { RdvPermisTab } from "@/lib/rdvpermis-types";
import { ExamsTab, ExamsTabSkeleton } from "./exams-tab";
import { RDVPERMIS_TABS, rdvPermisHref, rdvPermisQuery } from "./href";
import { ReserveTab, ReserveTabSkeleton } from "./reserve-tab";
import { SlipsTab, SlipsTabSkeleton } from "./slips-tab";

export { parseRdvPermisTab } from "./href";

type Props = {
  tab: RdvPermisTab;
  /** The page's search params: « Réserver » reads its filters there (permis, departement, centre, semaine). */
  searchParams?: Record<string, string | string[] | undefined>;
};

function TabSkeleton({ tab }: { tab: RdvPermisTab }) {
  return (
    <>
      <LoadingLabel>Chargement de RdvPermis…</LoadingLabel>
      {tab === "reserver" ? <ReserveTabSkeleton /> : tab === "examens" ? <ExamsTabSkeleton /> : <SlipsTabSkeleton />}
    </>
  );
}

/** The panel while the page reads the session: its frame, sub-tabs, banner and the tab's own skeleton. */
export function RdvPermisPanelSkeleton({ tab }: { tab: RdvPermisTab }) {
  return (
    <div className="space-y-5 rounded-3xl border border-line/80 bg-surface p-4 shadow-card sm:p-5">
      <div className="flex gap-1 border-b border-line pb-2">
        {RDVPERMIS_TABS.map((t) => (
          <Skeleton key={t.tab} className="h-9 w-28 rounded-lg" />
        ))}
      </div>
      <Skeleton className="h-12 rounded-2xl" />
      {tab === "reserver" ? <ReserveTabSkeleton /> : tab === "examens" ? <ExamsTabSkeleton /> : <SlipsTabSkeleton />}
    </div>
  );
}

export async function RdvPermisPanel({ tab, searchParams = {} }: Props) {
  const user = await getStaffUser();
  if (!can(user, "planning.rdvpermis")) return <AccessDenied what="aux fonctions RdvPermis" />;

  return (
    <section aria-labelledby="rdvpermis-titre" className="space-y-5 rounded-3xl border border-line/80 bg-surface p-4 shadow-card sm:p-5">
      <h2 id="rdvpermis-titre" className="sr-only">
        RdvPermis
      </h2>
      <nav aria-label="RdvPermis" className="-mx-1 overflow-x-auto border-b border-line px-1">
        <ul className="flex w-max gap-1">
          {RDVPERMIS_TABS.map((t) => (
            <li key={t.tab}>
              <Link
                href={rdvPermisHref(t.tab)}
                aria-current={t.tab === tab ? "page" : undefined}
                className={cn(
                  "-mb-px inline-flex h-11 items-center border-b-2 px-3.5 text-sm font-semibold transition-colors",
                  t.tab === tab ? "border-brand text-brand" : "border-transparent text-ink-muted hover:border-line-strong hover:text-ink",
                )}
              >
                {t.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <p className="flex items-start gap-2.5 rounded-2xl border border-info/25 bg-info-soft px-4 py-3 text-sm font-medium text-ink">
        <FlaskConical className="mt-0.5 size-4 shrink-0 text-info" aria-hidden />
        Mode démonstration : créneaux fictifs et brouillons locaux. Aucune donnée n&apos;est transmise.
      </p>

      <Suspense key={tab} fallback={<TabSkeleton tab={tab} />}>
        {tab === "reserver" ? (
          <ReserveTab query={rdvPermisQuery(searchParams)} />
        ) : tab === "examens" ? (
          <ExamsTab />
        ) : (
          <SlipsTab canPrintPrefilled={can(user, "eleves.voir")} />
        )}
      </Suspense>
    </section>
  );
}
