import {
  CalendarDays,
  Check,
  CircleCheck,
  ClipboardCheck,
  Download,
  FilePlus2,
  FileText,
  History,
  Hourglass,
  Lightbulb,
  ListChecks,
  UserCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ButtonLink, buttonStyles } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { STATUS_META as QUOTE_STATUS_META, staffDocumentHref } from "@/features/administratif/devis/meta";
import { getStudentEvaluation } from "@/lib/api/evaluation";
import { getStaffUser } from "@/lib/api/gestion";
import { isReadOnly } from "@/lib/api/subscription-status";
import { cn } from "@/lib/cn";
import { formatDate, formatHours, formatPercent, formatTime } from "@/lib/format";
import { can } from "@/lib/permissions";
import type { EvaluationResetAttempt, EvaluationResult, EvaluationValidation, StaffEvaluation } from "@/lib/types";
import { AnswersDetail } from "./answers-detail";
import { SchoolGridReport } from "../grid/school-grid-report";
import { contractMetaOf, rangeLabel } from "../meta";
import { DimensionScores } from "./dimension-scores";
import { criteriaLabel, EVALUATION_ANCHOR, evaluationGridHref, quoteHref, STAFF_STATUS_META, studentEvaluationHref } from "./meta";
import { ResetEvaluationButton } from "./reset-dialog";
import { SendEvaluationButton } from "./send-button";

/** "17 novembre 2026 à 18:20". */
const dateTime = (iso: string) => `${formatDate(iso)} à ${formatTime(iso)}`;

const id = (suffix: string) => `${EVALUATION_ANCHOR}-${suffix}`;

/**
 * « Évaluation de départ » in the student file (gérant / assistante): status and contract, the
 * estimate (range + package), the 4 dimensions, the suggested plan and attention points, the
 * student's signature, the school's validation, the quote, the answers per criterion, the cancelled
 * attempts, and the actions the API allows (`canValidate`, `canReset`, `canPrepareQuote`; validate
 * and reset give way to a notice while the school's space is read-only). Anchor
 * `#evaluation-depart` (links from the « À traiter » block and /gestion/evaluations). Renders
 * nothing for an unknown student. Needs "eleves.voir" (checked by the page). Render inside <Suspense>.
 */
