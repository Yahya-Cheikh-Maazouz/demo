import Link from "next/link";
import { CalendarCheck, Info } from "lucide-react";
import type { ReactNode } from "react";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getDashboardExamsPlaces } from "@/lib/api/tableau-de-bord";
import { formatDayMonthShort, formatTime, formatWeekdayShort } from "@/lib/format";
import { planningDayHref, rdvPermisHref } from "../planning/rdvpermis/href";
import { DashboardCard, DashboardCardHeader, DashboardCardHeaderSkeleton, DashboardCardSkeleton, NotAvailable } from "./card-header";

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
      <DashboardCardHeader id={HEADING_ID} icon={CalendarCheck} title="Examens et places"
        action={data.canOpenRdvPermis && <Link href={rdvPermisHref("reserver")} className="inline-flex min-h-6 items-center rounded-sm text-xs font-semibold text-brand underline-offset-2 hover:underline focus-visible:underline">RdvPermis</Link>}
      />
      {/* The rows share the height the card is given by its row, instead of leaving it blank below. */}
      <dl className="mt-1.5 flex flex-1 flex-col divide-y divide-line px-3 *:flex-1">
        <Row term="Élèves prêts sans examen planifié">{data.readyWithoutExam}</Row>
        <Row term="Prochain examen au planning">
          {next ? (
            <Link
              href={planningDayHref(next.start, next.lessonId)}
              className="-mx-1.5 inline-flex flex-col items-end rounded-lg px-1.5 py-0.5 hover:bg-brand-soft"
            >
              <span className="text-ink">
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
      <p className="flex items-center gap-1 px-3 py-1 text-xs text-ink-muted">
        <Info className="size-3.5 shrink-0 text-ink-subtle" aria-hidden />
        Mode démo · Chiffres officiels indisponibles.
      </p>
    </DashboardCard>
  );
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 py-1 leading-tight">
      <dt className="text-sm text-ink-muted">{term}</dt>
      <dd className="min-w-0 text-right text-sm font-bold text-ink tabular-nums">{children}</dd>
    </div>
  );
}

export function ExamsPlacesCardSkeleton() {
  return (
    <DashboardCardSkeleton>
      <LoadingLabel>Chargement des examens et places…</LoadingLabel>
      <DashboardCardHeaderSkeleton titleWidth="w-44" />
      <div className="mt-1.5 divide-y divide-line px-3">
        {[0, 1, 2, 3, 4].map((row) => (
          <div key={row} className="flex items-center justify-between gap-2 py-1 leading-tight">
            <Skeleton className="h-4 w-48 max-w-[70%]" />
            <Skeleton className="h-4 w-10" />
          </div>
        ))}
      </div>
      <Skeleton className="mx-3 my-1 h-4" />
    </DashboardCardSkeleton>
  );
}
