import { BadgeCheck, ClipboardCheck, Lightbulb } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ReadOnlyGate } from "@/features/abonnement/read-only-gate";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { formatDate, formatHours, formatPercent } from "@/lib/format";
import type { InstructorEvaluation } from "@/lib/types";
import { DimensionBars } from "./dimension-bars";
import { rangeLabel, rangeSpoken } from "./meta";
import { STAFF_STATUS_META } from "./staff/meta";
import { ValidateEvaluationButton } from "./staff/validate-dialog";

/**
 * « Évaluation de départ » on the instructor's lesson sheet (PWA moniteur): the client places
 * the evaluation in the gérant's and the instructor's spaces, and its attention points are « à
 * vérifier pendant le bilan pratique », which the instructor does in the car. Status, estimate,
 * the 4 dimensions, attention points and the school's validation; never the balance, the quote
 * nor the answers in detail. An instructor the gérant granted "eleves.gerer" validates the signed
 * sheet here (`validationForm`, same dialog as the student file); the others read who does it.
 * Server component: render it inside the lesson sheet's <Suspense>.
 */
export function InstructorEvaluationCard({ evaluation, lessonId }: { evaluation: InstructorEvaluation; lessonId: string }) {
  const { student, result, validation, validationForm } = evaluation;
  const status = STAFF_STATUS_META[evaluation.status];

  return (
    <Card>
      <CardHeader icon={<ClipboardCheck className="size-5" aria-hidden />} title="Évaluation de départ" description={evaluation.templateLabel} />
      <CardBody className="space-y-5">
        <p>
          <span className="sr-only">Statut : </span>
          <Badge tone={status.tone} icon={status.icon}>
            {status.label}
          </Badge>
        </p>

        {!result ? (
          <p className="text-sm text-ink-muted">
            {student.firstName} n&apos;a pas encore passé son évaluation de départ : elle se fait depuis son espace élève.
          </p>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-brand p-4 text-on-brand">
                <dt className="text-[0.6875rem] font-bold tracking-[0.14em] uppercase">Volume prévisionnel</dt>
                <dd className="mt-1 text-2xl font-extrabold tracking-[-0.02em] tabular-nums">
                  <span aria-hidden>{rangeLabel(result.range)}</span>
                  <span className="sr-only">{rangeSpoken(result.range)}</span>
                </dd>
                <dd className="text-sm">Forfait {formatHours(result.packageHours)}</dd>
              </div>
              <div className="rounded-2xl bg-subtle p-4">
                <dt className="text-xs font-semibold text-ink-muted">Profil global</dt>
                <dd className="mt-1 text-2xl font-extrabold text-ink tabular-nums">{formatPercent(result.percent)}</dd>
                <dd className="text-sm text-ink-muted tabular-nums">
                  {result.points} / {result.maxPoints} points
                </dd>
              </div>
            </dl>

            <DimensionBars scores={result.dimensions} />

            {result.attentionPoints.length > 0 && (
              <section aria-labelledby="moniteur-evaluation-attention">
                <h3 id="moniteur-evaluation-attention" className="text-sm font-bold text-ink">
                  À vérifier pendant le bilan pratique
                </h3>
                <ul className="mt-2 space-y-2">
                  {result.attentionPoints.map((point) => (
                    <li key={point} className="flex items-start gap-2 rounded-xl bg-subtle px-3 py-2.5 text-sm text-ink">
                      <Lightbulb className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
                      {point}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {validation ? (
              <div className="flex items-start gap-2 rounded-2xl bg-success-soft p-3 text-sm text-ink">
                <BadgeCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p>
                    Validée le {formatDate(validation.validatedAt)} par {validation.validatedBy} :{" "}
                    <span className="font-semibold">{formatHours(validation.finalHours)} retenues</span>
                    {validation.preconisedHours !== null && validation.preconisedHours !== validation.finalHours
                      ? ` (${formatHours(validation.preconisedHours)} préconisées)`
                      : ""}
                    .
                  </p>
                  {validation.practicalScores.length > 0 && (
                    <>
                      <p className="mt-1.5 font-semibold tabular-nums">
                        Bilan pratique : {validation.practicalPoints} / {validation.practicalMax} points
                      </p>
                      <ul className="mt-1 space-y-0.5 text-ink-muted">
                        {validation.practicalScores.map((score, index) => (
                          <li key={score.id} className="flex items-baseline justify-between gap-3">
                            <span className="min-w-0">
                              {index + 1}. {score.label}
                            </span>
                            <span className="shrink-0 font-semibold text-ink tabular-nums">
                              {score.score} / {score.max}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
              </div>
            ) : validationForm && evaluation.signedAt ? (
              <div className="space-y-3 rounded-2xl border border-line p-4">
                <p className="text-sm text-ink-muted">
                  Fiche signée par {student.firstName} le {formatDate(evaluation.signedAt)}. Après la mise en situation au volant,
                  notez les {validationForm.practical.length} critères sur 10
                  {validationForm.preconisationGearbox ? " : le score propose les heures préconisées" : ""}, puis confirmez le volume
                  retenu.
                </p>
                <ReadOnlyGate fallback={<ReadOnlyNotice>La fiche ne peut pas être validée pour le moment. Voyez avec l&apos;accueil.</ReadOnlyNotice>}>
                  <ValidateEvaluationButton
                    target={{ lessonId }}
                    firstName={student.firstName}
                    range={result.range}
                    packageHours={result.packageHours}
                    legalMinimumHours={validationForm.legalMinimumHours}
                    hoursBounds={validationForm.finalHoursBounds}
                    practical={validationForm.practical}
                    preconisationGearbox={validationForm.preconisationGearbox}
                  />
                </ReadOnlyGate>
              </div>
            ) : (
              <p className="text-sm text-ink-muted">
                {evaluation.signedAt
                  ? `Fiche signée par ${student.firstName} le ${formatDate(evaluation.signedAt)}. Après le bilan pratique, l'accueil ou le gérant valide la fiche et fixe le volume retenu.`
                  : `${student.firstName} doit encore signer sa fiche depuis son espace élève.`}
              </p>
            )}
          </>
        )}
      </CardBody>
    </Card>
  );
}
