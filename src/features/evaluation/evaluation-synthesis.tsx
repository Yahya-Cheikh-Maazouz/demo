import { CalendarDays, Download, FileText, FolderOpen, Gauge, Info, LockKeyhole, MessageSquareText } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { TONE_BORDER, TONE_SOFT } from "@/components/ui/tone";
import { cn } from "@/lib/cn";
import { formatDate, formatHours, formatPercent, formatTime } from "@/lib/format";
import type { EvaluationResult, EvaluationValidation, StartingEvaluation } from "@/lib/types";
import { ClearEvaluationDraft } from "./clear-draft";
import { EVALUATION_STATUS_META, hoursWord } from "./meta";
import { RubricScoreList } from "./rubric-scores";

const SYNTHESIS_TITLE_ID = "evaluation-synthese";
const BILAN_HINT_ID = "evaluation-bilan-disponibilite";

const darkEyebrow = "text-[0.6875rem] font-bold tracking-[0.14em] text-brand-bright uppercase";
const groupTitle = "mb-3 text-xs font-bold tracking-[0.14em] text-ink-subtle uppercase";

type SynthesisProps = {
  evaluation: StartingEvaluation;
  /** The frozen result (the evaluation is "terminee" or "validee"). */
  result: EvaluationResult;
  /** The draft of the questionnaire in this browser, removed once the evaluation is locked. */
  storageKey: string;
};

/**
 * « Terminée » and « Validée et signée »: the read-only synthesis. Estimated (or retained) hours,
 * score per rubric, the school's signature and comment once validated, and the bilan, downloadable
 * only once validated. The correct answers are never shown.
 */
export function EvaluationSynthesis({ evaluation, result, storageKey }: SynthesisProps) {
  const validation = evaluation.status === "validee" ? evaluation.validation : null;

  return (
    <div className="space-y-6">
      <ClearEvaluationDraft storageKey={storageKey} focusId={SYNTHESIS_TITLE_ID} />
      <StatusBanner result={result} validation={validation} />

      <div className="grid gap-6 lg:grid-cols-5">
        <HoursCard result={result} validation={validation} />

        <Card className="min-w-0 lg:col-span-3">
          <CardHeader
            title="Vos résultats par compétence"
            description={
              <>
                {evaluation.templateLabel} · score global <span className="font-semibold text-ink tabular-nums">{formatPercent(result.percent)}</span>
              </>
            }
            icon={<Gauge className="size-5" aria-hidden />}
          />
          <CardBody>
            <h3 className={groupTitle}>Questionnaire</h3>
            <RubricScoreList scores={result.rubricScores} showSource={false} />
            {validation && validation.practicalScores.length > 0 ? (
              <div className="mt-6 border-t border-line pt-5">
                <h3 className={groupTitle}>Mise en situation au volant</h3>
                <RubricScoreList scores={validation.practicalScores} showSource={false} />
                <p className="mt-3 text-xs text-ink-subtle">Notées par votre moniteur lors de la mise en situation.</p>
              </div>
            ) : (
              <p className="mt-6 flex items-start gap-2 rounded-2xl bg-subtle/70 p-3 text-sm text-ink-muted">
                <Info className="mt-0.5 size-4 shrink-0 text-ink-subtle" aria-hidden />
                Les rubriques « Habiletés » et « Émotivité » seront notées par votre moniteur lors d&apos;une courte mise en
                situation au volant.
              </p>
            )}
          </CardBody>
        </Card>
      </div>

      {validation && validation.comment && (
        <Card className="p-5 sm:p-6">
          <h2 className="flex items-center gap-2 text-base font-bold tracking-[-0.01em] text-ink">
            <MessageSquareText className="size-5 shrink-0 text-brand" aria-hidden />
            Observations de votre auto-école
          </h2>
          <figure className="mt-3">
            <blockquote className="border-l-4 border-brand/40 pl-4 text-ink">{validation.comment}</blockquote>
            <figcaption className="mt-2 pl-5 text-sm text-ink-muted">{validation.validatedBy}</figcaption>
          </figure>
        </Card>
      )}

      <BilanCard bilanHref={validation ? evaluation.bilanHref : null} />
      <NextSteps validated={validation !== null} />
    </div>
  );
}

function StatusBanner({ result, validation }: { result: EvaluationResult; validation: EvaluationValidation | null }) {
  const status = EVALUATION_STATUS_META[validation ? "validee" : "terminee"];
  const Icon = status.icon;
  return (
    <section
      aria-labelledby={SYNTHESIS_TITLE_ID}
      className={cn("flex items-start gap-4 rounded-3xl border p-5 sm:p-6", TONE_SOFT[status.tone], TONE_BORDER[status.tone])}
    >
      <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-surface shadow-card">
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <h2 id={SYNTHESIS_TITLE_ID} tabIndex={-1} className="text-lg leading-snug font-bold text-ink outline-none sm:text-xl">
          {validation ? "Évaluation validée et signée" : "Évaluation terminée · en attente de validation par votre auto-école"}
        </h2>
        {validation ? (
          <p className="mt-1 text-sm text-ink-muted">
            Validée et signée par <span className="font-semibold text-ink">{validation.validatedBy}</span> le{" "}
            <time dateTime={validation.validatedAt}>
              {formatDate(validation.validatedAt)} à {formatTime(validation.validatedAt)}
            </time>
            .
          </p>
        ) : (
          <p className="mt-1 text-sm text-ink-muted">
            Terminée le{" "}
            <time dateTime={result.submittedAt}>
              {formatDate(result.submittedAt)} à {formatTime(result.submittedAt)}
            </time>
            . Votre auto-école va vérifier vos résultats.
          </p>
        )}
        <p className="mt-2 flex items-start gap-1.5 text-xs font-semibold text-ink-muted">
          <LockKeyhole className="mt-px size-3.5 shrink-0" aria-hidden />
          Vos réponses sont verrouillées : l&apos;évaluation ne se passe qu&apos;une fois.
        </p>
      </div>
    </section>
  );
}

