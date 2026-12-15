import { BadgeCheck, CalendarDays, Check, Download, LockKeyhole, Route, UserRound } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { formatDate, formatDateShort, formatHours, formatPercent, formatTime } from "@/lib/format";
import type { EvaluationResult, EvaluationValidation, StartingEvaluation } from "@/lib/types";
import { ClearEvaluationDraft } from "./clear-draft";
import { DimensionBars } from "./dimension-bars";
import { FREE_CHOICE_NOTE, rangeLabel, rangeSpoken } from "./meta";
import { NextStepNote } from "./next-step";
import { SheetSignatureCard } from "./sheet-signature";

const RESULT_TITLE_ID = "evaluation-resultat";

const card = "rounded-3xl border border-line/80 bg-surface p-5 shadow-card";
const cardTitle = "mt-2 text-lg leading-snug font-bold tracking-[-0.02em] text-ink";

const hoursWord = (hours: number) => (hours > 1 ? "heures" : "heure");

type ResultProps = {
  evaluation: StartingEvaluation;
  /** The frozen result ("terminee", "signee" or "validee"). */
  result: EvaluationResult;
  /** The questionnaire draft in this browser, removed once the answers are locked. */
  storageKey: string;
  /** The school's space is read-only: the signature form gives way to a notice. */
  readOnly: boolean;
};

/**
 * « Terminée », « Signée », « Validée » (client's prototype, screen 3): the recommended volume
 * and the preselected package, the aptitudes, the suggested plan, the attention points, the
 * accompaniment for AAC / CS, then the evaluation sheet (to sign, or signed with the contract
 * unlocked), the school's validation after the practical part, the next step and the printable
 * sheet. The answers stay locked: no « Recommencer », only the school resets an evaluation.
 *
 * Keep the blocks before the sheet card in the same places whatever the status: the card is a
 * client component that confirms the signature once the page has refreshed.
 */
