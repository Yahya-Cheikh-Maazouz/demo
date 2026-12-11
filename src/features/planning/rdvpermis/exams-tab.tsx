// « Mes examens » (server): KPIs, the connector state, the NEPH correspondences and the next
// exams. Render inside <Suspense>.

import Link from "next/link";
import { CalendarPlus, CalendarX, FileClock, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getRdvPermisExams } from "@/lib/api/rdvpermis";
import { formatDayOfMonth, formatMonthShort, formatRelativeDay, formatTime } from "@/lib/format";
import type { RdvPermisUpcomingExam } from "@/lib/rdvpermis-types";
import { ConnectorTest } from "./connector-test";
import { CorrespondenceTable } from "./correspondence-table";
import { planningDayHref, rdvPermisHref } from "./href";

function Kpi({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface px-3 py-2">
      <dt className="text-xs font-semibold text-ink-muted">{label}</dt>
      <dd className="text-xl leading-tight font-extrabold tracking-tight text-ink tabular-nums">{value}</dd>
      <dd className="text-xs text-ink-subtle">{detail}</dd>
    </div>
  );
}

function UpcomingExam({ exam, now }: { exam: RdvPermisUpcomingExam; now: string }) {
  const place = exam.convocation
    ? `Convocation ${formatTime(exam.convocation)} · passage ${formatTime(exam.start)} · ${exam.centreName ?? "centre fictif"}`
    : `${formatTime(exam.start)} · RDV pris depuis le planning`;
  return (
    <li className="flex gap-2.5 py-1.5">
      <span aria-hidden className="flex w-10 shrink-0 flex-col items-center justify-center rounded-lg bg-brand-soft py-1 text-brand">
        <span className="text-base leading-none font-extrabold tabular-nums">{formatDayOfMonth(exam.start)}</span>
        <span className="text-[0.65rem] font-bold uppercase">{formatMonthShort(exam.start).replace(".", "")}</span>
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-ink">
          {exam.studentName} · Permis {exam.permis}
        </p>
        <p className="text-xs text-ink-muted">
          <time dateTime={exam.start}>{formatRelativeDay(exam.start, now)}</time> · {place}
          {exam.instructorName && ` · avec ${exam.instructorName}`}
        </p>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {exam.kind === "brouillon" ? (
            <Badge tone="info" icon={FileClock}>
              Brouillon local
            </Badge>
          ) : (
            <Badge tone="neutral" icon={CalendarPlus}>
              Hors RdvPermis
            </Badge>
          )}
          {exam.onPlanning ? (
            exam.lessonId && (
              <Link
                href={planningDayHref(exam.start, exam.lessonId)}
                className="inline-flex h-11 items-center rounded-lg px-2 text-xs font-semibold text-brand underline-offset-2 hover:underline lg:h-6"
              >
                Voir sur le planning
              </Link>
            )
          ) : (
            <Badge tone="warning" icon={CalendarX}>
              RDV retiré du planning
            </Badge>
          )}
        </div>
      </div>
    </li>
  );
}

export async function ExamsTab() {
  const exams = await getRdvPermisExams();
  const { kpis } = exams;
  const lastTestLabel = exams.lastConnectorTest
    ? `${formatRelativeDay(exams.lastConnectorTest, exams.now).toLowerCase()} à ${formatTime(exams.lastConnectorTest)}`
    : null;

  const heading = (
    <>
      <h3 id="rdvpermis-correspondances" className="text-base font-bold text-ink">
        Élèves et numéros NEPH
      </h3>
      <p className="text-xs text-ink-muted">Un NEPH qui ne passe pas le contrôle de format reste «&nbsp;À contrôler&nbsp;»&nbsp;: l&apos;élève ne peut pas prendre de place.</p>
    </>
  );

  return (
    <div className="space-y-3">
      <h3 className="sr-only">Mes examens</h3>
      {/* One banner, like the dashboard: the pending access (also the « Accès API » KPI) and the demo rule, then the connector test. */}
      <div className="flex flex-col gap-2 rounded-xl border border-info/25 bg-info-soft px-3 py-2 lg:flex-row lg:items-center lg:justify-between">
        <p className="flex min-w-0 items-start gap-2 text-xs text-ink-muted">
          <ShieldCheck className="size-4 shrink-0 text-info" aria-hidden />
          <span>
            <span className="font-semibold text-ink">Mode préparation sécurisé.</span> Accès éditeur RdvPermis en attente : les réservations créent
            seulement des brouillons locaux et des RDV sur votre planning.
          </span>
        </p>
        <div className="shrink-0 lg:max-w-md">
          <ConnectorTest lastTestLabel={lastTestLabel} />
        </div>
      </div>

      <dl className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label="Élèves avec NEPH"
          value={`${kpis.studentsWithNeph} / ${kpis.studentsTotal}`}
          detail={`${kpis.readyCorrespondences} correspondance${kpis.readyCorrespondences > 1 ? "s" : ""} prête${kpis.readyCorrespondences > 1 ? "s" : ""}`}
        />
        <Kpi label="Examens planifiés" value={String(kpis.plannedExams)} detail="RDV « Examen » à venir sur le planning" />
        <Kpi label="Brouillons locaux" value={String(kpis.localDrafts)} detail="Non transmis" />
        <Kpi label="Accès API" value="En attente" detail="Habilitation éditeur requise" />
      </dl>

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_24rem] xl:items-start">
        <section aria-labelledby="rdvpermis-correspondances" className="space-y-2 rounded-2xl border border-line p-3">
          {exams.correspondences ? (
            <CorrespondenceTable rows={exams.correspondences} heading={heading} />
          ) : (
            <>
              <div>{heading}</div>
              <p className="text-sm text-ink-muted">Les correspondances NEPH demandent l&apos;accès aux dossiers élèves.</p>
            </>
          )}
        </section>

        <section aria-labelledby="rdvpermis-prochains" className="space-y-1 rounded-2xl border border-line p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="rdvpermis-prochains" className="text-base font-bold text-ink">
              Prochains examens
            </h3>
            <ButtonLink href={rdvPermisHref("reserver")} size="sm" className="lg:h-9" icon={<CalendarPlus className="size-4" aria-hidden />}>
              Réserver
            </ButtonLink>
          </div>
          {exams.upcoming.length === 0 ? (
            <p className="py-3 text-sm text-ink-muted">Aucun examen à venir. Ajoutez des places depuis « Réserver ».</p>
          ) : (
            <ul className="divide-y divide-line">
              {exams.upcoming.map((exam) => (
                <UpcomingExam key={`${exam.kind}-${exam.id}`} exam={exam} now={exams.now} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

export function ExamsTabSkeleton() {
  return (
    <div className="space-y-3">
      <Skeleton className="h-14 rounded-xl" />
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-16 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <Skeleton className="h-96 rounded-2xl" />
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    </div>
  );
}
