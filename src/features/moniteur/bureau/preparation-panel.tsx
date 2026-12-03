// Side panel of « Planning & préparation » (M5): the student of the lesson (filière, meeting point,
// hours réalisées / évaluées), the preparation the tablet shows (its main action, in sight), then
// the REMC C1–C4 levels and the last field schema to prepare it.

import Link from "next/link";
import { ArrowLeft, CalendarX2, ChevronRight, Clock3, MapPin, Shapes, TabletSmartphone } from "lucide-react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { SchemaPreview } from "@/features/schemas/schema-preview";
import { deName } from "@/features/moniteur/french";
import { getLessonPreparation } from "@/lib/api/moniteur";
import { isReadOnly } from "@/lib/api/subscription-status";
import { formatDate, formatDateLong, formatHours, formatPercent, formatTimeRange } from "@/lib/format";
import { FILIERE_LABELS } from "@/lib/pedagogy";
import type { OfficeLessonStatus } from "@/lib/types";
import { atTimeLabel, hoursRatio } from "./meta";
import { DetailPanel } from "./panel-focus";
import { AlertBadge, BalanceWord, FiliereBadge, OfficeStatusBadge, PanelHeading, RemcBars } from "./pieces";
import { studentsHref } from "./params";
import { PreparationForm } from "./preparation-form";

const PANEL_TITLE_ID = "preparation-titre";

/** Render inside <Suspense key={lessonId}>. */
export async function PreparationPanel({ lessonId, focus, backHref }: { lessonId: string; focus: boolean; backHref: string }) {
  const [detail, readOnly] = await Promise.all([getLessonPreparation(lessonId), isReadOnly()]);

  const back = (
    <Link
      href={backHref}
      scroll={false}
      className="mb-3 inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-semibold text-brand hover:bg-brand-soft xl:hidden"
    >
      <ArrowLeft className="size-4" aria-hidden />
      Retour à la semaine
    </Link>
  );

  if (!detail) {
    return (
      <DetailPanel focus={focus} labelledBy={PANEL_TITLE_ID}>
        {back}
        <Card>
          <h2 id={PANEL_TITLE_ID} className="sr-only">
            Séance introuvable
          </h2>
          <EmptyState icon={CalendarX2} title="Séance introuvable" description="Cette leçon n'est plus dans votre planning. Choisissez une autre séance de la semaine." />
        </Card>
      </DetailPanel>
    );
  }

  const { lesson, student, lastSchema, preparation, editable, now } = detail;
  const name = `${student.firstName} ${student.lastName}`;

  return (
    <DetailPanel focus={focus} labelledBy={PANEL_TITLE_ID}>
      {back}
      <Card className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow">
              {formatDateLong(lesson.start)} · <span className="tabular-nums">{formatTimeRange(lesson.start, lesson.end)}</span>
            </p>
            <h2 id={PANEL_TITLE_ID} className="mt-1.5 text-xl font-extrabold tracking-[-0.02em] text-ink">
              <span className="sr-only">Préparation de la séance avec </span>
              {name}
            </h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
              <FiliereBadge filiere={student.filiere} />
              <span>{FILIERE_LABELS[student.filiere]}</span>
            </p>
          </div>
          <div className="shrink-0 rounded-2xl bg-subtle px-3 py-2 text-right">
            <p className="text-[10px] font-bold tracking-[0.12em] text-ink-subtle uppercase">Heures</p>
            <p className="text-base font-extrabold text-ink tabular-nums">{hoursRatio(student.hours)}</p>
            <p className="sr-only">réalisées sur évaluées</p>
          </div>
        </div>

        <dl className="mt-4 space-y-2 text-sm">
          <div>
            <dt className="sr-only">Séance</dt>
            <dd className="flex items-start gap-2 text-ink">
              <Clock3 className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
              <span>
                {lesson.kindLabel} · {formatHours(lesson.durationHours)}
                {lesson.vehicle && <span className="text-ink-muted"> · {lesson.vehicle.label}</span>}
              </span>
            </dd>
          </div>
          <div>
            <dt className="sr-only">Point de rendez-vous</dt>
            <dd className="flex items-start gap-2 text-ink">
              <MapPin className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
              <span>RDV : {lesson.meetingPoint}</span>
            </dd>
          </div>
          <div>
            <dt className="sr-only">Statut</dt>
            <dd className="flex flex-wrap items-center gap-2">
              <OfficeStatusBadge status={lesson.officeStatus} />
              <BalanceWord balance={student.balance} />
            </dd>
          </div>
          {student.alert && (
            <div>
              <dt className="sr-only">Alerte pédagogique</dt>
              <dd>
                <AlertBadge alert={student.alert} />
              </dd>
            </div>
          )}
        </dl>

        {/* The panel's main action first, in sight without scrolling: the goal shown on the tablet and the notes. */}
        <section aria-labelledby="preparation-form" className="mt-5 border-t border-line pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <PanelHeading id="preparation-form">Préparation de la séance</PanelHeading>
            {preparation.readyForTabletAt && (
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-info">
                <TabletSmartphone className="size-3.5" aria-hidden />
                Envoyée vers la tablette {atTimeLabel(preparation.readyForTabletAt, now)}
              </p>
            )}
          </div>
          <div className="mt-3">
            {!editable ? (
              <ReadOnlyPreparation objective={preparation.objective} notes={preparation.notes} status={lesson.officeStatus} />
            ) : readOnly ? (
              <>
                <ReadOnlyPreparation objective={preparation.objective} notes={preparation.notes} status={null} />
                <ReadOnlyNotice className="mt-3">
                  L&apos;espace de l&apos;auto-école est en lecture seule : la préparation ne peut pas être modifiée pour le moment.
                </ReadOnlyNotice>
              </>
            ) : (
              <PreparationForm key={lesson.id} lessonId={lesson.id} objective={preparation.objective} notes={preparation.notes} ready={Boolean(preparation.readyForTabletAt)} />
            )}
          </div>
        </section>
        <section aria-labelledby="preparation-remc" className="mt-5 border-t border-line pt-4">
          <PanelHeading id="preparation-remc">
            Niveau REMC (C1 à C4) · global {formatPercent(student.remc.percent)}
          </PanelHeading>
          <RemcBars remc={student.remc} className="mt-2.5" />
        </section>

        <section aria-labelledby="preparation-schema" className="mt-5 border-t border-line pt-4">
          <PanelHeading id="preparation-schema">
            Dernier schéma terrain{lastSchema ? ` (${formatDate(lastSchema.createdAt)})` : ""}
          </PanelHeading>
          {lastSchema ? (
            <figure className="mt-2.5">
              <SchemaPreview schema={lastSchema} legend />
              <figcaption className="mt-1.5 text-sm">
                <span className="font-semibold text-ink">{lastSchema.title}</span>
                {lastSchema.caption && <span className="block text-ink-muted">{lastSchema.caption}</span>}
              </figcaption>
            </figure>
          ) : (
            <p className="mt-2 flex items-center gap-2 text-sm text-ink-muted">
              <Shapes className="size-4 text-ink-subtle" aria-hidden />
              Aucun schéma pour cet élève pour l&apos;instant.
            </p>
          )}
          <Link
            href={studentsHref({ studentId: student.id })}
            className="-mx-2 mt-2 inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-brand hover:bg-brand-soft"
          >
            Dossier pédagogique {deName(name)}
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        </section>

      </Card>
    </DetailPanel>
  );
}

