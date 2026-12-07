import { Disclosure } from "@/components/ui/disclosure";
import Link from "next/link";
import { ArrowRight, BadgeCheck, FilePlus2, FileText, Info, type LucideIcon } from "lucide-react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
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
    <div className="grid items-start gap-3 xl:gap-4 xl:grid-cols-2 xl:[&>details[open]]:col-span-full">
      {ORDER.map((status) => (
        <StatusSection key={status} status={status} rows={groups[status]} canQuote={canQuote} canValidate={canValidate} />
      ))}

      <div className="xl:col-span-full">
        <Disclosure title={`Modèles par catégorie de permis (${overview.templates.length})`}>
          <section id={LIBRARY_ID} aria-label="Modèles par catégorie de permis" className="scroll-mt-24 space-y-4">
            <Alert tone="info" icon={Info} title="Le questionnaire est choisi automatiquement">
              D&apos;après la catégorie de permis et la boîte de vitesses indiquées à l&apos;inscription de l&apos;élève : 28 critères
              d&apos;auto-évaluation en 4 dimensions, chacun noté de 0 à 3 points. Les élèves en conduite accompagnée (AAC) ou supervisée
              (CS) répondent en plus à l&apos;étape « Cadre de l&apos;accompagnement », qui ne compte ni dans le score ni dans les heures. Le
              minimum légal n&apos;est jamais proposé tel quel. Les critères moto et remorque / poids lourds sont provisoires, en attente
              des questions définitives. Lecture seule.
            </Alert>
            <TemplateLibrary templates={overview.templates} />
          </section>
        </Disclosure>
      </div>
    </div>
  );
}

type RowRights = { canQuote: boolean; canValidate: boolean };

function StatusSection({ status, rows, canQuote, canValidate }: { status: EvaluationStatus; rows: Row[] } & RowRights) {
  const section = SECTIONS[status];
  return (
    <Disclosure
      title={<><section.icon aria-hidden className="size-5 text-brand" />{section.title} ({rows.length})</>}
      open={status === "signee" && rows.length > 0}
      compact
    >
      <section id={section.id} aria-label={section.title} className="scroll-mt-24">
        <p className="max-w-3xl text-xs leading-5 text-ink-muted">{section.description}</p>
        {rows.length === 0 ? (
          <EmptyState icon={section.icon} title={section.empty} />
        ) : (
          <ul className="mt-3 divide-y divide-line border-t border-line">
            {rows.map((row) => (
              <StudentRow key={row.studentId} row={row} canQuote={canQuote} canValidate={canValidate} />
            ))}
          </ul>
        )}
      </section>
    </Disclosure>
  );
}

function StudentRow({ row, canQuote, canValidate }: { row: Row } & RowRights) {
  const name = `${row.firstName} ${row.lastName}`;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-1.5">
      <div className="min-w-0 flex-1 basis-56">
        <Link href={studentEvaluationHref(row.studentId)} className="font-semibold text-ink underline-offset-4 hover:underline">
          {name}
        </Link>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
          <span title={row.templateLabel}>Permis : {TEMPLATE_SHORT[row.templateId]}</span>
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
      <RowActions row={row} name={name} canQuote={canQuote} canValidate={canValidate} />
    </li>
  );
}

function RowFacts({ row }: { row: Row }) {
  const estimate =
    row.percent !== null && row.range ? (
      <p className="font-semibold text-ink tabular-nums">
        Score : {formatPercent(row.percent)} · {rangeLabel(row.range)}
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
          {row.submittedAt && <p className="text-ink-muted">Terminée : {formatDate(row.submittedAt)}</p>}
        </>
      );
    case "signee":
      return (
        <>
          {estimate}
          {row.signedAt && <p className="text-ink-muted">Signature : {formatDate(row.signedAt)}</p>}
        </>
      );
    case "validee":
      return (
        <>
          <p className="font-semibold text-ink tabular-nums">
            {row.finalHours !== null ? `${formatHours(row.finalHours)} retenues` : "—"}
            {row.range && <span className="font-normal text-ink-muted"> (estimées {rangeLabel(row.range)})</span>}
          </p>
          {row.validatedAt && <p className="text-ink-muted">Validation : {formatDate(row.validatedAt)}</p>}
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
    <div className="grid gap-4 xl:grid-cols-2">
      <LoadingLabel>Chargement des évaluations…</LoadingLabel>
      {ORDER.map((status) => <Skeleton key={status} className="h-12 rounded-2xl" />)}
      <Skeleton className="h-12 rounded-2xl xl:col-span-full" />
    </div>
  );
}
