import { ClipboardCheck } from "lucide-react";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getStartingEvaluation } from "@/lib/api/evaluation";
import { requireStudent } from "@/lib/session";
import { EvaluationRunner } from "./evaluation-runner";
import { EvaluationSynthesis } from "./evaluation-synthesis";
import { draftKey } from "./meta";

/**
 * The signed-in student's starting evaluation, by status: the interactive questionnaire
 * (« À réaliser »), then the locked synthesis (« Terminée », « Validée et signée »). Render inside <Suspense>.
 */
export async function EvaluationSection() {
  const [evaluation, user] = await Promise.all([getStartingEvaluation(), requireStudent()]);
  const storageKey = draftKey(user.id, evaluation.templateId, evaluation.withAccompaniment);

  switch (evaluation.status) {
    case "a_realiser":
      if (evaluation.questions.length === 0) return <NoQuestionnaire />;
      return <EvaluationRunner evaluation={evaluation} storageKey={storageKey} />;
    case "terminee":
    case "validee":
      if (!evaluation.result) return <NoQuestionnaire />;
      return <EvaluationSynthesis evaluation={evaluation} result={evaluation.result} storageKey={storageKey} />;
  }
}

/** Should not happen: the school has no questionnaire for this licence yet. */
function NoQuestionnaire() {
  return (
    <div className="flex flex-col items-center rounded-3xl border border-line/80 bg-surface px-6 py-10 text-center shadow-card">
      <span className="flex size-12 items-center justify-center rounded-2xl bg-subtle text-ink-subtle">
        <ClipboardCheck className="size-6" aria-hidden />
      </span>
      <h2 className="mt-4 font-semibold text-ink">Évaluation indisponible</h2>
      <p className="mt-1 max-w-sm text-sm text-ink-muted">
        Votre auto-école n&apos;a pas encore mis en ligne l&apos;évaluation de départ de votre formation. Contactez-la pour
        convenir d&apos;un rendez-vous.
      </p>
    </div>
  );
}

/** The footprint of the introduction card (first visit, the most common case). */
export function EvaluationSectionSkeleton() {
  return (
    <div className="overflow-hidden rounded-3xl border border-line/80 bg-surface shadow-card">
      <LoadingLabel>Chargement de votre évaluation…</LoadingLabel>
      <div className="px-5 pt-6 pb-6 sm:px-8 sm:pt-8">
        <Skeleton className="h-6 w-28 rounded-full" />
        <Skeleton className="mt-4 h-8 w-64 max-w-full" />
        <Skeleton className="mt-3 h-5 w-56 max-w-full" />
        <div className="mt-5 grid grid-cols-3 gap-2 sm:max-w-xl">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-17 rounded-2xl" />
          ))}
        </div>
      </div>
      <div className="space-y-6 border-t border-line px-5 py-6 sm:px-8 sm:py-7">
        <div className="space-y-2">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-11/12" />
          <Skeleton className="h-4 w-3/4" />
        </div>
        <div className="space-y-2.5">
          <Skeleton className="h-5 w-48" />
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-4 w-full max-w-xl" />
          ))}
        </div>
        <Skeleton className="h-20 w-full rounded-2xl" />
        <Skeleton className="h-12 w-full rounded-xl sm:w-60" />
      </div>
    </div>
  );
}
