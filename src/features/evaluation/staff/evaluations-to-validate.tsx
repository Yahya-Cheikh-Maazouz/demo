import Link from "next/link";
import { ArrowRight, ClipboardCheck, FilePlus2, FileSignature } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getEvaluationsOverview } from "@/lib/api/evaluation";
import { getStaffUser } from "@/lib/api/gestion";
import { formatHours, formatRelativeDay, formatTime } from "@/lib/format";
import { can } from "@/lib/permissions";
import type { EvaluationsOverviewRow } from "@/lib/types";
import { rangeLabel } from "../meta";
import { ACCOMPANIMENT_LABEL, quoteHref, studentEvaluationHref, TEMPLATE_SHORT } from "./meta";

/**
 * « À traiter » block of the gestion home, two lists: « Évaluations à valider » (signed by the
 * student, to validate after the practical part, oldest signature first) and « Devis à préparer »
 * (signed sheet, no quote in progress; only with "administratif.gerer", which the quote form
 * needs). Renders nothing without "eleves.voir" or when both lists are empty. Render it inside
 * <Suspense fallback={<EvaluationsToValidateCardSkeleton />}>.
 */
export async function EvaluationsToValidateCard() {
  const user = await getStaffUser();
  if (!can(user, "eleves.voir")) return null;
  const overview = await getEvaluationsOverview();
  const toValidate = overview.rows.filter((row) => row.status === "signee");
  const toQuote = can(user, "administratif.gerer") ? overview.rows.filter((row) => row.quoteToPrepare) : [];
  if (toValidate.length === 0 && toQuote.length === 0) return null;

  const parts: string[] = [];
  if (toValidate.length > 0) parts.push(`${toValidate.length} ${toValidate.length > 1 ? "fiches à valider" : "fiche à valider"}`);
  if (toQuote.length > 0) parts.push(`${toQuote.length} devis à préparer`);

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Évaluations de départ"
        description={parts.join(" · ")}
        icon={<ClipboardCheck className="size-5" aria-hidden />}
        action={
          <Link
            href="/gestion/evaluations"
            className="inline-flex h-10 items-center rounded-lg px-2 text-sm font-semibold text-brand hover:bg-brand-soft"
          >
            Tout voir<span className="sr-only"> : évaluations de départ</span>
          </Link>
        }
      />

      {toValidate.length > 0 && (
        <section aria-labelledby="accueil-evaluations-a-valider" className="mt-3 border-t border-line">
          <h3 id="accueil-evaluations-a-valider" className="flex items-center gap-2 px-5 pt-3 text-sm font-bold text-ink sm:px-6">
            <FileSignature className="size-4 text-warning" aria-hidden />
            Évaluations à valider
            <span className="font-semibold text-ink-muted tabular-nums">({toValidate.length})</span>
          </h3>
          <ul className="mt-1 divide-y divide-line">
            {toValidate.map((row) => (
              <li key={row.studentId}>
                <RowLink
                  href={studentEvaluationHref(row.studentId)}
                  row={row}
                  when={row.signedAt ? `Signée ${formatRelativeDay(row.signedAt, overview.now).toLowerCase()} à ${formatTime(row.signedAt)}` : null}
                  figure={row.range ? rangeLabel(row.range) : null}
                  figureDetail="estimées"
                  srAction="ouvrir le dossier pour valider la fiche après le bilan pratique"
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      {toQuote.length > 0 && (
        <section aria-labelledby="accueil-devis-a-preparer" className="mt-3 border-t border-line">
          <h3 id="accueil-devis-a-preparer" className="flex items-center gap-2 px-5 pt-3 text-sm font-bold text-ink sm:px-6">
            <FilePlus2 className="size-4 text-brand" aria-hidden />
            Devis à préparer
            <span className="font-semibold text-ink-muted tabular-nums">({toQuote.length})</span>
          </h3>
          <ul className="mt-1 divide-y divide-line">
            {toQuote.map((row) => {
              const hours = row.finalHours ?? row.packageHours;
              return (
                <li key={row.studentId}>
                  <RowLink
                    href={quoteHref(row.studentId)}
                    row={row}
                    when={row.status === "validee" ? "Fiche validée" : "Fiche signée par l'élève"}
                    figure={hours !== null ? formatHours(hours) : null}
                    figureDetail={row.finalHours !== null ? "retenues" : "forfait"}
                    srAction="préparer le devis à partir de la fiche signée"
                  />
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </Card>
  );
}

function RowLink({
  href,
  row,
  when,
  figure,
  figureDetail,
  srAction,
}: {
  href: string;
  row: EvaluationsOverviewRow;
  when: string | null;
  figure: string | null;
  figureDetail: string;
  srAction: string;
}) {
  const name = `${row.firstName} ${row.lastName}`;
  return (
    <Link href={href} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-subtle sm:px-6">
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-ink">{name}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
          <span>{TEMPLATE_SHORT[row.templateId]}</span>
          {row.withAccompaniment && <Badge tone="info">{ACCOMPANIMENT_LABEL}</Badge>}
        </span>
        {/* On its own line: inline, it wrapped under the badge starting with a lone « · ». */}
        {when && <span className="mt-0.5 block text-sm text-ink-muted">{when}</span>}
      </span>
      {figure && (
        <span className="shrink-0 text-right">
          <span className="block font-bold text-ink tabular-nums">{figure}</span>
          <span className="block text-xs text-ink-subtle">{figureDetail}</span>
        </span>
      )}
      <ArrowRight className="size-4 shrink-0 text-ink-subtle" aria-hidden />
      <span className="sr-only">: {srAction}</span>
    </Link>
  );
}

export function EvaluationsToValidateCardSkeleton() {
  return (
    <Card className="pb-2">
      <LoadingLabel>Chargement des évaluations de départ…</LoadingLabel>
      <div className="flex gap-3 px-5 pt-5 sm:px-6 sm:pt-6">
        <Skeleton className="size-9 shrink-0 rounded-xl" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-5 w-52 max-w-full" />
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
      </div>
      {[0, 1].map((group) => (
        <div key={group} className="mt-3 border-t border-line">
          <Skeleton className="mx-5 mt-3 h-4 w-40 sm:mx-6" />
          <div className="flex items-center gap-3 px-5 py-3 sm:px-6">
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-4 w-56 max-w-full" />
            </div>
            <Skeleton className="h-9 w-14" />
          </div>
        </div>
      ))}
    </Card>
  );
}
