import Link from "next/link";
import { CalendarCheck, Info } from "lucide-react";
import type { ReactNode } from "react";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getDashboardExamsPlaces } from "@/lib/api/tableau-de-bord";
import { formatDayMonthShort, formatTime, formatWeekdayShort } from "@/lib/format";
import { planningDayHref, rdvPermisHref } from "../planning/rdvpermis/href";
import { CardFooterLink, DashboardCard, DashboardCardHeader, DashboardCardHeaderSkeleton, DashboardCardSkeleton, NotAvailable } from "./card-header";

const HEADING_ID = "tdb-examens-places";

/**
 * « Examens et places » (D10, "planning.voir"): students ready without an exam, the next exam on
 * the planning, the local RdvPermis drafts; places, delays and openings stay « — » (no connector to
 * RdvPermis / ANTS: simulation only). « Ouvrir RdvPermis » with "planning.rdvpermis".
 * Render inside <Suspense fallback={<ExamsPlacesCardSkeleton />}>.
 */
export async function ExamsPlacesCard() {
  const data = await getDashboardExamsPlaces();
  if (!data) return null;
  const next = data.nextExam;

  return (
    <DashboardCard labelledBy={HEADING_ID}>
      <DashboardCardHeader id={HEADING_ID} icon={CalendarCheck} title="Examens et places" />
      <dl className="mt-3 divide-y divide-line px-5 sm:px-6">
        <Row term="Élèves prêts sans examen planifié">{data.readyWithoutExam}</Row>
        <Row term="Prochain examen au planning">
          {next ? (
            <Link
              href={planningDayHref(next.start, next.lessonId)}
              className="-mx-1.5 inline-flex flex-col items-end rounded-lg px-1.5 py-0.5 hover:bg-brand-soft"
            >
              <span className="whitespace-nowrap text-ink">
                {formatWeekdayShort(next.start)} {formatDayMonthShort(next.start)} · {formatTime(next.start)}
              </span>
              <span className="text-xs font-semibold text-ink-muted">{next.studentName}</span>
              <span className="sr-only"> : voir sur le planning</span>
            </Link>
          ) : (
            <span className="font-semibold text-ink-muted">Aucun</span>
          )}
        </Row>
        <Row term="Brouillons RdvPermis">{data.drafts}</Row>
        <Row term="Places obtenues cette semaine">
          {data.placesThisWeek ?? <NotAvailable />}
        </Row>
        {/* Both null until a connector to RdvPermis / ANTS exists (the payload types say so). */}
        <Row term="Délai moyen et prochaine ouverture">
          <NotAvailable />
        </Row>
      </dl>
      <p className="flex items-start gap-2 px-5 pt-2 pb-4 text-sm text-ink-muted sm:px-6">
        <Info className="mt-0.5 size-4 shrink-0 text-ink-subtle" aria-hidden />
        Les chiffres officiels de réservation sont indisponibles : RdvPermis fonctionne en démonstration, sans connexion.
      </p>
      {data.canOpenRdvPermis && <CardFooterLink href={rdvPermisHref("reserver")}>Ouvrir RdvPermis</CardFooterLink>}
    </DashboardCard>
  );
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 py-2">
      <dt className="text-sm text-ink-muted">{term}</dt>
      <dd className="shrink-0 text-right text-sm font-bold text-ink tabular-nums">{children}</dd>
    </div>
  );
}

export function ExamsPlacesCardSkeleton() {
  return (
    <DashboardCardSkeleton>
      <LoadingLabel>Chargement des examens et places…</LoadingLabel>
      <DashboardCardHeaderSkeleton titleWidth="w-44" />
      <div className="mt-3 divide-y divide-line px-5 sm:px-6">
        {[0, 1, 2, 3, 4].map((row) => (
          <div key={row} className="flex min-h-11 items-center justify-between gap-3 py-2">
            <Skeleton className="h-4 w-48 max-w-[70%]" />
            <Skeleton className="h-4 w-10" />
          </div>
        ))}
      </div>
      <Skeleton className="mx-5 mt-2 mb-4 h-8 sm:mx-6" />
      <div className="mt-auto border-t border-line px-5 py-4 sm:px-6">
        <Skeleton className="h-4 w-36" />
      </div>
    </DashboardCardSkeleton>
  );
}