function HoursCard({ result, validation }: { result: EvaluationResult; validation: EvaluationValidation | null }) {
  const hours = validation ? validation.finalHours : result.estimatedHours;
  const qualifier = validation ? "retenue" : "estimée";
  const note = validation
    ? validation.finalHours === result.estimatedHours
      ? "Votre auto-école a confirmé l'estimation après la mise en situation au volant."
      : "Votre auto-école a ajusté l'estimation après la mise en situation au volant."
    : "Estimation provisoire : votre auto-école la confirmera ou l'ajustera après une courte mise en situation au volant.";

  return (
    <section
      aria-labelledby="evaluation-heures"
      className="relative min-w-0 overflow-hidden rounded-3xl bg-sidebar p-5 text-white shadow-raised sm:p-6 lg:col-span-2"
    >
      <div aria-hidden className="pointer-events-none absolute -top-24 -right-16 size-64 rounded-full bg-brand/35 blur-3xl" />
      <div className="relative">
        <h2 id="evaluation-heures" className={darkEyebrow}>
          {validation ? "Volume de formation retenu" : "Volume de formation estimé"}
        </h2>
        <p className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="text-6xl leading-none font-extrabold tracking-[-0.04em] tabular-nums">{hours}</span>
          <span className="text-lg leading-snug font-bold">
            {hoursWord(hours)} de conduite {hours > 1 ? `${qualifier}s` : qualifier}
          </span>
        </p>

        <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-white/15 pt-4 text-sm">
          {validation && (
            <div>
              <dt className="text-white/70">Estimation du questionnaire</dt>
              <dd className="font-bold tabular-nums">{formatHours(result.estimatedHours)}</dd>
            </div>
          )}
          <div>
            <dt className="text-white/70">Score du questionnaire</dt>
            <dd className="font-bold tabular-nums">{formatPercent(result.percent)}</dd>
          </div>
          <div>
            <dt className="text-white/70">Minimum légal</dt>
            <dd className="font-bold tabular-nums">
              {result.legalMinimumHours !== null ? formatHours(result.legalMinimumHours) : "Aucun minimum fixe"}
            </dd>
          </div>
          <div className={validation ? undefined : "col-span-2"}>
            <dt className="text-white/70">Volume habituel</dt>
            <dd className="font-bold">{result.usualRange}</dd>
          </div>
        </dl>
        <p className="mt-4 text-sm text-white/80">{note}</p>
      </div>
    </section>
  );
}

function BilanCard({ bilanHref }: { bilanHref: string | null }) {
  return (
    <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
          <FileText className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="font-bold text-ink">Bilan d&apos;évaluation de départ</h2>
          <p id={BILAN_HINT_ID} className="mt-0.5 text-sm text-ink-muted">
            {bilanHref
              ? "Le document signé, base de votre devis et de votre contrat de formation. Il est aussi rangé dans Mes documents."
              : "Disponible dès que votre auto-école aura validé et signé votre évaluation."}
          </p>
        </div>
      </div>
      {bilanHref ? (
        <ButtonLink href={bilanHref} icon={<Download className="size-4" aria-hidden />} className="w-full shrink-0 sm:w-auto">
          Télécharger le bilan (PDF)
        </ButtonLink>
      ) : (
        // Stays focusable (aria-disabled, no action) so that the reason is read with it.
        <Button
          variant="secondary"
          aria-disabled="true"
          aria-describedby={BILAN_HINT_ID}
          icon={<LockKeyhole className="size-4" aria-hidden />}
          className="w-full shrink-0 sm:w-auto"
        >
          Télécharger le bilan (PDF)
        </Button>
      )}
    </Card>
  );
}

function NextSteps({ validated }: { validated: boolean }) {
  if (validated) {
    return (
      <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="min-w-0">
          <h2 className="font-bold text-ink">Et maintenant ?</h2>
          <p className="mt-0.5 text-sm text-ink-muted">
            Votre devis et votre contrat de formation s&apos;appuient sur ce volume d&apos;heures. Retrouvez-les dans vos
            documents, puis réservez vos leçons.
          </p>
        </div>
        <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
          <ButtonLink href="/eleve/documents" variant="secondary" icon={<FolderOpen className="size-4" aria-hidden />}>
            Mes documents
          </ButtonLink>
          <ButtonLink href="/eleve/planning" variant="secondary" icon={<CalendarDays className="size-4" aria-hidden />}>
            Réserver une leçon
          </ButtonLink>
        </div>
      </Card>
    );
  }

  return (
    <Card className="p-5 sm:p-6">
      <h2 className="font-bold text-ink">Et maintenant ?</h2>
      <ol className="mt-3 space-y-3 text-sm text-ink">
        {[
          "Un moniteur vous retrouve pour une courte mise en situation au volant : installation, maniement du volant, gestion du stress.",
          "Votre auto-école valide et signe le bilan, en confirmant ou en ajustant le volume d'heures.",
          "Votre devis et votre contrat de formation sont établis sur cette base.",
        ].map((step, i) => (
          <li key={step} className="flex items-start gap-3">
            <span
              aria-hidden
              className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-bold text-brand tabular-nums"
            >
              {i + 1}
            </span>
            <span className="pt-0.5">{step}</span>
          </li>
        ))}
      </ol>
    </Card>
  );
}
