import { ClipboardCheck } from "lucide-react";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getStartingEvaluation } from "@/lib/api/evaluation";
import { isReadOnly } from "@/lib/api/subscription-status";
import { requireStudent } from "@/lib/session";
import { EvaluationResultView } from "./evaluation-result";
import { EvaluationRunner } from "./evaluation-runner";
import { IntroCard } from "./intro-card";
import { draftKey } from "./meta";

/**
 * The signed-in student's starting evaluation, by status: the introduction and the questionnaire
 * (« À réaliser »), then the locked result with the evaluation sheet (« À signer », « Signée »,
 * « Validée »). While the school's space is read-only, nothing that would be refused at the end is
 * offered: the introduction without « Commencer l'évaluation », the result without the signature
 * form. Each screen holds the page's <h1>. Render inside <Suspense>.
 */
export async function EvaluationSection() {
  const [evaluation, user, readOnly] = await Promise.all([getStartingEvaluation(), requireStudent(), isReadOnly()]);
  const storageKey = draftKey(user.id, evaluation.templateId, evaluation.withAccompaniment);

  if (evaluation.status === "a_realiser") {
    if (evaluation.steps.length === 0) return <NoQuestionnaire />;
    if (readOnly) return <IntroCard evaluation={evaluation} readOnly />;
    return <EvaluationRunner evaluation={evaluation} storageKey={storageKey} />;
  }
  if (!evaluation.result) return <NoQuestionnaire />;
  return <EvaluationResultView evaluation={evaluation} result={evaluation.result} storageKey={storageKey} readOnly={readOnly} />;
}

/** Should not happen: the school has no questionnaire for this licence yet. */
function NoQuestionnaire() {
  return (
    <div className="flex flex-col items-center rounded-3xl border border-line/80 bg-surface px-6 py-10 text-center shadow-card">
      <span className="flex size-12 items-center justify-center rounded-2xl bg-subtle text-ink-subtle">
        <ClipboardCheck className="size-6" aria-hidden />
      </span>
      <h1 className="mt-4 text-xl font-bold text-ink">Évaluation indisponible</h1>
      <p className="mt-1 max-w-sm text-sm text-ink-muted">
        Votre auto-école n&apos;a pas encore mis en ligne l&apos;évaluation de départ de votre formation. Contactez-la pour
        convenir d&apos;un rendez-vous.
      </p>
    </div>
  );
}

/** The footprint of the introduction (first visit, the most common case). */
export function EvaluationSectionSkeleton() {
  return (
    <div className="space-y-5 sm:space-y-6">
      <LoadingLabel>Chargement de votre évaluation…</LoadingLabel>
      <div className="rounded-3xl border border-line/80 bg-surface p-5 shadow-card sm:p-8">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_15.5rem] lg:gap-10">
          <div className="min-w-0">
            <Skeleton className="h-3 w-56" />
            <Skeleton className="mt-4 h-8 w-full max-w-md sm:h-10" />
            <Skeleton className="mt-2 h-8 w-2/3 max-w-xs sm:h-10" />
            <Skeleton className="mt-4 h-4 w-full max-w-xl" />
            <Skeleton className="mt-2 h-4 w-3/4 max-w-md" />
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
              <Skeleton className="h-16 w-full rounded-2xl sm:w-80" />
              <Skeleton className="h-4 w-56" />
            </div>
            <Skeleton className="mt-5 h-16 w-full rounded-2xl" />
          </div>
          <Skeleton className="h-28 rounded-2xl lg:h-auto" />
        </div>
      </div>
      <div className="rounded-3xl border border-line/80 bg-surface p-5 shadow-card sm:p-8">
        <Skeleton className="h-3 w-44" />
        <Skeleton className="mt-3 h-6 w-72 max-w-full" />
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-36 rounded-2xl" />
          ))}
        </div>
      </div>
      <Skeleton className="h-28 rounded-3xl" />
    </div>
  );
}
