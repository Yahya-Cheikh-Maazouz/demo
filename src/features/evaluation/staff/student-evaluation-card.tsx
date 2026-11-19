import { ClipboardCheck, FilePlus2, FileText, History } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getStudentEvaluation } from "@/lib/api/evaluation";
import { getStaffUser } from "@/lib/api/gestion";
import { formatDate, formatHours, formatPercent, formatTime } from "@/lib/format";
import { can } from "@/lib/permissions";
import type { EvaluationResetAttempt } from "@/lib/types";
import { AnswersDetail } from "./answers-detail";
import { ACCOMPANIMENT_LABEL, EVALUATION_ANCHOR, quoteHref, questionsLabel, STAFF_STATUS_META } from "./meta";
import { ResetEvaluationButton } from "./reset-dialog";
import { RubricGrid, rubricGridRows } from "./rubric-grid";
import { ValidateEvaluationButton, type PracticalRubric } from "./validate-dialog";

/** "17 novembre 2026 à 18:20". */
const dateTime = (iso: string) => `${formatDate(iso)} à ${formatTime(iso)}`;

/**
 * « Évaluation de départ » in the student file (gérant / assistante): status, questionnaire,
 * rubric grid, hours, answers with the key, cancelled attempts, and the actions the API allows
 * (`canValidate`, `canReset`). Anchor `#evaluation-depart` (links from the « À traiter » block and
 * /gestion/evaluations). Renders nothing for an unknown student.
 */