export async function StudentEvaluationCard({ studentId, evaluation: providedEvaluation }: { studentId: string; evaluation?: StaffEvaluation | null }) {
  const [evaluation, user, readOnly] = await Promise.all([
    providedEvaluation === undefined ? getStudentEvaluation(studentId) : Promise.resolve(providedEvaluation),
    getStaffUser(),
    isReadOnly(),
  ]);
  if (!evaluation) return null;
  const { status, result, student } = evaluation;
  const meta = STAFF_STATUS_META[status];
  const contract = contractMetaOf(evaluation.contract);

  return (
    <Card id={EVALUATION_ANCHOR} className="scroll-mt-24">
      <CardHeader compact
        title="Évaluation de départ"
        icon={<ClipboardCheck className="size-5" aria-hidden />}
        description={
          <>
            {evaluation.templateLabel}
            {evaluation.withAccompaniment && <> · avec l&apos;étape « Cadre de l&apos;accompagnement »</>}
          </>
        }
      />
      <CardBody className="space-y-4 px-3 py-3 staff:lg:px-3 staff:lg:py-3">
        <p className="flex flex-wrap gap-2">
          <span className="sr-only">Statut : </span>
          <Badge tone={meta.tone} icon={meta.icon}>
            {meta.label}
          </Badge>
          <Badge tone={contract.tone} icon={contract.icon}>
            {contract.title}
          </Badge>
          {evaluation.template.provisional && <Badge tone="warning">Critères provisoires</Badge>}
        </p>

        {evaluation.lockedGrid && (
          <Alert
            tone="success"
            title={`Grille de l'auto-école verrouillée le ${dateTime(evaluation.lockedGrid.validatedAt)} par ${evaluation.lockedGrid.validatedBy}`}
            action={
              can(user, "eleves.gerer") && (
                <ButtonLink href={evaluationGridHref(student.id)} variant="secondary" icon={<ClipboardCheck className="size-4" aria-hidden />}>
                  Consulter la grille
                </ButtonLink>
              )
            }
          >
            {formatHours(evaluation.lockedGrid.finalHours)} retenues en boîte {evaluation.lockedGrid.gearbox}. La fiche sera validée dès que {student.firstName} l&apos;aura
            signée ; le contrat reste verrouillé jusque-là.
          </Alert>
        )}

        {status === "a_realiser" || !result ? (
          <NotTaken evaluation={evaluation} readOnly={readOnly} />
        ) : (
          <>
            <Estimate evaluation={evaluation} result={result} />
            <Timeline evaluation={evaluation} result={result} />
            <StatusAlert evaluation={evaluation} result={result} readOnly={readOnly} />
            {evaluation.validation && <SchoolGridSection validation={evaluation.validation} />}

            <div className="grid gap-3 lg:grid-cols-2">
              <DimensionScores result={result} headingId={id("aptitudes")} />
              <Plan evaluation={evaluation} result={result} />
            </div>

            <AttentionPoints points={result.attentionPoints} />

            {result.accompaniment && (
              <section aria-labelledby={id("accompagnement")} className="rounded-xl bg-subtle p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <h3 id={id("accompagnement")} className="flex items-center gap-2 text-sm font-bold text-ink">
                    <Users className="size-4 text-ink-subtle" aria-hidden />
                    Cadre de l&apos;accompagnement
                  </h3>
                  <p className="text-sm text-ink-muted tabular-nums">
                    {result.accompaniment.points} / {result.accompaniment.maxPoints}
                    <span className="sr-only"> points</span> ·{" "}
                    <span className="font-bold text-ink">{formatPercent(result.accompaniment.percent)}</span> · hors score et hors heures
                  </p>
                </div>
                <p className="mt-1 text-sm text-ink-muted">{result.accompaniment.summary}</p>
              </section>
            )}

            <QuoteAndSheet evaluation={evaluation} canSeeQuotes={can(user, "administratif.gerer")} readOnly={readOnly} />

            {evaluation.answers.length > 0 && (
              <AnswersDetail
                steps={evaluation.steps}
                answers={evaluation.answers}
                levels={evaluation.levels}
                result={result}
                idPrefix={id("reponses")}
              />
            )}
          </>
        )}

        {evaluation.previousAttempts.length > 0 && <CancelledAttempts attempts={evaluation.previousAttempts} />}

        {evaluation.canReset && !readOnly && (
          <div className="flex flex-col gap-2 border-t border-line pt-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-ink-muted">
              {status === "a_realiser"
                ? "La grille est verrouillée. En cas d'erreur, vous pouvez la rouvrir"
                : `L'évaluation est verrouillée pour ${student.firstName}. En cas d'erreur, vous pouvez la faire repasser`}{" "}
              (motif obligatoire, enregistré dans le journal d&apos;activité).
            </p>
            <ResetEvaluationButton
              studentId={student.id}
              firstName={student.firstName}
              status={status}
              hasQuote={evaluation.quote !== null && !evaluation.quoteToPrepare}
            />
          </div>
        )}
      </CardBody>
    </Card>
  );
}

