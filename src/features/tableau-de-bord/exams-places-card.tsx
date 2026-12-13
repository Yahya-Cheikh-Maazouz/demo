import { ArrowRight, CalendarCheck, Info } from "lucide-react";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/button";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getDashboardExamsPlaces } from "@/lib/api/tableau-de-bord";
import { plural } from "./links";
import { rdvPermisHref } from "../planning/rdvpermis/href";
import { DashboardCard, DashboardCardHeader, DashboardCardHeaderSkeleton, DashboardCardSkeleton } from "./card-header";

const HEADING_ID = "tdb-examens-places";

/**
 * « Examens et places » (D10, "planning.voir"): students ready without an exam and the local
 * RdvPermis drafts. The next planned exam is already shown in « Examens à venir » above; official
 * place and delay figures stay unavailable until the connector is enabled.
 * Render inside <Suspense fallback={<ExamsPlacesCardSkeleton />}>.
 */
export async function ExamsPlacesCard() {
  const data = await getDashboardExamsPlaces();
  if (!data) return null;
  const readyLabel = data.readyWithoutExam === 0
    ? "Aucun élève à planifier"
    : plural(data.readyWithoutExam, "élève prêt sans examen", "élèves prêts sans examen");

  return (
    <DashboardCard labelledBy={HEADING_ID}>
      <DashboardCardHeader
        id={HEADING_ID}
        icon={CalendarCheck}
        title="Examens et places"
        action={<span className="rounded-full bg-info-soft px-2 py-0.5 text-[11px] font-semibold text-info">Mode démo</span>}
      />
      <div className="flex flex-1 flex-col gap-2 p-3">
        <section className="rounded-lg border border-brand/20 bg-brand-soft/45 p-2.5" aria-label="Élèves à planifier">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="eyebrow">À planifier</p>
              <p className="mt-0.5 text-sm font-bold text-ink">{readyLabel}</p>
              <p className="mt-0.5 text-xs leading-tight text-ink-muted">
                {data.readyWithoutExam > 0 ? "Prêts, sans examen déjà programmé." : "Tous les élèves prêts ont un examen programmé."}
              </p>
            </div>
            {data.canOpenRdvPermis && (
              <ButtonLink
                href={rdvPermisHref("reserver")}
                size="sm"
                icon={<ArrowRight className="size-3.5" aria-hidden />}
                className="shrink-0"
              >
                {data.readyWithoutExam > 0 ? "Planifier" : "RdvPermis"}
              </ButtonLink>
            )}
          </div>
        </section>

        <dl className="grid grid-cols-2 gap-2">
          <Metric label="Brouillons locaux" value={data.drafts} />
          <Metric label="Places cette semaine" value={data.placesThisWeek ?? "À connecter"} />
          <Metric label="Délai moyen" value={data.averageDelayDays ?? "À connecter"} />
          <Metric label="Prochaine ouverture" value={data.nextOpening ?? "À connecter"} />
        </dl>

        <p className="mt-auto flex items-center gap-1.5 text-xs leading-tight text-ink-muted">
          <Info className="size-3.5 shrink-0 text-ink-subtle" aria-hidden />
          Les chiffres officiels seront disponibles après connexion.
        </p>
      </div>
    </DashboardCard>
  );
}

function Metric({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-subtle/45 px-2.5 py-2">
      <dt className="text-[11px] leading-tight text-ink-muted">{label}</dt>
      <dd className="mt-1 text-sm font-bold leading-tight text-ink tabular-nums">{value}</dd>
    </div>
  );
}

export function ExamsPlacesCardSkeleton() {
  return (
    <DashboardCardSkeleton>
      <LoadingLabel>Chargement des examens et places…</LoadingLabel>
      <DashboardCardHeaderSkeleton titleWidth="w-44" />
      <div className="grid flex-1 content-start gap-2 p-3">
        <Skeleton className="h-20 rounded-lg" />
        <div className="grid grid-cols-2 gap-2">
          {[0, 1, 2, 3].map((row) => <Skeleton key={row} className="h-12 rounded-lg" />)}
        </div>
      </div>
      <Skeleton className="mx-3 mb-3 h-4 w-56 max-w-[calc(100%-1.5rem)]" />
    </DashboardCardSkeleton>
  );
}
