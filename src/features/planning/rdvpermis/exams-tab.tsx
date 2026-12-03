// « Mes examens » (server): KPIs, the connector state, the NEPH correspondences and the next
// exams. Render inside <Suspense>.

import Link from "next/link";
import { CalendarPlus, CalendarX, Clock3, FileClock, ShieldCheck, TriangleAlert } from "lucide-react";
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
    <div className="rounded-2xl border border-line bg-surface px-4 py-3">
      <dt className="text-sm font-semibold text-ink-muted">{label}</dt>
      <dd className="mt-0.5 text-2xl font-extrabold tracking-tight text-ink tabular-nums">{value}</dd>
      <dd className="text-xs text-ink-subtle">{detail}</dd>
    </div>
  );
}

function UpcomingExam({ exam, now }: { exam: RdvPermisUpcomingExam; now: string }) {
  const place = exam.convocation
    ? `Convocation ${formatTime(exam.convocation)} · passage ${formatTime(exam.start)} · ${exam.centreName ?? "centre fictif"}`
    : `${formatTime(exam.start)} · RDV pris depuis le planning`;
  return (
    <li className="flex gap-3 py-3">
      <span aria-hidden className="flex w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-brand-soft py-1.5 text-brand">
        <span className="text-lg leading-none font-extrabold tabular-nums">{formatDayOfMonth(exam.start)}</span>
        <span className="text-[0.7rem] font-bold uppercase">{formatMonthShort(exam.start).replace(".", "")}</span>
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-semibold text-ink">
          {exam.studentName} · Permis {exam.permis}
        </p>
        <p className="text-sm text-ink-muted">
          <time dateTime={exam.start}>{formatRelativeDay(exam.start, now)}</time> · {place}
          {exam.instructorName && ` · avec ${exam.instructorName}`}
        </p>
        <div className="flex flex-wrap items-center gap-2">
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
                className="inline-flex h-11 items-center rounded-xl px-2 text-sm font-semibold text-brand underline-offset-2 hover:underline"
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

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-subtle/60 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-lg font-extrabold tracking-tight text-ink">Mes examens</h3>
          <p className="text-sm text-ink-muted">Examens de démonstration et brouillons locaux.</p>
        </div>
        <p className="inline-flex items-center gap-2.5 self-start rounded-2xl border border-warning/30 bg-warning-soft px-3.5 py-2 sm:self-auto">
          <Clock3 className="size-4 shrink-0 text-warning" aria-hidden />
          <span>
            <span className="block text-xs font-semibold text-ink-muted">Connexion officielle</span>
            <span className="block text-sm font-bold text-ink">Accès en attente</span>
          </span>
        </p>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-info/25 bg-info-soft p-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex gap-3">
          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-info" aria-hidden />
          <div>
            <p className="font-semibold text-ink">Mode préparation sécurisé</p>
            <p className="text-sm text-ink-muted">Accès éditeur RdvPermis en attente. Aucune donnée n&apos;est transmise.</p>
          </div>
        </div>
        <div className="sm:max-w-sm sm:text-right">
          <ConnectorTest lastTestLabel={lastTestLabel} />
        </div>
      </div>

      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label="Élèves avec NEPH"
          value={`${kpis.studentsWithNeph} / ${kpis.studentsTotal}`}
          detail={`${kpis.readyCorrespondences} correspondance${kpis.readyCorrespondences > 1 ? "s" : ""} prête${kpis.readyCorrespondences > 1 ? "s" : ""}`}
        />
        <Kpi label="Examens planifiés" value={String(kpis.plannedExams)} detail="RDV « Examen » à venir sur le planning" />
        <Kpi label="Brouillons locaux" value={String(kpis.localDrafts)} detail="Non transmis" />
        <Kpi label="Accès API" value="En attente" detail="Habilitation éditeur requise" />
      </dl>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] xl:items-start">
        <section aria-labelledby="rdvpermis-correspondances" className="space-y-3 rounded-2xl border border-line p-4">
          <div>
            <p className="eyebrow">Correspondances</p>
            <h3 id="rdvpermis-correspondances" className="text-base font-bold text-ink">
              Élèves et numéros NEPH
            </h3>
            <p className="text-sm text-ink-muted">
              Préparez l&apos;association avant la première synchronisation officielle. Un NEPH qui ne passe pas le contrôle de format reste « À
              contrôler » et l&apos;élève ne peut pas prendre de place.
            </p>
          </div>
          {exams.correspondences ? (
            <CorrespondenceTable rows={exams.correspondences} />
          ) : (
            <p className="text-sm text-ink-muted">Les correspondances NEPH demandent l&apos;accès aux dossiers élèves.</p>
          )}
        </section>

        <section aria-labelledby="rdvpermis-prochains" className="space-y-2 rounded-2xl border border-line p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="eyebrow">Agenda</p>
              <h3 id="rdvpermis-prochains" className="text-base font-bold text-ink">
                Prochains examens
              </h3>
              <p className="text-sm text-ink-muted">Brouillons de démonstration et examens du planning.</p>
            </div>
            <ButtonLink href={rdvPermisHref("reserver")} size="md" icon={<CalendarPlus className="size-4" aria-hidden />}>
              Préparer une réservation
            </ButtonLink>
          </div>
          {exams.upcoming.length === 0 ? (
            <p className="py-4 text-sm text-ink-muted">Aucun examen à venir. Ajoutez des places depuis « Réserver ».</p>
          ) : (
            <ul className="divide-y divide-line">
              {exams.upcoming.map((exam) => (
                <UpcomingExam key={`${exam.kind}-${exam.id}`} exam={exam} now={exams.now} />
              ))}
            </ul>
          )}
        </section>
      </div>

      <p className="flex items-start gap-2 text-sm text-ink-muted">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
        Les réservations créent uniquement des brouillons locaux et des RDV sur votre planning tant que l&apos;accès officiel n&apos;est pas ouvert.
      </p>
    </div>
  );
}

export function ExamsTabSkeleton() {
  return (
    <div className="space-y-5">
      <Skeleton className="h-20 rounded-2xl" />
      <Skeleton className="h-20 rounded-2xl" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-2xl" />
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <Skeleton className="h-96 rounded-2xl" />
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    </div>
  );
}