export function EvaluationResultView({ evaluation, result, storageKey, readOnly }: ResultProps) {
  const { validation, studentSignature } = evaluation;
  const hours = validation?.finalHours ?? result.packageHours;

  return (
    <div className="space-y-5 sm:space-y-6">
      <ClearEvaluationDraft storageKey={storageKey} focusId={RESULT_TITLE_ID} />

      <section aria-labelledby={RESULT_TITLE_ID} className="overflow-hidden rounded-3xl border border-line/80 bg-surface shadow-card">
        <div className="grid gap-6 bg-linear-to-br from-brand-soft via-surface to-surface p-5 sm:p-8 lg:grid-cols-[minmax(0,1fr)_15.5rem] lg:items-center lg:gap-10">
          <div className="min-w-0">
            <p className="eyebrow">
              Estimation personnalisée · <time dateTime={result.submittedAt}>{formatDateShort(result.submittedAt)}</time>
            </p>
            <h1
              id={RESULT_TITLE_ID}
              tabIndex={-1}
              className="mt-3 scroll-mt-24 text-[1.75rem] leading-[1.08] font-extrabold tracking-[-0.035em] text-ink outline-none sm:text-4xl"
            >
              Votre parcours recommandé
            </h1>
            <p className="mt-3 max-w-xl text-base text-ink-muted">
              Le calcul croise vos {evaluation.criteriaCount} réponses. Il constitue une base de discussion avec l&apos;enseignant,
              pas un engagement d&apos;achat.
            </p>
            <p className="mt-3 text-sm font-semibold text-ink">
              <span className="sr-only">Questionnaire : </span>
              {evaluation.templateLabel}
            </p>
          </div>

          <div className="rounded-2xl bg-brand px-5 py-6 text-center text-on-brand shadow-raised [print-color-adjust:exact]">
            <p className="text-[0.6875rem] font-bold tracking-[0.14em] uppercase">Volume prévisionnel</p>
            <p className="mt-2 text-5xl leading-none font-extrabold tracking-[-0.04em] tabular-nums">
              <span aria-hidden>{rangeLabel(result.range)}</span>
              <span className="sr-only">{rangeSpoken(result.range)}</span>
            </p>
            <p className="mt-2.5 text-sm font-semibold">Forfait {formatHours(result.packageHours)} pré-sélectionné</p>
          </div>
        </div>
      </section>

      <div className="grid gap-5 sm:gap-6 lg:grid-cols-5">
        <section aria-labelledby="evaluation-aptitudes" className={`${card} min-w-0 lg:col-span-3`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="eyebrow">Synthèse des aptitudes</p>
              <h2 id="evaluation-aptitudes" className={cardTitle}>
                Profil global · {formatPercent(result.percent)}
              </h2>
            </div>
            <p className="shrink-0 rounded-xl bg-brand-soft px-2.5 py-1.5 text-sm font-bold text-brand tabular-nums">
              {result.points} / {result.maxPoints}
              <span className="sr-only"> points</span>
            </p>
          </div>
          <DimensionBars scores={result.dimensions} className="mt-5" />
        </section>

        <section aria-labelledby="evaluation-plan" className={`${card} flex min-w-0 flex-col lg:col-span-2`}>
          <p className="eyebrow">Plan de formation suggéré</p>
          <h2 id="evaluation-plan" className={cardTitle}>
            Un calendrier réaliste
          </h2>
          <ul className="mt-4 flex flex-1 flex-col justify-around gap-3 text-sm text-ink">
            <li className="flex items-start gap-2.5">
              <CalendarDays className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
              <span className="font-semibold">
                {result.plan.rhythm} · {result.plan.duration}
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <Check className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
              Forfait {hours} {hoursWord(hours)} {validation ? "retenu" : "préparé"} pour le devis
            </li>
            <li className="flex items-start gap-2.5">
              <UserRound className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
              {validation ? `Bilan pratique validé par ${validation.validatedBy}` : "Bilan à confirmer avec un enseignant"}
            </li>
          </ul>
        </section>
      </div>

      {result.attentionPoints.length > 0 && (
        <section aria-labelledby="evaluation-attention" className={`${card} lg:flex lg:items-center lg:gap-8`}>
          <div className="shrink-0 lg:w-64">
            <p className="eyebrow">Points d&apos;attention pédagogiques</p>
            <h2 id="evaluation-attention" className={cardTitle}>
              À vérifier pendant le bilan pratique
            </h2>
          </div>
          <ul className="mt-4 grid min-w-0 flex-1 gap-2 sm:grid-cols-2 lg:mt-0">
            {result.attentionPoints.map((point) => (
              <li key={point} className="flex items-start gap-2 rounded-xl bg-subtle/80 px-3 py-2.5 text-sm text-ink">
                <Check className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
                {point}
              </li>
            ))}
          </ul>
        </section>
      )}

      {result.accompaniment && (
        <section aria-labelledby="evaluation-accompagnement" className={card}>
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <Route className="size-4.5" aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="eyebrow">Cadre de l&apos;accompagnement</p>
                <h2 id="evaluation-accompagnement" className={cardTitle}>
                  Votre conduite accompagnée ou supervisée
                </h2>
              </div>
            </div>
            <p className="shrink-0 rounded-xl bg-subtle px-2.5 py-1.5 text-sm font-bold text-ink tabular-nums">
              {result.accompaniment.points} / {result.accompaniment.maxPoints}
              <span className="sr-only"> points</span>
            </p>
          </div>
          <p className="mt-4 text-sm text-ink">{result.accompaniment.summary}</p>
          <DimensionBars
            scores={[
              {
                id: "accompagnement",
                label: "Accompagnement",
                points: result.accompaniment.points,
                maxPoints: result.accompaniment.maxPoints,
                percent: result.accompaniment.percent,
              },
            ]}
            className="mt-4"
          />
          <p className="mt-3 text-xs text-ink-subtle">Informatif : ce volet n&apos;entre pas dans le calcul de vos heures.</p>
        </section>
      )}

      <SheetSignatureCard
        signature={studentSignature}
        acknowledgementText={evaluation.acknowledgementText}
        contract={evaluation.contract}
        validation={validation ? { validatedAt: validation.validatedAt, validatedBy: validation.validatedBy } : null}
        readOnly={readOnly}
      />

      {validation && <SchoolValidation validation={validation} result={result} />}

      {studentSignature && (
        <div className={`${card} flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between`}>
          <NextStepNote quote={evaluation.quote} hours={hours} />
          {evaluation.sheetHref && (
            <ButtonLink
              href={`${evaluation.sheetHref}?imprimer=1`}
              variant="secondary"
              icon={<Download className="size-4" aria-hidden />}
              className="w-full shrink-0 sm:w-auto"
            >
              Générer la fiche PDF
            </ButtonLink>
          )}
        </div>
      )}

      <div className="space-y-2 text-center">
        <p className="inline-flex items-start gap-1.5 text-xs font-semibold text-ink-muted">
          <LockKeyhole className="mt-px size-3.5 shrink-0" aria-hidden />
          Vos réponses sont verrouillées : seule l&apos;auto-école peut réinitialiser l&apos;évaluation.
        </p>
        <p className="mx-auto max-w-2xl text-sm text-ink-muted">{FREE_CHOICE_NOTE}</p>
      </div>
    </div>
  );
}

/**
 * « Validée »: the school's validation after the practical part (retained hours, the 5 criteria
 * out of 10 with their total out of 50 and the preconised hours, comment, signatory).
 */
function SchoolValidation({ validation, result }: { validation: EvaluationValidation; result: EvaluationResult }) {
  const inRange = validation.finalHours >= result.range.min && validation.finalHours <= result.range.max;
  const preconised = validation.preconisedHours;
  const volumeNote =
    preconised !== null
      ? preconised === validation.finalHours
        ? "Le volume préconisé par votre bilan pratique"
        : `Ajusté par rapport aux ${formatHours(preconised)} préconisées`
      : `${inRange ? "Dans la fourchette estimée" : "Ajusté par rapport à l'estimation"} (${rangeLabel(result.range)})`;
  return (
    <section aria-labelledby="evaluation-validation" className={card}>
      <div className="flex items-start gap-3 sm:gap-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success">
          <BadgeCheck className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="eyebrow">Bilan pratique</p>
          <h2 id="evaluation-validation" className="mt-1.5 text-lg leading-snug font-bold text-ink">
            Validée par votre auto-école
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Par <span className="font-semibold text-ink">{validation.validatedBy}</span> le{" "}
            <time dateTime={validation.validatedAt}>
              {formatDate(validation.validatedAt)} à {formatTime(validation.validatedAt)}
            </time>
            , après une mise en situation au volant.
          </p>
        </div>
      </div>

      <div className="mt-5 grid gap-5 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)] sm:gap-8">
        <div className="rounded-2xl bg-brand-soft px-5 py-4 sm:self-start">
          <p className="text-[0.6875rem] font-bold tracking-[0.14em] text-brand uppercase">Volume retenu</p>
          <p className="mt-1 text-3xl font-extrabold tracking-[-0.03em] text-ink tabular-nums">{formatHours(validation.finalHours)}</p>
          <p className="mt-1 text-xs text-ink-muted">{volumeNote}</p>
        </div>
        {validation.practicalScores.length > 0 && (
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h3 className="text-sm font-bold text-ink">Mise en situation au volant</h3>
              <p className="text-sm font-bold text-ink tabular-nums">
                {validation.practicalPoints} / {validation.practicalMax} points
                {preconised !== null && (
                  <span className="font-semibold text-ink-muted"> · {formatHours(preconised)} préconisées</span>
                )}
              </p>
            </div>
            <DimensionBars
              scores={validation.practicalScores.map((s) => ({
                id: s.id,
                label: s.label,
                points: s.score,
                maxPoints: s.max,
                percent: s.max > 0 ? Math.round((s.score / s.max) * 100) : 0,
              }))}
              showPoints
              className="mt-3"
            />
          </div>
        )}
      </div>

      {validation.comment && (
        <figure className="mt-5 border-t border-line pt-5">
          <blockquote className="border-l-4 border-brand/40 pl-4 text-sm whitespace-pre-line text-ink">{validation.comment}</blockquote>
          <figcaption className="mt-2 pl-5 text-sm text-ink-muted">{validation.validatedBy}</figcaption>
        </figure>
      )}
    </section>
  );
}
