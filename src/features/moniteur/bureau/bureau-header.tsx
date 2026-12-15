// Header of the « Vue Bureau » (M4): who the instructor is, the tracks taught, the vehicle, what
// the server knows of the tablet, then the 4 KPIs of the week (hours, active students, sessions to
// prepare, pedagogical alerts). The real sync replaces the prototype's « Simuler » button.

import Link from "next/link";
import { CarFront, ChevronRight, ClipboardList, Clock3, TabletSmartphone, TriangleAlert, Users, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { TONE_BORDER, TONE_SOFT } from "@/components/ui/tone";
import { cn } from "@/lib/cn";
import { formatHours, initials } from "@/lib/format";
import { FILIERE_LABELS } from "@/lib/pedagogy";
import { loadInstructorOffice } from "./data";
import { ALERT_ICONS, plural, tabletStatusView, vehicleLabel } from "./meta";
import { Bar } from "./pieces";
import { BUREAU_STUDENTS_PATH, planningHref, studentsHref } from "./params";

function Kpi({
  icon: Icon,
  label,
  href,
  hrefLabel,
  children,
}: {
  icon: LucideIcon;
  label: string;
  href?: string;
  /** Visible text of the link, read with the KPI's label. */
  hrefLabel?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col rounded-2xl border border-line bg-surface p-4">
      <dt className="flex items-center gap-2 text-xs font-semibold text-ink-muted">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
          <Icon className="size-4" aria-hidden />
        </span>
        {label}
      </dt>
      {/* Centred in the room the row's tallest KPI leaves, instead of a blank band under it. */}
      <dd className="mt-2 flex min-w-0 flex-1 flex-col justify-center">{children}</dd>
      {href && hrefLabel && (
        <dd className="mt-2">
          <Link
            href={href}
            className="-mx-2 inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-brand hover:bg-brand-soft"
          >
            {hrefLabel}
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        </dd>
      )}
    </div>
  );
}

const big = "text-2xl font-extrabold tracking-[-0.02em] text-ink tabular-nums";

/** The identity card and the KPIs. Render inside <Suspense> after the "planning.voir" check. */
export async function BureauHeader() {
  const office = await loadInstructorOffice();
  const { profile, kpis, alerts, tablet, now } = office;
  const { instructor } = profile;
  const name = `${instructor.firstName} ${instructor.lastName}`;
  const tabletView = tabletStatusView(tablet, now);
  const donePart = kpis.plannedHours > 0 ? Math.round((kpis.doneHours / kpis.plannedHours) * 100) : 0;
  const alertWords = [
    kpis.affiSoon > 0 ? plural(kpis.affiSoon, "AFFI proche", "AFFI proches") : null,
    kpis.examSoon > 0 ? plural(kpis.examSoon, "examen à venir", "examens à venir") : null,
  ].filter(Boolean);

  return (
    <Card className="mb-5 p-4 sm:p-5 lg:mb-3">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <Avatar initials={initials(instructor.firstName, instructor.lastName)} size="lg" solid className="hidden sm:inline-flex" />
          <div className="min-w-0">
            <p className="eyebrow">Vue Bureau</p>
            <h1 className="mt-1 text-2xl leading-tight font-extrabold tracking-[-0.03em] text-ink sm:text-3xl">{name}</h1>
            <ul aria-label="Filières enseignées" className="mt-2 flex flex-wrap gap-1.5">
              {profile.licenceTypes.map((filiere) => (
                <li key={filiere}>
                  <span className={cn("inline-flex rounded-full px-2.5 py-1 text-xs font-semibold", TONE_SOFT.brand)} title={FILIERE_LABELS[filiere]}>
                    {filiere}
                    <span className="sr-only"> : {FILIERE_LABELS[filiere]}</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 flex items-start gap-2 text-sm text-ink-muted">
              <CarFront className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
              <span>{profile.vehicle ? vehicleLabel(profile.vehicle) : "Aucun véhicule attitré"}</span>
            </p>
            {profile.teachingAuthorization && (
              <p className="mt-0.5 text-xs text-ink-subtle">Autorisation d&apos;enseigner {profile.teachingAuthorization}</p>
            )}
          </div>
        </div>

        <div className={cn("flex items-start gap-3 rounded-2xl border p-3.5 xl:max-w-sm", TONE_SOFT[tabletView.tone], TONE_BORDER[tabletView.tone])}>
          <TabletSmartphone className="mt-0.5 size-5 shrink-0" aria-hidden />
          <div className="min-w-0">
            <p className="text-sm font-bold">{tabletView.title}</p>
            {tabletView.details.map((line) => (
              <p key={line} className="mt-0.5 text-xs text-ink-muted">
                {line}
              </p>
            ))}
          </div>
        </div>
      </div>

      {/* The alerts (last) get two columns of five on a wide screen: their list no longer sets a tall row for the 3 short KPIs. */}
      <dl className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5 xl:[&>:last-child]:col-span-2">
        <Kpi icon={Clock3} label="Heures réalisées cette semaine">
          <p>
            <span className={big}>{formatHours(kpis.doneHours)}</span>
            <span className="text-sm text-ink-muted"> / {formatHours(kpis.plannedHours)} planifiées</span>
          </p>
          <Bar value={donePart} className="mt-2" />
        </Kpi>
        <Kpi icon={Users} label="Élèves affectés actifs" href={BUREAU_STUDENTS_PATH} hrefLabel="Mes élèves">
          <p className={big}>{kpis.activeStudents}</p>
        </Kpi>
        <Kpi
          icon={ClipboardList}
          label="Séances à préparer cette semaine"
          href={planningHref({ week: kpis.weekStart, filter: "a_preparer" })}
          hrefLabel="Les préparer"
        >
          <p className={big}>{kpis.sessionsToPrepare}</p>
        </Kpi>
        <Kpi icon={TriangleAlert} label="Alertes pédagogiques">
          {alerts.length === 0 ? (
            <p className="text-sm text-ink-muted">Aucune AFFI ni examen à venir.</p>
          ) : (
            <>
              <p className="text-sm font-bold text-ink">{alertWords.join(" · ")}</p>
              <ul className="mt-1.5 space-y-1">
                {alerts.slice(0, 3).map((alert) => {
                  const Icon = ALERT_ICONS[alert.kind];
                  return (
                    <li key={`${alert.kind}-${alert.studentId}`}>
                      <Link
                        href={studentsHref({ studentId: alert.studentId })}
                        className="-mx-1 flex min-h-8 items-start gap-1.5 lg:min-h-6 rounded-md px-1 py-0.5 text-xs text-ink-muted hover:bg-subtle hover:text-ink"
                      >
                        <Icon className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden />
                        <span>
                          <span className="font-semibold text-ink">{alert.studentName}</span> · {alert.label}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
              {alerts.length > 3 && <p className="mt-1 text-xs text-ink-subtle">et {alerts.length - 3} de plus dans « Mes élèves »</p>}
            </>
          )}
        </Kpi>
      </dl>
    </Card>
  );
}

export function BureauHeaderSkeleton() {
  return (
    <Card className="mb-5 p-4 sm:p-5">
      <LoadingLabel>Chargement de votre bureau…</LoadingLabel>
      <div className="flex flex-col gap-4 xl:flex-row xl:justify-between">
        <div className="flex items-start gap-4">
          <Skeleton className="hidden size-16 rounded-full sm:block" />
          <div className="space-y-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-8 w-56" />
            <Skeleton className="h-6 w-44 rounded-full" />
            <Skeleton className="h-4 w-64" />
          </div>
        </div>
        <Skeleton className="h-20 w-full rounded-2xl xl:w-80" />
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-32 rounded-2xl" />
        ))}
      </div>
    </Card>
  );
}

