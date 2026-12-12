import { Disclosure } from "@/components/ui/disclosure";
import Link from "next/link";
import { ArrowRight, BadgeCheck, Check, FilePlus2, FileText, Inbox, Info, type LucideIcon } from "lucide-react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getEvaluationsOverview } from "@/lib/api/evaluation";
import { getStaffUser } from "@/lib/api/gestion";
import { formatDate, formatHours, formatPercent, initials } from "@/lib/format";
import { can } from "@/lib/permissions";
import type { EvaluationStatus, EvaluationsOverviewRow } from "@/lib/types";
import { rangeLabel } from "../meta";
import { ACCOMPANIMENT_LABEL, quoteHref, STAFF_STATUS_META, studentEvaluationHref, TEMPLATE_SHORT } from "./meta";
import { TemplateLibrary } from "./template-library";
import { DashboardCard, DashboardCardHeader } from "@/features/tableau-de-bord/card-header";
import { EvaluationStatusTabs } from "./evaluation-status-tabs";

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

  const tabs = ORDER.map((status) => {
    const section = SECTIONS[status];
    const rows = groups[status];
    return {
      id: section.id,
      title: section.title,
      count: rows.length,
      panel: <StatusPanel status={status} rows={rows} canQuote={canQuote} canValidate={canValidate} />,
    };
  });
  const waiting = groups.a_realiser.length + groups.terminee.length + groups.signee.length;

  return (
    <div className="space-y-3">
      <DashboardCard labelledBy="evaluations-a-traiter">
        <DashboardCardHeader id="evaluations-a-traiter" icon={Inbox} title="Suivi des évaluations" chip={`${waiting} à traiter`} action={waiting === 0 && <span className="inline-flex items-center gap-1 text-xs font-semibold text-success"><Check aria-hidden className="size-3.5" />À jour</span>} />
        <EvaluationStatusTabs tabs={tabs} />
      </DashboardCard>
      <div>
        <Disclosure title={`Modèles par catégorie de permis (${overview.templates.length})`}>
          <section id={LIBRARY_ID} aria-label="Modèles par catégorie de permis" className="scroll-mt-24 space-y-4">
            <Alert tone="info" icon={Info} title="Questionnaire automatique">
              Choisi selon le permis et la boîte de vitesses. Le volet AAC / CS est hors score. Critères moto et remorque provisoires.
            </Alert>
            <TemplateLibrary templates={overview.templates} />
          </section>
        </Disclosure>
      </div>
    </div>
  );
}

type RowRights = { canQuote: boolean; canValidate: boolean };

function StatusPanel({ status, rows, canQuote, canValidate }: { status: EvaluationStatus; rows: Row[] } & RowRights) {
  const section = SECTIONS[status];
  return (
    <section id={section.id} aria-label={section.title} className="scroll-mt-24">
      {status !== "a_realiser" && <p className="max-w-3xl text-xs leading-5 text-ink-muted">{section.description}</p>}
      {rows.length === 0 ? <EmptyState icon={section.icon} title={section.empty} /> : status === "a_realiser" ? (
        <ul aria-label="Élèves à démarrer" className="flex flex-wrap gap-1.5">
          {rows.map((row) => <li key={row.studentId}>
            <Link href={studentEvaluationHref(row.studentId)} title={`${row.firstName} ${row.lastName} · Permis ${TEMPLATE_SHORT[row.templateId]}`} aria-label={`Ouvrir le dossier de ${row.firstName} ${row.lastName}, permis ${TEMPLATE_SHORT[row.templateId]}, évaluation à démarrer`} className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line bg-surface pr-3 pl-1 text-sm font-medium text-ink transition-[background-color,border-color,scale] duration-150 ease-out hover:border-brand/40 hover:bg-brand-soft active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-brand motion-reduce:active:scale-100 lg:min-h-8">
              <span aria-hidden className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[10px] font-bold text-brand lg:size-5">{initials(row.firstName, row.lastName)}</span>
              {row.firstName} {row.lastName}
            </Link>
          </li>)}
        </ul>
      ) : (
        <ul className="mt-3 divide-y divide-line border-t border-line">
          {rows.map((row) => <StudentRow key={row.studentId} row={row} canQuote={canQuote} canValidate={canValidate} />)}
        </ul>
      )}
    </section>
  );
}

function StudentRow({ row, canQuote, canValidate }: { row: Row } & RowRights) {
  const name = `${row.firstName} ${row.lastName}`;
  return (
    <li className={`gap-x-4 gap-y-2 border-b border-line py-2 last:border-0 ${row.status === "validee" ? "grid grid-cols-1 items-center lg:grid-cols-[minmax(0,1fr)_minmax(14rem,auto)_auto]" : "flex flex-wrap items-center"}`}>
      <div className="min-w-0 flex-1 basis-56">
        <Link href={studentEvaluationHref(row.studentId)} className="font-semibold text-ink underline-offset-4 hover:underline">
          {name}
        </Link>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
          <span title={row.templateLabel}>Permis : {TEMPLATE_SHORT[row.templateId]}</span>
          {row.status === "a_realiser" && <Badge tone="info">À démarrer</Badge>}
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
      <div className={`min-w-0 text-sm sm:text-right ${row.status === "validee" ? "lg:min-w-56" : "basis-48"}`}>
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
      return null;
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
        <div className="lg:text-right">
          <p className="text-base font-extrabold tracking-tight text-ink tabular-nums">
            {row.finalHours !== null ? `${formatHours(row.finalHours)} retenues` : "—"}
          </p>
          <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
            {row.range && <>Estimées {rangeLabel(row.range)}</>}
            {row.range && row.validatedAt && <span aria-hidden> · </span>}
            {row.validatedAt && <>Validée le {formatDate(row.validatedAt)}</>}
          </p>
        </div>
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
          {row.status === "a_realiser" ? "Ouvrir le dossier" : "Dossier"}{forName}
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