/** « Règle REMC » in the « Dossier » tab (client's demo video): the validated sheet, one click away. */
export function EvaluationRuleCard({ evaluation }: { evaluation: StaffEvaluation }) {
  const valid = evaluation.status === "validee";
  return (
    <section
      aria-labelledby="regle-remc"
      className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-l-4 border-line bg-surface px-3 py-2.5", valid ? "border-l-success" : "border-l-warning")}
    >
      <span aria-hidden className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", valid ? "bg-success-soft text-success" : "bg-warning-soft text-warning")}>
        {valid ? <Check className="size-4" /> : <Hourglass className="size-4" />}
      </span>
      <div className="min-w-0 flex-1 basis-56">
        <p className="eyebrow">Règle REMC</p>
        <h2 id="regle-remc" className="text-sm font-bold text-ink">
          {valid ? "Conduite autorisée" : "Évaluation de départ à valider"}
        </h2>
        <p className="text-xs text-ink-muted">
          {valid ? "La fiche d'évaluation initiale est validée et archivée." : "La fiche d'évaluation initiale n'est pas encore validée et signée."}
        </p>
      </div>
      <Badge tone={valid ? "success" : "warning"}>{valid ? "Conforme" : "À compléter"}</Badge>
      <ButtonLink href={(valid && evaluation.sheetHref) || studentEvaluationHref(evaluation.student.id)} variant="secondary" size="sm">
        {valid ? "Voir la fiche" : "Voir l'évaluation"}
      </ButtonLink>
    </section>
  );
}

