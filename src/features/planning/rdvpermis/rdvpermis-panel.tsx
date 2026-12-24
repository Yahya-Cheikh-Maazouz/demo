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
    <div className="space-y-3 rounded-2xl border border-line/80 bg-surface p-3 shadow-card sm:p-4">
      <div className="flex gap-1 border-b border-line pb-2">
        {RDVPERMIS_TABS.map((t) => (
          <Skeleton key={t.tab} className="h-9 w-28 rounded-lg" />
        ))}
      </div>
      {tab === "reserver" ? <ReserveTabSkeleton /> : tab === "examens" ? <ExamsTabSkeleton /> : <SlipsTabSkeleton />}
    </div>
  );
}

export async function RdvPermisPanel({ tab, searchParams = {} }: Props) {
  const user = await getStaffUser();
  if (!can(user, "planning.rdvpermis")) return <AccessDenied what="aux fonctions RdvPermis" />;

  return (
    <section aria-labelledby="rdvpermis-titre" className="space-y-3 rounded-2xl border border-line/80 bg-surface p-3 shadow-card sm:p-4">
      <h2 id="rdvpermis-titre" className="sr-only">
        RdvPermis
      </h2>
      {/* The demo notice sits in the tab row on a wide screen; above the tabs when it wraps, so the tabs stay on the line. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line">
        <nav aria-label="RdvPermis" className="-mx-1 overflow-x-auto px-1">
          <ul className="flex w-max gap-1">
            {RDVPERMIS_TABS.map((t) => (
              <li key={t.tab}>
                <Link
                  href={rdvPermisHref(t.tab)}
                  aria-current={t.tab === tab ? "page" : undefined}
                  className={cn(
                    "-mb-px inline-flex h-(--button-height) items-center border-b-2 px-3 text-sm font-semibold transition-colors",
                    t.tab === tab ? "border-brand text-brand" : "border-transparent text-ink-muted hover:border-line-strong hover:text-ink",
                  )}
                >
                  {t.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <p className="flex items-start gap-1.5 rounded-xl bg-info-soft px-2.5 py-1 text-xs font-medium text-ink max-xl:order-first max-xl:basis-full xl:ml-auto">
          <FlaskConical className="mt-px size-3.5 shrink-0 text-info" aria-hidden />
          Mode démonstration : créneaux fictifs et brouillons locaux. Aucune donnée n&apos;est transmise.
        </p>
      </div>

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