/** `status`: why the preparation is read-only (null: the school is read-only, said under it). */
function ReadOnlyPreparation({ objective, notes, status }: { objective: string; notes: string; status: OfficeLessonStatus | null }) {
  return (
    <div className="space-y-3 text-sm">
      {status === "annulee" ? (
        <p className="text-ink-muted">Séance annulée : sa préparation ne se modifie plus.</p>
      ) : status === "a_replanifier" ? (
        <p className="text-ink-muted">
          Le secrétariat a retiré cette séance du planning (indisponibilité) : ne vous y rendez pas. Elle se prépare de nouveau une fois
          replanifiée.
        </p>
      ) : status === "cloturee" ? (
        <p className="text-ink-muted">Séance clôturée : sa préparation ne se modifie plus.</p>
      ) : null}
      <div>
        <p className="font-semibold text-ink">Objectif pédagogique</p>
        <p className="mt-0.5 whitespace-pre-line text-ink-muted">{objective || "Aucun objectif saisi."}</p>
      </div>
      <div>
        <p className="font-semibold text-ink">Notes personnelles</p>
        <p className="mt-0.5 whitespace-pre-line text-ink-muted">{notes || "Aucune note."}</p>
      </div>
    </div>
  );
}

export function PreparationPanelSkeleton() {
  return (
    <Card className="p-4 sm:p-5">
      <LoadingLabel>Chargement de la séance…</LoadingLabel>
      <Skeleton className="h-3 w-40" />
      <Skeleton className="mt-2 h-7 w-48" />
      <Skeleton className="mt-2 h-5 w-56" />
      <div className="mt-4 space-y-2">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-3/4" />
      </div>
      <div className="mt-5 grid grid-cols-2 gap-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-20 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="mt-5 aspect-[8/5] w-full rounded-xl" />
      <Skeleton className="mt-5 h-28 w-full rounded-xl" />
      <Skeleton className="mt-3 h-28 w-full rounded-xl" />
      <Skeleton className="mt-3 h-11 w-full rounded-xl" />
    </Card>
  );
}
