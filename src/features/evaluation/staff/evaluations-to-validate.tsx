import Link from "next/link";
import { ArrowRight, ClipboardCheck, Hourglass } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getEvaluationsOverview } from "@/lib/api/evaluation";
import { getStaffUser } from "@/lib/api/gestion";
import { formatHours, formatRelativeDay, formatTime } from "@/lib/format";
import { can } from "@/lib/permissions";
import { ACCOMPANIMENT_LABEL, studentEvaluationHref, TEMPLATE_SHORT } from "./meta";

/**
 * « À traiter » block of the gestion home: the starting evaluations the students finished and the
 * school must validate and sign, oldest first. Renders nothing without "eleves.voir" or when
 * nothing waits. Render it inside <Suspense fallback={<EvaluationsToValidateCardSkeleton />}>.
 */
export async function EvaluationsToValidateCard() {
  const user = await getStaffUser();
  if (!can(user, "eleves.voir")) return null;
  const overview = await getEvaluationsOverview();
  const rows = overview.rows.filter((row) => row.status === "terminee");
  if (rows.length === 0) return null;

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Évaluations de départ à valider"
        description={`${rows.length} ${rows.length > 1 ? "élèves attendent" : "élève attend"} la validation et la signature de son bilan`}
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
      <ul className="mt-3 divide-y divide-line border-t border-line">
        {rows.map((row) => {
          const name = `${row.firstName} ${row.lastName}`;
          return (
            <li key={row.studentId}>
              <Link
                href={studentEvaluationHref(row.studentId)}
                className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-subtle sm:px-6"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-ink">{name}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
                    <span>{TEMPLATE_SHORT[row.templateId]}</span>
                    {row.withAccompaniment && (
                      <Badge tone="info">
                        {ACCOMPANIMENT_LABEL}
                      </Badge>
                    )}
                    {row.submittedAt && (
                      <span>
                        · Terminée {formatRelativeDay(row.submittedAt, overview.now).toLowerCase()} à {formatTime(row.submittedAt)}
                      </span>
                    )}
                  </span>
                </span>
                {row.estimatedHours !== null && (
                  <span className="shrink-0 text-right">
                    <span className="block font-bold text-ink tabular-nums">{formatHours(row.estimatedHours)}</span>
                    <span className="block text-xs text-ink-subtle">estimées</span>
                  </span>
                )}
                <span className="hidden shrink-0 sm:block">
                  <Badge tone="warning" icon={Hourglass}>
                    À valider
                  </Badge>
                </span>
                <ArrowRight className="size-4 shrink-0 text-ink-subtle" aria-hidden />
                <span className="sr-only">: ouvrir le dossier de {name} pour valider l&apos;évaluation</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

export function EvaluationsToValidateCardSkeleton() {
  return (
    <Card className="pb-2">
      <LoadingLabel>Chargement des évaluations à valider…</LoadingLabel>
      <div className="flex gap-3 px-5 pt-5 sm:px-6 sm:pt-6">
        <Skeleton className="size-9 shrink-0 rounded-xl" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-5 w-64 max-w-full" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
      </div>
      <div className="mt-3 border-t border-line">
        {[0, 1].map((i) => (
          <div key={i} className="flex items-center gap-3 px-5 py-3 sm:px-6">
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-4 w-56 max-w-full" />
            </div>
            <Skeleton className="h-9 w-12" />
          </div>
        ))}
      </div>
    </Card>
  );
}