export async function StudentEvaluationCard({ studentId }: { studentId: string }) {
  const [evaluation, user] = await Promise.all([getStudentEvaluation(studentId), getStaffUser()]);
  if (!evaluation) return null;
  const { status, result, validation, student, template } = evaluation;
  const meta = STAFF_STATUS_META[status];
  const practical: PracticalRubric[] = template.rubrics.flatMap((r): PracticalRubric[] =>
    r.id === "habiletes" || r.id === "emotivite" ? [{ id: r.id, label: r.label, description: r.description, max: evaluation.practicalMax[r.id] }] : [],
  );
  const canQuote = can(user, "administratif.gerer") && status === "validee" && validation !== null;

  return (
    <Card id={EVALUATION_ANCHOR} className="scroll-mt-24">
      <CardHeader
        title="Évaluation de départ"
        icon={<ClipboardCheck className="size-5" aria-hidden />}
        description={
          <>
            {evaluation.templateLabel}
            {evaluation.withAccompaniment && <> · avec le volet « Cadre de l&apos;accompagnement »</>}
          </>
        }
        action={
          <Badge tone={meta.tone} icon={meta.icon}>
            {meta.label}
          </Badge>
        }
      />
      <CardBody className="space-y-6">
        {status === "a_realiser" || !result ? (
          <Alert tone="neutral" title={`${student.firstName} n'a pas encore passé son évaluation`}>
            Le questionnaire « {template.label} » ({questionsLabel(evaluation.questionCount)}, environ {evaluation.estimatedMinutes} min)
            se passe depuis son espace élève. Une fois terminé, vous le retrouverez ici pour le valider et le signer.
          </Alert>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Figure label="Réalisée le" value={formatDate(result.submittedAt)} detail={`à ${formatTime(result.submittedAt)}`} />
              <Figure label="Score au questionnaire" value={formatPercent(result.percent)} detail={questionsLabel(evaluation.questionCount)} />
              <Figure
                label="Heures estimées"
                value={formatHours(result.estimatedHours)}
                detail={result.legalMinimumHours === null ? "Pas de minimum légal" : `Minimum légal ${formatHours(result.legalMinimumHours)}`}
              />
              <Figure
                label="Heures retenues"
                value={validation ? formatHours(validation.finalHours) : "À fixer"}
                detail={validation ? (validation.finalHours === result.estimatedHours ? "Égales à l'estimation" : "Ajustées à la validation") : "À la validation"}
                highlight={validation !== null}
              />
            </dl>

            {status === "terminee" && (
              <Alert
                tone="warning"
                title="À valider"
                action={
                  evaluation.canValidate ? (
                    <ValidateEvaluationButton
                      studentId={student.id}
                      firstName={student.firstName}
                      estimatedHours={result.estimatedHours}
                      legalMinimumHours={result.legalMinimumHours}
                      hoursBounds={evaluation.finalHoursBounds}
                      practical={practical}
                    />
                  ) : undefined
                }
              >
                {student.firstName} a terminé le questionnaire le {dateTime(result.submittedAt)}. Vérifiez ses réponses, notez la mise
                en situation (habiletés et émotivité), puis validez et signez : le bilan servira de base au devis et au contrat.
                {!evaluation.canValidate && " Votre compte n'a pas le droit de valider : demandez au gérant."}
              </Alert>
            )}

            {validation && (
              <Alert
                tone="success"
                title={`Validée et signée par ${validation.validatedBy}`}
                action={
                  canQuote || evaluation.bilanHref ? (
                    <>
                      {canQuote && (
                        <ButtonLink
                          href={quoteHref(student.id, validation.finalHours, evaluation.templateId)}
                          icon={<FilePlus2 className="size-4" aria-hidden />}
                        >
                          Créer le devis ({formatHours(validation.finalHours)})
                        </ButtonLink>
                      )}
                      {evaluation.bilanHref && (
                        <ButtonLink href={evaluation.bilanHref} variant="secondary" icon={<FileText className="size-4" aria-hidden />}>
                          Voir le bilan signé
                        </ButtonLink>
                      )}
                    </>
                  ) : undefined
                }
              >
                <p>
                  Le {dateTime(validation.validatedAt)} · {formatHours(validation.finalHours)} retenues pour {formatHours(result.estimatedHours)}{" "}
                  estimées.
                </p>
                {validation.comment && (
                  <blockquote className="mt-2 border-l-2 border-success/40 pl-3 text-ink">« {validation.comment} »</blockquote>
                )}
              </Alert>
            )}

            <section aria-labelledby={`${EVALUATION_ANCHOR}-grille`}>
              <h3 id={`${EVALUATION_ANCHOR}-grille`} className="mb-3 text-sm font-bold text-ink">
                Grille d&apos;évaluation
                {evaluation.withAccompaniment && (
                  <Badge tone="info" className="ml-2 align-middle">
                    {ACCOMPANIMENT_LABEL}
                  </Badge>
                )}
              </h3>
              <RubricGrid rows={rubricGridRows(evaluation)} />
              <p className="mt-3 text-xs text-ink-subtle">
                Plage habituelle pour ce questionnaire : {result.usualRange}. L&apos;estimation vient du barème du modèle et
                n&apos;est jamais inférieure au minimum légal.
              </p>
            </section>

            {evaluation.answers.length > 0 && <AnswersDetail answers={evaluation.answers} />}
          </>
        )}

        {evaluation.previousAttempts.length > 0 && <CancelledAttempts attempts={evaluation.previousAttempts} />}

        {evaluation.canReset && (
          <div className="flex flex-col gap-2 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-ink-muted">En cas d&apos;erreur, le gérant peut faire repasser l&apos;évaluation (motif obligatoire).</p>
            <ResetEvaluationButton studentId={student.id} firstName={student.firstName} validated={status === "validee"} />
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function Figure({ label, value, detail, highlight }: { label: string; value: string; detail?: string; highlight?: boolean }) {
  return (
    <div className={highlight ? "rounded-2xl bg-brand-soft p-3" : "rounded-2xl bg-subtle p-3"}>
      <dt className="text-xs font-semibold text-ink-muted">{label}</dt>
      <dd className={highlight ? "mt-1 text-xl font-extrabold text-brand tabular-nums" : "mt-1 text-xl font-extrabold text-ink tabular-nums"}>
        {value}
      </dd>
      {detail && <dd className="text-xs text-ink-muted">{detail}</dd>}
    </div>
  );
}

/** Attempts cancelled by a reset, kept for the Qualiopi traceability (latest first). */
function CancelledAttempts({ attempts }: { attempts: EvaluationResetAttempt[] }) {
  return (
    <section aria-labelledby={`${EVALUATION_ANCHOR}-annulees`}>
      <h3 id={`${EVALUATION_ANCHOR}-annulees`} className="mb-3 flex items-center gap-2 text-sm font-bold text-ink">
        <History className="size-4 text-ink-subtle" aria-hidden />
        {attempts.length > 1 ? `Tentatives annulées (${attempts.length})` : "Tentative annulée"}
      </h3>
      <ul className="space-y-3">
        {attempts.map((attempt) => (
          <li key={attempt.resetAt} className="rounded-2xl border border-line p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-ink">Passée le {dateTime(attempt.submittedAt)}</p>
              <Badge tone="neutral" icon={History}>
                Annulée
              </Badge>
            </div>
            <p className="mt-1 text-ink-muted">
              Score {formatPercent(attempt.percent)} · {formatHours(attempt.estimatedHours)} estimées
              {attempt.validatedAt &&
                ` · validée le ${formatDate(attempt.validatedAt)}${attempt.finalHours !== null ? ` (${formatHours(attempt.finalHours)} retenues)` : ""}`}
            </p>
            <p className="mt-1 text-ink-muted">
              Réinitialisée le {dateTime(attempt.resetAt)} par {attempt.resetBy}. Motif : « {attempt.reason} »
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function StudentEvaluationCardSkeleton() {
  return (
    <Card className="p-5 sm:p-6">
      <LoadingLabel>Chargement de l&apos;évaluation de départ…</LoadingLabel>
      <div className="flex items-start justify-between gap-3">
        <div className="flex gap-3">
          <Skeleton className="size-9 shrink-0 rounded-xl" />
          <div className="space-y-2">
            <Skeleton className="h-5 w-44" />
            <Skeleton className="h-4 w-64 max-w-full" />
          </div>
        </div>
        <Skeleton className="h-6 w-32 rounded-full" />
      </div>
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-20 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="mt-6 h-24 rounded-2xl" />
      <div className="mt-6 space-y-4">
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <div key={i} className="space-y-2">
            <div className="flex justify-between gap-3">
              <Skeleton className="h-4 w-52 max-w-full" />
              <Skeleton className="h-4 w-16" />
            </div>
            <Skeleton className="h-2 w-full rounded-full" />
          </div>
        ))}
      </div>
    </Card>
  );
}
