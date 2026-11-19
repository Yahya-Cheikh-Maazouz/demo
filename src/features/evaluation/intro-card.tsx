import { ClipboardList, Eye, ListChecks, LockKeyhole, Play, RotateCcw, Route, Timer } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { StartingEvaluation } from "@/lib/types";
import { EVALUATION_STATUS_META } from "./meta";

const fact = "rounded-2xl border border-line/80 bg-surface/80 px-3 py-3 sm:px-4";

/**
 * « À réaliser »: what the evaluation is, what it is for, how it works and the single-attempt
 * warning, then « Commencer l'évaluation ». Rendered by EvaluationRunner (client).
 */
export function IntroCard({ evaluation, onStart }: { evaluation: StartingEvaluation; onStart: () => void }) {
  const status = EVALUATION_STATUS_META.a_realiser;
  return (
    <section aria-labelledby="evaluation-intro" className="overflow-hidden rounded-3xl border border-line/80 bg-surface shadow-card">
      <div className="bg-linear-to-br from-brand-soft via-surface to-surface px-5 pt-6 pb-6 sm:px-8 sm:pt-8">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={status.tone} icon={status.icon}>
            <span className="sr-only">Statut : </span>
            {status.label}
          </Badge>
          {evaluation.withAccompaniment && (
            <Badge tone="brand" icon={Route}>
              + volet « Cadre de l&apos;accompagnement »
            </Badge>
          )}
        </div>
        <h2 id="evaluation-intro" className="mt-4 text-2xl leading-tight font-extrabold tracking-[-0.03em] text-ink sm:text-3xl">
          Avant de commencer
        </h2>
        <p className="mt-2 flex items-center gap-2 text-base font-semibold text-ink">
          <ClipboardList className="size-4 shrink-0 text-brand" aria-hidden />
          <span className="min-w-0">
            <span className="sr-only">Questionnaire : </span>
            {evaluation.templateLabel}
          </span>
        </p>

        <dl className="mt-5 grid grid-cols-3 gap-2 sm:max-w-xl">
          <div className={fact}>
            <dt className="text-xs font-semibold text-ink-muted">Questions</dt>
            <dd className="mt-0.5 text-xl font-extrabold tracking-tight text-ink tabular-nums">{evaluation.questionCount}</dd>
          </div>
          <div className={fact}>
            <dt className="text-xs font-semibold text-ink-muted">Durée estimée</dt>
            <dd className="mt-0.5 text-xl font-extrabold tracking-tight text-ink tabular-nums">
              {evaluation.estimatedMinutes}
              <span className="text-sm font-bold"> min</span>
            </dd>
          </div>
          <div className={fact}>
            <dt className="text-xs font-semibold text-ink-muted">Tentative</dt>
            <dd className="mt-0.5 text-xl font-extrabold tracking-tight text-ink">
              1<span className="text-sm font-bold"> seule</span>
            </dd>
          </div>
        </dl>
      </div>

      <div className="space-y-6 border-t border-line px-5 py-6 sm:px-8 sm:py-7">
        <div>
          <h3 className="font-bold text-ink">À quoi sert-elle ?</h3>
          <p className="mt-1.5 text-ink-muted">
            Elle permet à votre auto-école d&apos;estimer le nombre d&apos;heures de formation dont vous aurez besoin. Cette
            estimation sert de base à votre devis et à votre contrat de formation.
          </p>
        </div>

        <div>
          <h3 className="font-bold text-ink">Comment ça se passe ?</h3>
          <ul className="mt-2.5 space-y-2.5 text-sm text-ink">
            <li className="flex items-start gap-2.5">
              <ListChecks className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
              Une question par écran. Vous pouvez revenir en arrière tant que vous n&apos;avez pas terminé.
            </li>
            <li className="flex items-start gap-2.5">
              <Timer className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
              Les exercices de mémoire affichent une courte liste une seule fois, pendant quelques secondes.
            </li>
            <li className="flex items-start gap-2.5">
              <RotateCcw className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
              Vos réponses restent enregistrées sur cet appareil si vous rechargez la page.
            </li>
            <li className="flex items-start gap-2.5">
              <Eye className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
              Votre auto-école complète ensuite l&apos;évaluation par une courte mise en situation au volant, puis la valide.
            </li>
          </ul>
        </div>

        <Alert tone="warning" icon={LockKeyhole} title="Une seule tentative : une fois terminée, l'évaluation est verrouillée.">
          Vous ne pourrez plus modifier vos réponses. En cas de problème technique, seule votre auto-école peut la réinitialiser.
        </Alert>

        <Button size="lg" onClick={onStart} icon={<Play className="size-5" aria-hidden />} className="w-full sm:w-auto">
          Commencer l&apos;évaluation
        </Button>
      </div>
    </section>
  );
}
