import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FileText } from "lucide-react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { Alert } from "@/components/ui/alert";
import { ButtonLink } from "@/components/ui/button";
import { PrintButton } from "@/components/ui/print-button";
import { PrintStyle } from "@/components/ui/print-style";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { DOCUMENT_NUMBER_PATTERN, newQuoteHref } from "@/features/administratif/devis/meta";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { GridHeader, SchoolGridForm } from "@/features/evaluation/grid/school-grid-form";
import { SchoolGridDetail, SchoolGridReport } from "@/features/evaluation/grid/school-grid-report";
import { SHEET_PRINT_CSS } from "@/features/evaluation/staff/meta";
import { SendEvaluationButton } from "@/features/evaluation/staff/send-button";
import { getStudentEvaluation } from "@/lib/api/evaluation";
import { getStaffUser } from "@/lib/api/gestion";
import { isReadOnly } from "@/lib/api/subscription-status";
import { formatHours } from "@/lib/format";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Grille d'évaluation de départ" };

const ID = /^[\w-]{1,64}$/;

type Params = PageProps<"/gestion/evaluations/[id]/grille">["params"];

type Search = PageProps<"/gestion/evaluations/[id]/grille">["searchParams"];

/** Opened from a quote that waits for the evaluation: the way back to it. */
function quoteOf(id: string, { devis, retour }: Awaited<Search>): string | undefined {
  if (typeof devis === "string" && DOCUMENT_NUMBER_PATTERN.test(devis)) return newQuoteHref({ devis });
  return retour === "devis" ? newQuoteHref({ eleve: id }) : undefined;
}

async function GridContent({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { id } = await params;
  const user = await getStaffUser();
  if (!can(user, "eleves.voir")) return <AccessDenied what="aux dossiers élèves" />;
  if (!can(user, "eleves.gerer")) return <AccessDenied what="à la validation des évaluations de départ" />;
  if (!ID.test(id)) notFound();
  const [evaluation, readOnly] = await Promise.all([getStudentEvaluation(id), isReadOnly()]);
  if (!evaluation) notFound();
  const { student } = evaluation;
  const validation = evaluation.validation ?? evaluation.lockedGrid;
  const description = `${student.firstName} ${student.lastName} · ${evaluation.templateLabel} · huit domaines · sept notes sur 4 · total sur 28`;

  if (!validation && !readOnly) {
    // The key: a page left open keeps what was typed, so an erased draft would come back.
    return <SchoolGridForm key={`${id}-${evaluation.gridForm.draftVersion}`} studentId={id} form={evaluation.gridForm} description={description} returnTo={quoteOf(id, await searchParams)} />;
  }

  return (
    <>
      <GridHeader description={description} />
      {validation ? (
        <div className="space-y-5">
          <Alert
            tone="success"
            title="Évaluation validée et verrouillée"
            action={
              <>
                {evaluation.canSend && !readOnly && (
                  <SendEvaluationButton studentId={id} kind="fiche" again={evaluation.tracking.sentAt !== null} variant="primary" />
                )}
                {evaluation.canInvite && !readOnly && (
                  <SendEvaluationButton studentId={id} kind="questionnaire" again={evaluation.tracking.invitedAt !== null} variant="primary" />
                )}
                {evaluation.sheetHref ? (
                  <ButtonLink href={evaluation.sheetHref} variant="secondary" icon={<FileText className="size-4" aria-hidden />}>
                    Voir et imprimer la fiche
                  </ButtonLink>
                ) : (
                  <PrintButton variant="secondary" label="Imprimer la fiche" fileName={`Évaluation de départ - ${student.firstName} ${student.lastName}`} />
                )}
              </>
            }
          >
            {formatHours(validation.finalHours)} retenues en boîte {validation.gearbox}, par {validation.grid.decision.validator}. La fiche n&apos;est plus modifiable.
            {evaluation.lockedGrid && ` ${student.firstName} doit encore ${evaluation.result ? "signer sa fiche" : "passer son questionnaire et signer sa fiche"} : le contrat reste verrouillé jusque-là.`}
          </Alert>
          <SchoolGridReport result={validation.result} planned={validation.grid.general.plannedGearbox} className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-6 print:border-0 print:p-0" />
          <section aria-labelledby="grille-detail" className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-6 print:border-0 print:p-0">
            <h2 id="grille-detail" className="mb-4 text-lg font-extrabold text-ink">
              Détail de la grille
            </h2>
            <SchoolGridDetail grid={validation.grid} automatic={evaluation.gridForm.automatic} />
          </section>
        </div>
      ) : (
        <ReadOnlyNotice>L&apos;abonnement de l&apos;auto-école est impayé : la fiche ne peut pas être validée pour le moment.</ReadOnlyNotice>
      )}
    </>
  );
}

async function BackToQuote({ params, searchParams }: { params: Params; searchParams: Search }) {
  const href = quoteOf((await params).id, await searchParams);
  if (!href) return null;
  return (
    <Alert tone="info" className="mb-4 print:hidden" title="Le devis attend cette évaluation" action={<ButtonLink href={href} variant="secondary">Revenir au devis</ButtonLink>}>
      Une fois la grille validée, le devis s&apos;ouvre avec le volume retenu.
    </Alert>
  );
}

/** « Fiche d'évaluation de départ »: the school's grid in 8 domains, its restitution, « Valider et verrouiller ». */
export default function EvaluationGridPage({ params, searchParams }: PageProps<"/gestion/evaluations/[id]/grille">) {
  return (
    <div data-evaluation-bilan className="w-full">
      <PrintStyle css={SHEET_PRINT_CSS} />
      <Suspense>
        <BackToQuote params={params} searchParams={searchParams} />
      </Suspense>
      <Suspense
        fallback={
          <div>
            <LoadingLabel />
            <Skeleton className="mb-4 h-(--button-height) w-56" />
            <Skeleton className="mb-6 h-16 w-full sm:w-96" />
            <Skeleton className="h-96 w-full rounded-2xl" />
          </div>
        }
      >
        <GridContent params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