/** Not taken yet: what the student will answer, from their own space. */
function NotTaken({ evaluation, readOnly }: { evaluation: StaffEvaluation; readOnly: boolean }) {
  const { student, steps, tracking } = evaluation;
  const extra = evaluation.accompanimentCount > 0 ? ` et ${criteriaLabel(evaluation.accompanimentCount)} sur le cadre de l'accompagnement` : "";
  return (
    <Alert tone="neutral" title={`${student.firstName} n'a pas encore passé son évaluation`}>
      <p>
        {criteriaLabel(evaluation.criteriaCount)} en {evaluation.dimensionsCount} dimensions{extra}, environ {evaluation.estimatedMinutes} min,
        depuis son espace élève. Ensuite, {student.firstName} relit son estimation et signe sa fiche : vous pourrez alors
        préparer le devis et le contrat, puis valider la fiche après le bilan pratique. Le contrat ne se signe qu&apos;après cette validation.
      </p>
      {steps.length > 0 && (
        <ol className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
          {steps.map((step, index) => (
            <li key={step.id} className="font-semibold text-ink">
              {index + 1}. {step.label}
              {!step.scored && <span className="font-normal text-ink-muted"> (hors score)</span>}
            </li>
          ))}
        </ol>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="min-w-0 flex-1 basis-56 text-sm">
          {tracking.invitedAt ? (
            <>
              <span className="font-semibold text-ink">Questionnaire envoyé le {dateTime(tracking.invitedAt)}</span>
              {tracking.remindedAt && <> · relancé le {dateTime(tracking.remindedAt)}</>}
            </>
          ) : (
            "Questionnaire pas encore envoyé à l'élève."
          )}
        </p>
        {evaluation.canInvite && !readOnly && (
          <>
            {evaluation.canValidate && (
              <ButtonLink href={evaluationGridHref(student.id)} icon={<ClipboardCheck className="size-4" aria-hidden />} className="w-full sm:w-auto">
                Commencer la grille
              </ButtonLink>
            )}
            <SendEvaluationButton studentId={student.id} kind="questionnaire" again={tracking.invitedAt !== null} className="w-full sm:w-auto" />
          </>
        )}
      </div>
    </Alert>
  );
}

/** « Volume prévisionnel », global profile and retained hours, as in the student's result. */
function Estimate({ evaluation, result }: { evaluation: StaffEvaluation; result: EvaluationResult }) {
  const { validation } = evaluation;
  return (
    <dl className="grid gap-2 sm:grid-cols-3">
      <div className="rounded-xl bg-brand p-3 text-on-brand">
        <dt className="text-xs font-bold tracking-[0.14em] uppercase">Volume prévisionnel</dt>
        <dd className="mt-1 text-3xl font-extrabold tracking-[-0.02em] tabular-nums">{rangeLabel(result.range)}</dd>
        <dd className="text-sm">Forfait {formatHours(result.packageHours)} pré-sélectionné</dd>
      </div>
      <div className="rounded-xl bg-subtle p-3">
        <dt className="text-xs font-semibold text-ink-muted">Profil global</dt>
        <dd className="mt-1 text-2xl font-extrabold text-ink tabular-nums">{formatPercent(result.percent)}</dd>
        <dd className="text-sm text-ink-muted tabular-nums">
          {result.points} / {result.maxPoints} points
        </dd>
      </div>
      <div className={cn("rounded-xl p-3", validation ? "bg-success-soft" : "bg-subtle")}>
        <dt className="text-xs font-semibold text-ink-muted">Volume retenu</dt>
        <dd className="mt-1 text-2xl font-extrabold text-ink tabular-nums">{validation ? formatHours(validation.finalHours) : "À fixer"}</dd>
        <dd className="text-sm text-ink-muted">
          {validation
            ? validation.finalHours >= result.range.min && validation.finalHours <= result.range.max
              ? "Dans la fourchette estimée"
              : "Hors de la fourchette estimée"
            : "Au bilan pratique"}
        </dd>
      </div>
    </dl>
  );
}

type TimelineStep = { label: string; done: boolean; detail: string; quote?: string };

/** « Suivi de la fiche »: questionnaire → student's signature (contract unlocked) → school's validation. */
function Timeline({ evaluation, result }: { evaluation: StaffEvaluation; result: EvaluationResult }) {
  const { studentSignature: signature, validation, student } = evaluation;
  const steps: TimelineStep[] = [
    { label: "Questionnaire terminé", done: true, detail: `Le ${dateTime(result.submittedAt)}, réponses verrouillées` },
    signature
      ? {
          label: `Fiche signée par ${signature.name}`,
          done: true,
          detail: `Le ${dateTime(signature.signedAt)} · le contrat peut être préparé`,
          quote: signature.acknowledgement,
        }
      : {
          label: "Signature de l'élève",
          done: false,
          detail: `En attente : ${student.firstName} relit son estimation et signe depuis son espace élève.`,
        },
    validation
      ? { label: `Validée par ${validation.validatedBy}`, done: true, detail: `Le ${dateTime(validation.validatedAt)}, après le bilan pratique` }
      : {
          label: "Validation par l'auto-école",
          done: false,
          detail: evaluation.lockedGrid
            ? "Grille verrouillée : la validation s'applique à la signature de l'élève."
            : "À faire après le bilan pratique (mise en situation au volant).",
        },
  ];
  const { sentAt, viewedAt, downloadedAt } = evaluation.tracking;
  if (signature) {
    const available = `disponible dans son espace élève depuis le ${formatDate(signature.signedAt)}`;
    steps.push(
      sentAt
        ? { label: `Fiche envoyée à ${student.firstName}`, done: true, detail: `Le ${dateTime(sentAt)} · ${available}` }
        : { label: "Envoi à l'élève", done: false, detail: validation ? `À faire : « Envoyer à l'élève » · ${available}` : `Après la validation · ${available}` },
      viewedAt
        ? {
            label: `Consultée par ${student.firstName}`,
            done: true,
            detail: `Le ${dateTime(viewedAt)} · ${downloadedAt ? `PDF téléchargé le ${dateTime(downloadedAt)}` : "PDF pas encore téléchargé"}`,
          }
        : { label: "Consultation par l'élève", done: false, detail: "Pas encore ouverte depuis son espace." },
    );
  }
  return (
    <section aria-labelledby={id("suivi")}>
      <h3 id={id("suivi")} className="mb-3 text-sm font-bold text-ink">
        Suivi de la fiche
      </h3>
      <ol className="space-y-3">
        {steps.map((step) => {
          const Icon: LucideIcon = step.done ? CircleCheck : Hourglass;
          return (
            <li key={step.label} className="flex gap-3">
              <Icon className={cn("mt-0.5 size-5 shrink-0", step.done ? "text-success" : "text-ink-subtle")} aria-hidden />
              <div className="min-w-0 text-sm">
                <p className="font-semibold text-ink">
                  {step.label}
                  <span className="sr-only">{step.done ? " : fait" : " : à venir"}</span>
                </p>
                <p className="text-ink-muted">{step.detail}</p>
                {step.quote && <p className="mt-1 border-l-2 border-line-strong pl-3 text-ink-muted italic">« {step.quote} »</p>}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** What the school has to do now (or what it did): waiting for the signature, to validate, validated. */
function StatusAlert({ evaluation, result, readOnly }: { evaluation: StaffEvaluation; result: EvaluationResult; readOnly: boolean }) {
  const { status, student, validation, studentSignature: signature } = evaluation;
  if (status === "terminee") {
    return (
      <Alert
        tone="info"
        title="Signature de l'élève attendue"
        action={
          evaluation.canValidate && !readOnly ? (
            <ButtonLink href={evaluationGridHref(student.id)} icon={<ClipboardCheck className="size-4" aria-hidden />}>
              Remplir la grille d&apos;évaluation
            </ButtonLink>
          ) : undefined
        }
      >
        {student.firstName} a terminé le questionnaire le {dateTime(result.submittedAt)}. Il reste à relire l&apos;estimation et à
        signer la fiche depuis l&apos;espace élève : le contrat reste verrouillé jusque-là. Vous pourrez ensuite préparer le devis.
      </Alert>
    );
  }
  if (status === "signee") {
    return (
      <Alert
        tone="warning"
        title="À valider après le bilan pratique"
        action={
          evaluation.canValidate && !readOnly ? (
            <ButtonLink href={evaluationGridHref(student.id)} icon={<ClipboardCheck className="size-4" aria-hidden />}>
              Remplir la grille d&apos;évaluation
            </ButtonLink>
          ) : undefined
        }
      >
        {student.firstName} a signé sa fiche{signature ? ` le ${dateTime(signature.signedAt)}` : ""}. Remplissez avec {student.firstName} les huit
        domaines de la grille : le score sur 28 et les deux fourchettes de formation s&apos;affichent, puis vous fixez le volume retenu et
        verrouillez la fiche.
        {!evaluation.canValidate && " Votre compte n'a pas le droit de valider : demandez au gérant."}
        {evaluation.canValidate && readOnly && (
          <ReadOnlyNotice className="mt-3">
            L&apos;abonnement de l&apos;auto-école est impayé : la fiche ne peut pas être validée pour le moment.
          </ReadOnlyNotice>
        )}
      </Alert>
    );
  }
  if (!validation) return null;
  return (
    <Alert tone="success" title={`Validée par ${validation.validatedBy} le ${dateTime(validation.validatedAt)}`}>
      <p>
        {formatHours(validation.finalHours)} retenues en boîte {validation.gearbox}. Décision du candidat : {validation.candidateDecision.toLowerCase()} (le{" "}
        {formatDate(validation.decisionDate)}).
      </p>
      {validation.exceptionReason && <p className="mt-1">Exception au minimum réglementaire : {validation.exceptionReason}</p>}
    </Alert>
  );
}

/** The locked grid of the school: its restitution, and the health data (sent by the API to the gérant only). */
function SchoolGridSection({ validation }: { validation: EvaluationValidation }) {
  const g = validation.grid.general;
  const health = [
    g.visionCorrection && "Correction visuelle portée",
    g.medicalVisit && "Visite médicale requise ou réalisée",
    g.languageSupport && "Besoin d'un accompagnement linguistique",
    g.accommodation && "Incompatibilité ou aménagement déclaré",
    g.observations,
  ].filter(Boolean);
  return (
    <section aria-labelledby={id("grille")} className="space-y-3 rounded-xl border border-line p-3">
      <h3 id={id("grille")} className="text-sm font-bold text-ink">
        Grille d&apos;évaluation de l&apos;auto-école
      </h3>
      <SchoolGridReport result={validation.result} planned={g.plannedGearbox} />
      {health.length > 0 && (
        <div className="rounded-xl bg-warning-soft p-3 text-sm text-ink">
          <p className="font-semibold">Santé et sensorialité · réservé au gérant, jamais imprimé</p>
          <ul className="mt-1 list-disc pl-5">
            {health.map((line) => (
              <li key={String(line)}>{line}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** « Plan de formation suggéré · Un calendrier réaliste ». */
function Plan({ evaluation, result }: { evaluation: StaffEvaluation; result: EvaluationResult }) {
  const { validation } = evaluation;
  return (
    <section aria-labelledby={id("plan")} className="rounded-xl border border-line p-3">
      <p className="eyebrow">Plan de formation suggéré</p>
      <h3 id={id("plan")} className="mt-1 text-lg font-extrabold tracking-[-0.01em] text-ink">
        Un calendrier réaliste
      </h3>
      <ul className="mt-4 space-y-3 text-sm">
        <li className="flex items-start gap-2.5">
          <CalendarDays className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
          <span className="font-semibold text-ink">
            {result.plan.rhythm} · {result.plan.duration}
          </span>
        </li>
        <li className="flex items-start gap-2.5">
          <Check className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
          <span className="text-ink-muted">Forfait {formatHours(result.packageHours)} préparé pour le devis</span>
        </li>
        <li className="flex items-start gap-2.5">
          <UserCheck className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
          <span className="text-ink-muted">
            {validation ? `Bilan pratique fait le ${formatDate(validation.validatedAt)}` : "Bilan à confirmer avec un enseignant"}
          </span>
        </li>
        {result.legalMinimumHours !== null && (
          <li className="flex items-start gap-2.5">
            <ListChecks className="mt-0.5 size-4 shrink-0 text-ink-subtle" aria-hidden />
            <span className="text-ink-muted">Minimum légal {formatHours(result.legalMinimumHours)}, jamais proposé tel quel</span>
          </li>
        )}
      </ul>
    </section>
  );
}

/** « Points d'attention pédagogiques · À vérifier pendant le bilan pratique ». */
function AttentionPoints({ points }: { points: string[] }) {
  if (points.length === 0) return null;
  return (
    <section aria-labelledby={id("attention")} className="rounded-xl border border-line p-3">
      <p className="eyebrow">Points d&apos;attention pédagogiques</p>
      <h3 id={id("attention")} className="mt-1 text-lg font-extrabold tracking-[-0.01em] text-ink">
        À vérifier pendant le bilan pratique
      </h3>
      <ul className="mt-3 flex flex-wrap gap-2">
        {points.map((point) => (
          <li key={point} className="flex items-start gap-2 rounded-xl bg-subtle px-3 py-2 text-sm text-ink">
            <Lightbulb className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
            {point}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The sheet and the quote: « Préparer le devis » once the student signed and no quote is in
 * progress; otherwise the quote's number and status, with a link. Quotes are only shown with
 * "administratif.gerer" (the API sends none otherwise).
 */
function QuoteAndSheet({ evaluation, canSeeQuotes, readOnly }: { evaluation: StaffEvaluation; canSeeQuotes: boolean; readOnly: boolean }) {
  const { quote, student, validation, result } = evaluation;
  const inProgress = quote !== null && !evaluation.quoteToPrepare;
  const showPrepare = evaluation.canPrepareQuote && evaluation.quoteToPrepare;
  const hours = validation?.finalHours ?? result?.packageHours ?? null;
  if (!evaluation.sheetHref && !canSeeQuotes) return null;

  return (
    <section aria-labelledby={id("devis")} className="space-y-2 rounded-xl bg-subtle/70 p-3">
      <h3 id={id("devis")} className="text-sm font-bold text-ink">
        Fiche et devis
      </h3>

      {canSeeQuotes && quote && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-surface p-3 text-sm">
          <div className="min-w-0 flex-1 basis-56">
            <p className="font-semibold text-ink">
              {inProgress ? "Devis" : "Dernier devis"} {quote.number}
            </p>
            <p className="text-ink-muted">
              {quote.title} · émis le {formatDate(quote.issuedAt)}
            </p>
          </div>
          <Badge tone={QUOTE_STATUS_META[quote.status].tone} icon={QUOTE_STATUS_META[quote.status].icon}>
            {QUOTE_STATUS_META[quote.status].label}
          </Badge>
          <ButtonLink
            href={staffDocumentHref(quote.number)}
            variant="secondary"
            icon={<FileText className="size-4" aria-hidden />}
            className="w-full sm:w-auto"
          >
            Voir le devis<span className="sr-only"> {quote.number}</span>
          </ButtonLink>
        </div>
      )}

      {canSeeQuotes && !evaluation.contract.unlocked && !quote && (
        <p className="text-sm text-ink-muted">
          « Préparer le devis » sera disponible dès que {student.firstName} aura signé sa fiche d&apos;évaluation.
        </p>
      )}

      {showPrepare && hours !== null && (
        <p className="text-sm text-ink-muted">
          {quote ? "Le dernier devis n'est plus en cours. " : "Aucun devis n'est encore préparé. "}
          La formule du catalogue correspondant au forfait de {formatHours(hours)}
          {validation ? " retenu au bilan pratique" : " de la fiche signée"} sera pré-sélectionnée : vous pourrez en choisir une
          autre.
        </p>
      )}

      {(showPrepare || evaluation.sheetHref) && (
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {showPrepare && (
            <ButtonLink href={quoteHref(student.id)} icon={<FilePlus2 className="size-4" aria-hidden />} className="w-full sm:w-auto">
              Préparer le devis
            </ButtonLink>
          )}
          {evaluation.sheetHref && (
            <>
              <ButtonLink
                href={evaluation.sheetHref}
                variant="secondary"
                icon={<FileText className="size-4" aria-hidden />}
                className="w-full sm:w-auto"
              >
                Voir la fiche d&apos;évaluation
              </ButtonLink>
              <a data-ui-button="" href={`${evaluation.sheetHref}/pdf`} className={buttonStyles({ variant: "secondary", className: "w-full sm:w-auto" })}>
                <Download className="size-4" aria-hidden />
                Télécharger la fiche (PDF)
              </a>
            </>
          )}
          {evaluation.canSend && !readOnly && (
            <SendEvaluationButton studentId={student.id} kind="fiche" again={evaluation.tracking.sentAt !== null} className="w-full sm:w-auto" />
          )}
        </div>
      )}
    </section>
  );
}

/** Attempts cancelled by a reset, kept for the Qualiopi traceability (latest first). */
function CancelledAttempts({ attempts }: { attempts: EvaluationResetAttempt[] }) {
  return (
    <section aria-labelledby={id("annulees")}>
      <h3 id={id("annulees")} className="mb-3 flex items-center gap-2 text-sm font-bold text-ink">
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
              Profil global {formatPercent(attempt.percent)} · {rangeLabel(attempt.range)} · forfait {formatHours(attempt.packageHours)}
              {attempt.signedAt && ` · signée le ${formatDate(attempt.signedAt)}`}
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
    <Card className="p-5">
      <LoadingLabel>Chargement de l&apos;évaluation de départ…</LoadingLabel>
      <div className="flex gap-3">
        <Skeleton className="size-9 shrink-0 rounded-xl" />
        <div className="space-y-2">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
      </div>
      <div className="mt-6 flex flex-wrap gap-2">
        <Skeleton className="h-6 w-52 rounded-full" />
        <Skeleton className="h-6 w-40 rounded-full" />
      </div>
      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-28 rounded-2xl" />
        ))}
      </div>
      <div className="mt-6 space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex gap-3">
            <Skeleton className="size-5 shrink-0 rounded-full" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-4 w-48 max-w-full" />
              <Skeleton className="h-4 w-72 max-w-full" />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-64 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    </Card>
  );
}
