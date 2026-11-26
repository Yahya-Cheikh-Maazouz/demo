import Link from "next/link";
import { ArrowRight, BadgeCheck, FilePlus2, FileText, Info, type LucideIcon } from "lucide-react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getEvaluationsOverview } from "@/lib/api/evaluation";
import { getStaffUser } from "@/lib/api/gestion";
import { formatDate, formatHours, formatPercent } from "@/lib/format";
import { can } from "@/lib/permissions";
import type { EvaluationStatus, EvaluationsOverviewRow } from "@/lib/types";
import { rangeLabel } from "../meta";
import { ACCOMPANIMENT_LABEL, quoteHref, STAFF_STATUS_META, studentEvaluationHref, TEMPLATE_SHORT } from "./meta";
import { TemplateLibrary } from "./template-library";

type Row = EvaluationsOverviewRow;

const SECTIONS: Record<EvaluationStatus, { id: string; title: string; description: string; empty: string; icon: LucideIcon }> = {
  a_realiser: {
    id: "a-realiser",
    title: "À réaliser",
    description:
      "L'élève passe le questionnaire depuis son espace élève : 28 critères, environ 15 min (plus 4 sur le cadre de l'accompagnement en AAC et en CS).",
    empty: "Tous les élèves ont passé leur évaluation.",
    icon: STAFF_STATUS_META.a_realiser.icon,
  },
  terminee: {
    id: "terminees",
    title: "Terminées · signature attendue",
    description: "Réponses verrouillées : l'élève doit encore relire son estimation et signer sa fiche. Le contrat reste verrouillé.",
    empty: "Aucune fiche n'attend la signature d'un élève.",
    icon: STAFF_STATUS_META.terminee.icon,
  },
  signee: {
    id: "a-valider",
    title: "Signées · à valider",
    description: "Fiche signée par l'élève, contrat déverrouillé : faites le bilan pratique puis validez la fiche dans le dossier.",
    empty: "Aucune fiche n'attend de validation.",
    icon: STAFF_STATUS_META.signee.icon,
  },
  validee: {
    id: "validees",
    title: "Validées",
    description: "Fiches validées après le bilan pratique : la base du devis et du contrat de formation.",
    empty: "Aucune évaluation validée pour l'instant.",
    icon: STAFF_STATUS_META.validee.icon,
  },
};

/** The lifecycle's order: à réaliser → terminée → signée → validée. */
const ORDER: EvaluationStatus[] = ["a_realiser", "terminee", "signee", "validee"];
const LIBRARY_ID = "modeles";

/**
 * /gestion/evaluations: every active student's starting evaluation, grouped À réaliser / Terminées
 * (signature attendue) / Signées (à valider) / Validées, then the template library (read-only).
 * Needs "eleves.voir"; the quote hints need "administratif.gerer". Render inside <Suspense>.
 */
