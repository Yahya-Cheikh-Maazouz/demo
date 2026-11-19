import Link from "next/link";
import { ArrowRight, BookOpenCheck, ClipboardList, FileText, Info, PenLine, type LucideIcon } from "lucide-react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getEvaluationsOverview } from "@/lib/api/evaluation";
import { getStaffUser } from "@/lib/api/gestion";
import { formatDate, formatHours } from "@/lib/format";
import { can } from "@/lib/permissions";
import type { EvaluationStatus, EvaluationsOverview } from "@/lib/types";
import { ACCOMPANIMENT_LABEL, STAFF_STATUS_META, staffBilanHref, studentEvaluationHref, TEMPLATE_SHORT } from "./meta";
import { TemplateLibrary } from "./template-library";

type Row = EvaluationsOverview["rows"][number];

const SECTIONS: Record<EvaluationStatus, { id: string; title: string; description: string; empty: string; icon: LucideIcon }> = {
  terminee: {
    id: "a-valider",
    title: "À valider",
    description: "Questionnaire terminé par l'élève : notez la mise en situation, puis validez et signez le bilan.",
    empty: "Aucune évaluation n'attend de validation.",
    icon: PenLine,
  },
  a_realiser: {
    id: "a-realiser",
    title: "À réaliser",
    description: "L'élève passe le questionnaire depuis son espace élève.",
    empty: "Tous les élèves ont passé leur évaluation.",
    icon: ClipboardList,
  },
  validee: {
    id: "validees",
    title: "Validées",
    description: "Bilans signés : la base du devis et du contrat de formation.",
    empty: "Aucune évaluation validée pour l'instant.",
    icon: BookOpenCheck,
  },
};

const ORDER: EvaluationStatus[] = ["terminee", "a_realiser", "validee"];
const LIBRARY_ID = "modeles";

/**
 * /gestion/evaluations: every active student's starting evaluation, grouped À valider / À réaliser
 * / Validées, then the template library (read-only). Needs "eleves.voir". Render inside <Suspense>.
 */
export async function EvaluationsOverviewContent() {
  const user = await getStaffUser();
  if (!can(user, "eleves.voir")) return <AccessDenied what="aux évaluations de départ" />;
  const overview = await getEvaluationsOverview();
  const groups: Record<EvaluationStatus, Row[]> = { terminee: [], a_realiser: [], validee: [] };
  for (const row of overview.rows) groups[row.status].push(row);

  return (
    <div className="space-y-8">
      <nav aria-label="Sections de la page" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {ORDER.map((status) => {
          const meta = STAFF_STATUS_META[status];
          return (
            <a
              key={status}
              href={`#${SECTIONS[status].id}`}
              className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-semibold text-ink hover:bg-subtle"
            >
              <meta.icon className="size-4 text-ink-subtle" aria-hidden />
              {SECTIONS[status].title}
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
        <StatusSection key={status} status={status} rows={groups[status]} />
      ))}

      <section id={LIBRARY_ID} aria-labelledby={`${LIBRARY_ID}-titre`} className="scroll-mt-24 space-y-4">
        <div>
          <p className="eyebrow mb-1">Bibliothèque</p>
          <h2 id={`${LIBRARY_ID}-titre`} className="text-2xl font-extrabold tracking-[-0.02em] text-ink">
            Modèles par catégorie de permis
          </h2>
        </div>
        <Alert tone="info" icon={Info} title="Le questionnaire est choisi automatiquement">
          D&apos;après la catégorie de permis et la boîte de vitesses indiquées à l&apos;inscription de l&apos;élève. Les élèves en
          conduite accompagnée (AAC) ou supervisée (CS) répondent en plus au volet « Cadre de l&apos;accompagnement ». Les
          questions de compréhension, de mémoire et de perception sont communes à tous les modèles. Lecture seule.
        </Alert>
        <TemplateLibrary templates={overview.templates} />
      </section>
    </div>
  );
}

function StatusSection({ status, rows }: { status: EvaluationStatus; rows: Row[] }) {
  const section = SECTIONS[status];
  const meta = STAFF_STATUS_META[status];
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
          <EmptyState icon={meta.icon} title={section.empty} />
        ) : (
          <ul className="mt-4 divide-y divide-line border-t border-line">
            {rows.map((row) => (
              <StudentRow key={row.studentId} row={row} />
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}

function StudentRow({ row }: { row: Row }) {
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
          {row.withAccompaniment && (
            <Badge tone="info">
              {ACCOMPANIMENT_LABEL}
            </Badge>
          )}
        </p>
      </div>
      <div className="min-w-0 basis-48 text-sm sm:text-right">
        <RowFacts row={row} />
      </div>
      <span className="hidden shrink-0 md:block">
        <Badge tone={meta.tone} icon={meta.icon}>
          {meta.label}
        </Badge>
      </span>
      <RowAction row={row} name={name} />
    </li>
  );
}

function RowFacts({ row }: { row: Row }) {
  switch (row.status) {
    case "a_realiser":
      return <p className="text-ink-muted">Pas encore passée</p>;
    case "terminee":
      return (
        <>
          <p className="font-semibold text-ink tabular-nums">{row.estimatedHours !== null ? `${formatHours(row.estimatedHours)} estimées` : "—"}</p>
          {row.submittedAt && <p className="text-ink-muted">Terminée le {formatDate(row.submittedAt)}</p>}
        </>
      );
    case "validee":
      return (
        <>
          <p className="font-semibold text-ink tabular-nums">
            {row.finalHours !== null ? `${formatHours(row.finalHours)} retenues` : "—"}
            {row.estimatedHours !== null && row.finalHours !== row.estimatedHours && (
              <span className="font-normal text-ink-muted"> ({formatHours(row.estimatedHours)} estimées)</span>
            )}
          </p>
          {row.validatedAt && <p className="text-ink-muted">Validée le {formatDate(row.validatedAt)}</p>}
        </>
      );
  }
}

function RowAction({ row, name }: { row: Row; name: string }) {
  const forName = <span className="sr-only"> : {name}</span>;
  switch (row.status) {
    case "terminee":
      return (
        <ButtonLink href={studentEvaluationHref(row.studentId)} icon={<PenLine className="size-4" aria-hidden />} className="w-full sm:w-auto">
          Valider{forName}
        </ButtonLink>
      );
    case "validee":
      return (
        <ButtonLink
          href={staffBilanHref(row.studentId)}
          variant="secondary"
          icon={<FileText className="size-4" aria-hidden />}
          className="w-full sm:w-auto"
        >
          Bilan{forName}
        </ButtonLink>
      );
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
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-11 w-36 shrink-0 rounded-full" />
        ))}
      </div>
      {[2, 5, 2].map((count, i) => (
        <Card key={i} className="pb-2">
          <div className="flex gap-3 px-5 pt-5 sm:px-6 sm:pt-6">
            <Skeleton className="size-9 shrink-0 rounded-xl" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-5 w-40" />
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
        <Skeleton className="h-136 rounded-3xl" />
        <Skeleton className="h-136 rounded-3xl" />
      </div>
    </div>
  );
}
