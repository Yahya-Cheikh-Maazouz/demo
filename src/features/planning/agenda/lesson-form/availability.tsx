"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { CircleAlert, CircleCheck, ExternalLink, Info, Loader2, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatDayOfMonth, formatMonthShort, formatWeekdayShort } from "@/lib/format";
import { parisDateTime } from "@/lib/paris-time";
import type { PlanningIssue } from "@/lib/types";
import type { LessonDraftCheckState } from "../agenda-state";

/** « mar. 8 déc. » for a Paris day key. */
export function shortDay(dayKeyValue: string): string {
  const noon = parisDateTime(dayKeyValue, 12).toISOString();
  return `${formatWeekdayShort(noon)} ${formatDayOfMonth(noon)} ${formatMonthShort(noon)}`;
}

/** What the form does for an issue's `resolution` (focus the field to change, tick the exception…). */
export type IssueResolver = (resolution: NonNullable<PlanningIssue["resolution"]>) => void;

type AvailabilityFeedbackProps = {
  /** Last answer of checkLessonDraftAction (null: nothing checked yet). */
  result: LessonDraftCheckState | null;
  checking: boolean;
  /** Why the draft cannot be checked yet (no motif, no date). */
  incomplete: string | null;
  studentId: string | null;
  canException: boolean;
  canCollect: boolean;
  onResolve: IssueResolver;
};

function ResolutionAction({
  issue,
  studentId,
  canException,
  canCollect,
  onResolve,
}: {
  issue: PlanningIssue;
  studentId: string | null;
  canException: boolean;
  canCollect: boolean;
  onResolve: IssueResolver;
}) {
  const action = "inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-sm font-semibold underline-offset-2 hover:underline";
  const collect =
    canCollect && studentId ? (
      <Link href={`/gestion/caisse?eleve=${encodeURIComponent(studentId)}`} target="_blank" rel="noopener" className={cn(action, "text-brand")}>
        Encaisser
        <ExternalLink className="size-3.5" aria-hidden />
        <span className="sr-only">(s&apos;ouvre dans un nouvel onglet)</span>
      </Link>
    ) : null;

  switch (issue.resolution) {
    case "exception":
      if (issue.blocking && canException) {
        return (
          <button type="button" className={cn(action, "text-brand")} onClick={() => onResolve("exception")}>
            Autoriser malgré l&apos;alerte
          </button>
        );
      }
      return collect;
    case "encaisser":
      return (
        <>
          {issue.blocking && canException && (
            <button type="button" className={cn(action, "text-brand")} onClick={() => onResolve("exception")}>
              Autoriser malgré l&apos;alerte
            </button>
          )}
          {collect}
        </>
      );
    case "moniteur":
      return (
        <button type="button" className={cn(action, "text-brand")} onClick={() => onResolve("moniteur")}>
          Changer de moniteur
        </button>
      );
    case "vehicule":
      return (
        <button type="button" className={cn(action, "text-brand")} onClick={() => onResolve("vehicule")}>
          Choisir un véhicule
        </button>
      );
    case "horaire":
      return (
        <button type="button" className={cn(action, "text-brand")} onClick={() => onResolve("horaire")}>
          Changer l&apos;horaire
        </button>
      );
    default:
      return null;
  }
}

/**
 * Availability feedback right above the form's buttons (R05): green « Aucun conflit détecté »,
 * red « Réservation bloquée · … » lines naming the resource and the range, amber warnings each
 * with its resolution action. A live region: screen readers hear the new result.
 */
export function AvailabilityFeedback({ result, checking, incomplete, studentId, canException, canCollect, onResolve }: AvailabilityFeedbackProps) {
  let content: ReactNode;
  if (incomplete) {
    content = (
      <p className="flex items-start gap-2 rounded-xl border border-line bg-subtle px-3.5 py-2.5 text-sm text-ink-muted">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        {incomplete}
      </p>
    );
  } else if (!result) {
    content = (
      <p className="flex items-center gap-2 rounded-xl border border-line bg-subtle px-3.5 py-2.5 text-sm text-ink-muted">
        <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
        Vérification des disponibilités…
      </p>
    );
  } else if (result.status === "error") {
    const details = result.fieldErrors ? Object.values(result.fieldErrors) : [];
    content = (
      <div className="flex items-start gap-2 rounded-xl border border-line bg-subtle px-3.5 py-2.5 text-sm text-ink-muted">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        <div>
          <p>{result.code === "invalide" ? "Complétez le rendez-vous pour vérifier les disponibilités." : result.message}</p>
          {details.length > 0 && (
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {details.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  } else {
    const issues = result.check.issues;
    const blocking = issues.filter((i) => i.blocking);
    const warnings = issues.filter((i) => !i.blocking);
    const prefix = (issue: PlanningIssue) => (issue.occurrence ? `${shortDay(issue.occurrence)} : ` : "");
    content =
      issues.length === 0 ? (
        <p className="flex items-center gap-2 rounded-xl border border-success/25 bg-success-soft px-3.5 py-2.5 text-sm font-semibold text-success">
          <CircleCheck className="size-4 shrink-0" aria-hidden />
          Aucun conflit détecté
        </p>
      ) : (
        <div className="space-y-2">
          {blocking.length > 0 && (
            <ul className="space-y-1.5 rounded-xl border border-danger/25 bg-danger-soft px-3.5 py-2.5 text-sm text-danger">
              {blocking.map((issue) => (
                <li key={`${issue.occurrence ?? ""}${issue.message}`} className="flex flex-wrap items-start gap-x-2 gap-y-1">
                  <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold">Réservation bloquée</span> · {prefix(issue)}
                    {issue.message}
                  </span>
                  <ResolutionAction issue={issue} studentId={studentId} canException={canException} canCollect={canCollect} onResolve={onResolve} />
                </li>
              ))}
            </ul>
          )}
          {warnings.map((issue) => (
            <p
              key={`${issue.occurrence ?? ""}${issue.message}`}
              className="flex flex-wrap items-start gap-x-2 gap-y-1 rounded-xl border border-warning/30 bg-warning-soft px-3.5 py-2.5 text-sm text-warning"
            >
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="font-semibold">Attention</span> · {prefix(issue)}
                {issue.message}
              </span>
              <ResolutionAction issue={issue} studentId={studentId} canException={canException} canCollect={canCollect} onResolve={onResolve} />
            </p>
          ))}
        </div>
      );
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-ink">Disponibilités</p>
        {checking && result && (
          <span className="inline-flex items-center gap-1.5 text-xs text-ink-subtle">
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
            Mise à jour…
          </span>
        )}
      </div>
      <div role="status" aria-live="polite" className={cn("transition-opacity", checking && result && "opacity-70")}>
        {content}
      </div>
    </div>
  );
}