export async function EvaluationsOverviewContent() {
  const user = await getStaffUser();
  if (!can(user, "eleves.voir")) return <AccessDenied what="aux évaluations de départ" />;
  const overview = await getEvaluationsOverview();
  const canQuote = can(user, "administratif.gerer");
  // « Valider » only for those who may validate (the API checks it again); the others open the file.
  const canValidate = can(user, "eleves.gerer");
  const groups: Record<EvaluationStatus, Row[]> = { a_realiser: [], terminee: [], signee: [], validee: [] };
  for (const row of overview.rows) groups[row.status].push(row);

  return (
    <div className="space-y-8">
      <nav aria-label="Sections de la page" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {ORDER.map((status) => {
          const section = SECTIONS[status];
          return (
            <a
              key={status}
              href={`#${section.id}`}
              className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-semibold text-ink hover:bg-subtle"
            >
              <section.icon className="size-4 text-ink-subtle" aria-hidden />
              {section.title}
              <span className="rounded-full bg-subtle px-2 py-0.5 text-xs tabular-nums">{groups[status].length}</span>
            </a>
          );
        })}
        <a
          href={`#${LIBRARY_ID}`}
          className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-semibold text-ink hover:bg-subtle"
        >
          <FileText className="size-4 text-ink-subtle" aria-hidden />
          Modèles
          <span className="rounded-full bg-subtle px-2 py-0.5 text-xs tabular-nums">{overview.templates.length}</span>
        </a>
      </nav>

      {ORDER.map((status) => (
        <StatusSection key={status} status={status} rows={groups[status]} canQuote={canQuote} canValidate={canValidate} />
      ))}

      <section id={LIBRARY_ID} aria-labelledby={`${LIBRARY_ID}-titre`} className="scroll-mt-24 space-y-4">
        <div>
          <p className="eyebrow mb-1">Bibliothèque</p>
          <h2 id={`${LIBRARY_ID}-titre`} className="text-2xl font-extrabold tracking-[-0.02em] text-ink">
            Modèles par catégorie de permis
          </h2>
        </div>
        <Alert tone="info" icon={Info} title="Le questionnaire est choisi automatiquement">
          D&apos;après la catégorie de permis et la boîte de vitesses indiquées à l&apos;inscription de l&apos;élève : 28 critères
          d&apos;auto-évaluation en 4 dimensions, chacun noté de 0 à 3 points. Les élèves en conduite accompagnée (AAC) ou supervisée
          (CS) répondent en plus à l&apos;étape « Cadre de l&apos;accompagnement », qui ne compte ni dans le score ni dans les heures. Le
          minimum légal n&apos;est jamais proposé tel quel. Les critères moto et remorque / poids lourds sont provisoires, en attente
          des questions définitives. Lecture seule.
        </Alert>
        <TemplateLibrary templates={overview.templates} />
      </section>
    </div>
  );
}

type RowRights = { canQuote: boolean; canValidate: boolean };

