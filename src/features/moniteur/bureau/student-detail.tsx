// File of an active student in « Mes élèves » (M6): contact (masked, tel: link), filière, AFFI,
// hours réalisées / évaluées, the balance as a word, REMC C1–C4 and its sub-competencies, the
// annotated schemas, the history of observations & reports (tablet and office), the mock exams and
// « Rédiger un examen blanc » (tab 3, student preselected).

import Link from "next/link";
import { ArrowLeft, CalendarPlus, ClipboardCheck, ClipboardList, Phone, Shapes, ShieldUser, UserRoundX } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { ButtonLink, buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { RevealValue } from "@/components/ui/reveal-value";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { EVALUATION_STATUS_META } from "@/features/evaluation/meta";
import { MockExamList } from "@/features/examens-blancs/mock-exam-list";
import { deName } from "@/features/moniteur/french";
import { NephValue } from "@/features/profil/neph-value";
import { SchemaLegend, SchemaPreview } from "@/features/schemas/schema-preview";
import { getAssignedStudent } from "@/lib/api/moniteur";
import { isReadOnly } from "@/lib/api/subscription-status";
import { cn } from "@/lib/cn";
import { formatDate, formatDateLong, formatPercent, formatTimeRange, maskPhone } from "@/lib/format";
import { FILIERE_LABELS, REMC_MAX_LEVEL, remcLevelLabel } from "@/lib/pedagogy";
import type { FieldObservation, RemcGrid } from "@/lib/types";
import { SOURCE_LABELS } from "./meta";
import { ObservationForm } from "./observation-form";
import { DetailPanel } from "./panel-focus";
import { AlertBadge, BalanceWord, FiliereBadge, HoursBar, PanelHeading, RemcBars } from "./pieces";
import { examsHref, secretariatHref } from "./params";

const PANEL_TITLE_ID = "dossier-eleve-titre";

const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

/** A phone number masked by default, with « Appeler ». */
function PhoneLine({ phone, owner }: { phone: string; owner: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <RevealValue
        value={phone}
        masked={maskPhone(phone)}
        maskedLabel={`masqué, se termine par ${phone.slice(-2)}`}
        noun={`le téléphone ${deName(owner)}`}
      />
      <a href={telHref(phone)} aria-label={`Appeler ${owner}`} className={buttonStyles({ variant: "secondary", size: "md" })}>
        <Phone className="size-4" aria-hidden />
        Appeler
      </a>
    </div>
  );
}

function Fact({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-xs font-semibold text-ink-subtle">{label}</dt>
      <dd className="mt-0.5 text-sm text-ink">{children}</dd>
    </div>
  );
}

const lessonWhen = (lesson: { start: string; end: string }) => `${formatDateLong(lesson.start)}, ${formatTimeRange(lesson.start, lesson.end)}`;

/** Render inside <Suspense key={studentId}>. */
export async function StudentDetailPanel({ studentId, focus, backHref }: { studentId: string; focus: boolean; backHref: string }) {
  const [detail, readOnly] = await Promise.all([getAssignedStudent(studentId), isReadOnly()]);

  const back = (
    <Link
      href={backHref}
      scroll={false}
      className="mb-3 inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-semibold text-brand hover:bg-brand-soft xl:hidden"
    >
      <ArrowLeft className="size-4" aria-hidden />
      Retour à mes élèves
    </Link>
  );

  if (!detail) {
    return (
      <DetailPanel focus={focus} labelledBy={PANEL_TITLE_ID}>
        {back}
        <Card>
          <h2 id={PANEL_TITLE_ID} className="sr-only">
            Élève introuvable
          </h2>
          <EmptyState
            icon={UserRoundX}
            title="Élève introuvable"
            description="Cet élève ne fait plus partie de vos élèves actifs (dossier archivé, ou plus de leçon avec vous). L'accueil garde son dossier."
          />
        </Card>
      </DetailPanel>
    );
  }

  const name = `${detail.firstName} ${detail.lastName}`;
  const evaluation = EVALUATION_STATUS_META[detail.evaluationStatus];

  return (
    <DetailPanel focus={focus} labelledBy={PANEL_TITLE_ID}>
      {back}
      <Card className="p-4 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="eyebrow">Dossier pédagogique</p>
            <h2 id={PANEL_TITLE_ID} className="mt-1 text-2xl font-extrabold tracking-[-0.03em] text-ink">
              {name}
            </h2>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
              <FiliereBadge filiere={detail.filiere} />
              <span>{detail.licence}</span>
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <ButtonLink href={examsHref(detail.id)} icon={<ClipboardCheck className="size-4" aria-hidden />}>
              Rédiger un examen blanc
            </ButtonLink>
            <ButtonLink
              href={secretariatHref({ kind: "creneau_eleve", studentId: detail.id })}
              variant="secondary"
              icon={<CalendarPlus className="size-4" aria-hidden />}
            >
              Proposer un créneau
            </ButtonLink>
          </div>
        </div>

        {detail.alerts.length > 0 && (
          <ul aria-label="Alertes pédagogiques" className="mt-4 flex flex-wrap gap-2">
            {detail.alerts.map((alert) => (
              <li key={`${alert.kind}-${alert.label}`}>
                <AlertBadge alert={alert} />
              </li>
            ))}
          </ul>
        )}

        <div className="mt-5 grid gap-5 border-t border-line pt-4 lg:grid-cols-2">
          <section aria-labelledby="dossier-contact" className="space-y-3">
            <PanelHeading id="dossier-contact">Contact</PanelHeading>
            {!detail.phone && detail.isMinor && (
              <p className="flex items-start gap-2 rounded-2xl bg-subtle p-3 text-sm text-ink-muted">
                <ShieldUser className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
                <span>
                  {detail.guardianContact
                    ? `Son représentant légal n'a pas autorisé le contact direct avec ${detail.firstName} : passez par lui.`
                    : `Son représentant légal n'a pas autorisé le contact direct avec ${detail.firstName} : passez par l'accueil.`}
                </span>
              </p>
            )}
            <dl className="space-y-3">
              {detail.phone ? (
                <Fact label="Téléphone">
                  <PhoneLine phone={detail.phone} owner={name} />
                </Fact>
              ) : (
                !detail.isMinor && (
                  <Fact label="Téléphone">
                    <span className="text-ink-subtle">Non renseigné</span>
                  </Fact>
                )
              )}
              {detail.guardianContact && (
                <Fact label={`Représentant légal · ${detail.guardianContact.name}`}>
                  <PhoneLine phone={detail.guardianContact.phone} owner={detail.guardianContact.name} />
                </Fact>
              )}
              <Fact label="NEPH">
                <NephValue neph={detail.neph} />
              </Fact>
            </dl>
          </section>

          <section aria-labelledby="dossier-formation" className="space-y-3">
            <PanelHeading id="dossier-formation">Formation</PanelHeading>
            <dl className="grid gap-3 sm:grid-cols-2">
              <Fact label="Filière">{FILIERE_LABELS[detail.filiere]}</Fact>
              {detail.affi.state !== "non_concerne" && <Fact label="Statut AFFI">{detail.affi.label}</Fact>}
              <Fact label="Solde">
                <BalanceWord balance={detail.balance} />
              </Fact>
              <Fact label="Évaluation de départ">
                <Badge tone={evaluation.tone} icon={evaluation.icon} className="whitespace-normal!">
                  {evaluation.label}
                </Badge>
              </Fact>
              <Fact label="Prochaine leçon" className="sm:col-span-2">
                {detail.nextLesson ? (
                  <span className="tabular-nums">{lessonWhen(detail.nextLesson)}</span>
                ) : (
                  <span className="text-ink-subtle">Aucune leçon à venir</span>
                )}
              </Fact>
              <Fact label="Dernière leçon" className="sm:col-span-2">
                {detail.lastLesson ? (
                  <span className="tabular-nums">{lessonWhen(detail.lastLesson)}</span>
                ) : (
                  <span className="text-ink-subtle">Pas encore de leçon</span>
                )}
              </Fact>
            </dl>
            {detail.referent && <p className="text-xs text-ink-subtle">Vous êtes son moniteur référent.</p>}
          </section>
        </div>

        <HoursBar hours={detail.hours} className="mt-5 rounded-2xl border border-line p-3.5" />

        <section aria-labelledby="dossier-remc" className="mt-6 border-t border-line pt-4">
          <PanelHeading id="dossier-remc">Avancement REMC (C1 à C4) · global {formatPercent(detail.remcGrid.percent)}</PanelHeading>
          <RemcBars remc={detail.remc} detailed className="mt-2.5" />
          <RemcGridDetail grid={detail.remcGrid} />
        </section>

        <section aria-labelledby="dossier-schemas" className="mt-6 border-t border-line pt-4">
          <PanelHeading id="dossier-schemas">Schémas pédagogiques annotés ({detail.schemas.length})</PanelHeading>
          {detail.schemas.length === 0 ? (
            <p className="mt-2 flex items-center gap-2 text-sm text-ink-muted">
              <Shapes className="size-4 text-ink-subtle" aria-hidden />
              Aucun schéma pour {detail.firstName} : ils se dessinent sur la tablette, pendant la leçon.
            </p>
          ) : (
            <>
              <SchemaLegend className="mt-2" />
              <ul className="mt-3 grid gap-4 sm:grid-cols-2">
                {detail.schemas.map((schema) => (
                  <li key={schema.id}>
                    <figure>
                      <SchemaPreview schema={schema} />
                      <figcaption className="mt-1.5 text-sm">
                        <span className="block font-semibold text-ink">{schema.title}</span>
                        {schema.caption && <span className="block text-ink-muted">{schema.caption}</span>}
                        <span className="mt-0.5 block text-xs text-ink-subtle">
                          {formatDate(schema.createdAt)} · {SOURCE_LABELS[schema.source]}
                        </span>
                      </figcaption>
                    </figure>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section aria-labelledby="dossier-observations" className="mt-6 border-t border-line pt-4">
          <PanelHeading id="dossier-observations">Historique des observations & bilans ({detail.observations.length})</PanelHeading>
          <div className="mt-3">
            {readOnly ? (
              <ReadOnlyNotice>L&apos;espace de l&apos;auto-école est en lecture seule : aucune observation ne peut être ajoutée pour le moment.</ReadOnlyNotice>
            ) : (
              <details className="group rounded-2xl border border-line bg-subtle/40">
                <summary className="flex min-h-12 cursor-pointer items-center gap-2 rounded-2xl px-4 text-sm font-semibold text-brand hover:bg-brand-soft">
                  <ClipboardList className="size-4" aria-hidden />
                  Ajouter une observation depuis le bureau
                </summary>
                <div className="border-t border-line px-4 pt-3 pb-4">
                  <ObservationForm key={detail.id} studentId={detail.id} firstName={detail.firstName} />
                </div>
              </details>
            )}
          </div>
          {detail.observations.length === 0 ? (
            <p className="mt-3 text-sm text-ink-muted">Aucune observation pour l&apos;instant : celles saisies sur la tablette pendant les leçons s&apos;ajoutent ici.</p>
          ) : (
            <ObservationHistory observations={detail.observations} />
          )}
        </section>

        <section aria-labelledby="dossier-examens" className="mt-6 border-t border-line pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <PanelHeading id="dossier-examens">Examens blancs ({detail.mockExams.length})</PanelHeading>
            <Link
              href={examsHref(detail.id)}
              className="-mx-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-brand hover:bg-brand-soft"
            >
              <ClipboardCheck className="size-4" aria-hidden />
              Rédiger un examen blanc
            </Link>
          </div>
          {detail.mockExams.length === 0 ? (
            <p className="mt-2 text-sm text-ink-muted">Aucun examen blanc publié pour {detail.firstName}.</p>
          ) : (
            <MockExamList exams={detail.mockExams} headingLevel="h4" compact className="mt-3" />
          )}
        </section>
      </Card>
    </DetailPanel>
  );
}

/** The sub-competencies of each competence, with their level in words (0 to 3). */
function RemcGridDetail({ grid }: { grid: RemcGrid }) {
  return (
    <details className="group mt-3">
      <summary className="-mx-1 inline-flex min-h-11 cursor-pointer items-center rounded-lg px-1 text-sm font-semibold text-brand hover:bg-brand-soft">
        <span className="group-open:hidden">Voir le détail des sous-compétences</span>
        <span className="hidden group-open:inline">Masquer le détail des sous-compétences</span>
      </summary>
      <div className="mt-2 grid gap-3 lg:grid-cols-2">
        {grid.competences.map((competence) => (
          <section key={competence.code} aria-label={`${competence.code} · ${competence.title}`} className="rounded-2xl border border-line p-3.5">
            <h4 className="text-sm font-bold text-ink">
              {competence.code} · {competence.title} <span className="font-semibold text-ink-muted tabular-nums">({formatPercent(competence.percent)})</span>
            </h4>
            <ul className="mt-2 space-y-2">
              {competence.skills.map((skill) => (
                <li key={skill.id} className="flex items-start justify-between gap-3 text-sm">
                  <span className="min-w-0 text-ink-muted">{skill.label}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span aria-hidden className="flex gap-0.5">
                      {Array.from({ length: REMC_MAX_LEVEL }, (_, i) => (
                        <span key={i} className={cn("h-2 w-3 rounded-full", i < skill.level ? (skill.level === REMC_MAX_LEVEL ? "bg-success" : "bg-brand") : "bg-subtle")} />
                      ))}
                    </span>
                    <span className="w-24 text-right text-xs font-semibold text-ink">{remcLevelLabel(skill.level)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {grid.updatedAt && (
        <p className="mt-2 text-xs text-ink-subtle">
          Dernière mise à jour le {formatDate(grid.updatedAt)}
          {grid.updatedBy ? ` par ${grid.updatedBy}` : ""}.
        </p>
      )}
    </details>
  );
}

/** « 20 novembre 2026 · Tablette terrain », tags, text, visibility. Newest first. */
function ObservationHistory({ observations }: { observations: FieldObservation[] }) {
  return (
    <ul className="mt-3 space-y-2.5">
      {observations.map((observation) => (
        <li key={observation.id} className="rounded-2xl border border-line bg-surface p-3.5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <p className="text-sm font-bold text-ink">{formatDate(observation.date)}</p>
            <p className="text-xs text-ink-subtle">
              {SOURCE_LABELS[observation.source]} · {observation.author}
            </p>
          </div>
          {observation.tags.length > 0 && (
            <ul aria-label="Mots-clés" className="mt-2 flex flex-wrap gap-1.5">
              {observation.tags.map((tag) => (
                <li key={tag}>
                  <Badge tone="brand" className="px-2 py-0.5">
                    {tag}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
          {observation.text && <p className="mt-2 text-sm whitespace-pre-line text-ink-muted">{observation.text}</p>}
          <p className="mt-1.5 text-xs text-ink-subtle">{observation.visibleToStudent ? "Visible par l'élève" : "Privée : l'élève ne la voit pas"}</p>
        </li>
      ))}
    </ul>
  );
}

export function StudentDetailSkeleton() {
  return (
    <Card className="p-4 sm:p-6">
      <LoadingLabel>Chargement du dossier de l&apos;élève…</LoadingLabel>
      <div className="flex flex-col gap-3 sm:flex-row sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-5 w-72 max-w-full" />
        </div>
        <Skeleton className="h-11 w-52 rounded-xl" />
      </div>
      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-36 rounded-2xl" />
        <Skeleton className="h-36 rounded-2xl" />
      </div>
      <Skeleton className="mt-5 h-16 w-full rounded-2xl" />
      <div className="mt-6 grid gap-2 sm:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-20 rounded-2xl" />
        ))}
      </div>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <Skeleton className="aspect-8/5 w-full rounded-xl" />
        <Skeleton className="aspect-8/5 w-full rounded-xl" />
      </div>
    </Card>
  );
}