function StatusSection({ status, rows, canQuote, canValidate }: { status: EvaluationStatus; rows: Row[] } & RowRights) {
  const section = SECTIONS[status];
  return (
    <section id={section.id} aria-labelledby={`${section.id}-titre`} className="scroll-mt-24">
      <Card className="overflow-hidden">
        <CardHeader
          title={
            <span id={`${section.id}-titre`}>
              {section.title} <span className="font-semibold text-ink-muted tabular-nums">({rows.length})</span>
            </span>
          }
          description={section.description}
          icon={<section.icon className="size-5" aria-hidden />}
        />
        {rows.length === 0 ? (
          <EmptyState icon={section.icon} title={section.empty} />
        ) : (
          <ul className="mt-4 divide-y divide-line border-t border-line">
            {rows.map((row) => (
              <StudentRow key={row.studentId} row={row} canQuote={canQuote} canValidate={canValidate} />
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}

function StudentRow({ row, canQuote, canValidate }: { row: Row } & RowRights) {
  const name = `${row.firstName} ${row.lastName}`;
  const meta = STAFF_STATUS_META[row.status];
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 sm:px-6">
      <div className="min-w-0 flex-1 basis-56">
        <Link href={studentEvaluationHref(row.studentId)} className="font-semibold text-ink underline-offset-4 hover:underline">
          {name}
        </Link>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
          <span title={row.templateLabel}>{TEMPLATE_SHORT[row.templateId]}</span>
          {row.withAccompaniment && <Badge tone="info">{ACCOMPANIMENT_LABEL}</Badge>}
          {canQuote && row.quoteToPrepare && (
            <Badge tone="warning" icon={FilePlus2}>
              Devis à préparer
            </Badge>
          )}
          {canQuote && row.hasQuote && (
            <Badge tone="neutral" icon={FileText}>
              Devis en cours
            </Badge>
          )}
        </p>
      </div>
      <div className="min-w-0 basis-48 text-sm sm:text-right">
        <RowFacts row={row} />
      </div>
      <span className="hidden shrink-0 lg:block">
        <Badge tone={meta.tone} icon={meta.icon}>
          {meta.label}
        </Badge>
      </span>
      <RowActions row={row} name={name} canQuote={canQuote} canValidate={canValidate} />
    </li>
  );
}

function RowFacts({ row }: { row: Row }) {
  const estimate =
    row.percent !== null && row.range ? (
      <p className="font-semibold text-ink tabular-nums">
        {formatPercent(row.percent)} · {rangeLabel(row.range)}
        {row.packageHours !== null && <span className="font-normal text-ink-muted"> · forfait {formatHours(row.packageHours)}</span>}
      </p>
    ) : null;
  switch (row.status) {
    case "a_realiser":
      return <p className="text-ink-muted">Pas encore passée</p>;
    case "terminee":
      return (
        <>
          {estimate}
          {row.submittedAt && <p className="text-ink-muted">Terminée le {formatDate(row.submittedAt)}</p>}
        </>
      );
    case "signee":
      return (
        <>
          {estimate}
          {row.signedAt && <p className="text-ink-muted">Signée par l&apos;élève le {formatDate(row.signedAt)}</p>}
        </>
      );
    case "validee":
      return (
        <>
          <p className="font-semibold text-ink tabular-nums">
            {row.finalHours !== null ? `${formatHours(row.finalHours)} retenues` : "—"}
            {row.range && <span className="font-normal text-ink-muted"> (estimées {rangeLabel(row.range)})</span>}
          </p>
          {row.validatedAt && <p className="text-ink-muted">Validée le {formatDate(row.validatedAt)}</p>}
        </>
      );
  }
}

function RowActions({ row, name, canQuote, canValidate }: { row: Row; name: string } & RowRights) {
  const forName = <span className="sr-only"> : {name}</span>;
  const quote = canQuote && row.quoteToPrepare && (
    <ButtonLink href={quoteHref(row.studentId)} variant="secondary" icon={<FilePlus2 className="size-4" aria-hidden />} className="w-full sm:w-auto">
      Préparer le devis{forName}
    </ButtonLink>
  );
  switch (row.status) {
    case "signee":
      return (
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          {quote}
          {canValidate ? (
            <ButtonLink href={studentEvaluationHref(row.studentId)} icon={<BadgeCheck className="size-4" aria-hidden />} className="w-full sm:w-auto">
              Valider{forName}
            </ButtonLink>
          ) : (
            <ButtonLink
              href={studentEvaluationHref(row.studentId)}
              variant="ghost"
              icon={<ArrowRight className="size-4" aria-hidden />}
              className="w-full sm:w-auto"
            >
              Dossier{forName}
            </ButtonLink>
          )}
        </div>
      );
    case "validee":
      return (
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          {quote}
          {row.sheetHref && (
            <ButtonLink href={row.sheetHref} variant="secondary" icon={<FileText className="size-4" aria-hidden />} className="w-full sm:w-auto">
              Fiche{forName}
            </ButtonLink>
          )}
        </div>
      );
    case "terminee":
    case "a_realiser":
      return (
        <ButtonLink
          href={studentEvaluationHref(row.studentId)}
          variant="ghost"
          icon={<ArrowRight className="size-4" aria-hidden />}
          className="w-full sm:w-auto"
        >
          Dossier{forName}
        </ButtonLink>
      );
  }
}

export function EvaluationsOverviewSkeleton() {
  return (
    <div className="space-y-8">
      <LoadingLabel>Chargement des évaluations…</LoadingLabel>
      <div className="flex gap-2 overflow-hidden">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-11 w-40 shrink-0 rounded-full" />
        ))}
      </div>
      {[5, 1, 1, 1].map((count, i) => (
        <Card key={i} className="pb-2">
          <div className="flex gap-3 px-5 pt-5 sm:px-6 sm:pt-6">
            <Skeleton className="size-9 shrink-0 rounded-xl" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-5 w-52" />
              <Skeleton className="h-4 w-96 max-w-full" />
            </div>
          </div>
          <div className="mt-4 border-t border-line">
            {Array.from({ length: count }, (_, j) => (
              <div key={j} className="flex items-center gap-4 px-5 py-3 sm:px-6">
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-44" />
                  <Skeleton className="h-4 w-28" />
                </div>
                <Skeleton className="h-11 w-28 rounded-xl" />
              </div>
            ))}
          </div>
        </Card>
      ))}
      <div className="grid gap-6 xl:grid-cols-2">
        <Skeleton className="h-160 rounded-3xl" />
        <Skeleton className="h-160 rounded-3xl" />
      </div>
    </div>
  );
}
