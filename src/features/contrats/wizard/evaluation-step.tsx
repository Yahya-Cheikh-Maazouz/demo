"use client";

// Step 1 « Dossier & Éval. », second screen: the student's starting evaluation attached automatically (validated:
// retained hours and practical score; signed: an estimate to confirm), or the result of a paper
// sheet typed at the office when the student has none. Then the track (from the file), the legal
// minimum, the AFFI conditions (AAC / CS), the planned start and the duration of the contract.

import { useActionState, useState } from "react";
import Link from "next/link";
import { ClipboardCheck, FileText, TriangleAlert } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Field, inputStyles } from "@/components/ui/field";
import { affiConditions, contractEndDate } from "@/lib/contract-rules";
import { formatHours } from "@/lib/format";
import { GRID_MAX, formatGridScore } from "@/lib/school-grid";
import { PAPER_EVALUATION_KEY, PAPER_EVALUATION_LABEL, studentFileHref } from "@/lib/student-dossier";
import { FileActions, FormerFiles } from "@/features/eleves/file-actions";
import type { EvaluationStatus, PieceVersion, TrainingContract } from "@/lib/types";
import { INITIAL_CONTRACT_STATE } from "../action-state";
import { saveEvaluationStepAction } from "../actions";
import { studentEvaluationHref } from "@/features/evaluation/staff/meta";
import { formatDay, rubricAnchor } from "../meta";
import { ActionMessage, ChoiceCards, StepActions, useFocusOnError } from "./form-bits";
import { SubSection, ValueList } from "./step-frame";

const STATUS_HINT: Record<EvaluationStatus, string> = {
  a_realiser: "L'élève n'a pas encore passé son évaluation de départ.",
  terminee: "L'élève a répondu au questionnaire mais n'a pas encore signé sa fiche.",
  signee: "Fiche signée par l'élève : l'auto-école doit encore valider sa grille avant la signature du contrat.",
  validee: "Bilan pratique validé : heures retenues, date et score de la grille sur 28.",
};

type EvaluationStepProps = {
  contract: TrainingContract;
  evaluationStatus: EvaluationStatus;
  manualAllowed: boolean;
  editable: boolean;
  /** The paper report joined to the student's file, latest first; null: the reader has no access to it. */
  copies: PieceVersion[] | null;
  canEditFile: boolean;
  /** Paris day of the API's now ("YYYY-MM-DD"). */
  today: string;
  previousHref: string | null;
};

export function EvaluationStep({ contract, evaluationStatus, manualAllowed, editable, copies, canEditFile, today, previousHref }: EvaluationStepProps) {
  const [state, formAction] = useActionState(saveEvaluationStepAction, INITIAL_CONTRACT_STATE);
  const { formRef, alertRef } = useFocusOnError(state);
  const errors = state.status === "error" ? (state.fieldErrors ?? {}) : {};
  const saved = contract.evaluation;
  const office = contract.evaluationMode === "bureau" && saved?.source === "bureau" ? saved : null;

  const [mode, setMode] = useState<"auto" | "bureau">(contract.evaluationMode === "bureau" && manualAllowed ? "bureau" : "auto");
  const [date, setDate] = useState(office?.date ?? "");
  const [hours, setHours] = useState(office ? String(office.hours).replace(".", ",") : "");
  const [points, setPoints] = useState(office?.practicalScore ? formatGridScore(office.practicalScore.points) : "");
  const [startDate, setStartDate] = useState(contract.training.startDate ?? today);
  const [duration, setDuration] = useState(String(contract.training.durationMonths));

  const months = Number(duration);
  const endDate = /^\d{4}-\d{2}-\d{2}$/.test(startDate) && Number.isInteger(months) && months >= 1 && months <= 36 ? contractEndDate(startDate, months) : null;
  const training = contract.training;
  const affi = affiConditions(training.profile, training.gearbox);
  const autoAvailable = evaluationStatus === "signee" || evaluationStatus === "validee";
  const showSaved = saved !== null && contract.evaluationMode === mode;
  const rubric = contract.completeness.rubrics.find((r) => r.id === "evaluation");

  return (
    <form ref={formRef} key={state.attempt ?? 0} action={formAction} className="space-y-6" noValidate>
      <input type="hidden" name="contractId" value={contract.id} />
      <ActionMessage state={state} alertRef={alertRef} />

      <SubSection
        id={rubricAnchor("evaluation")}
        title="Évaluation préalable"
        description="Les heures évaluées sont gardées à part des heures de conduite du forfait : l'étape 2 vous alerte si la formule en prévoit moins."
        aside={
          <Link href={studentEvaluationHref(contract.student.id)} className="az-btn text-brand hover:bg-brand-soft">
            <ClipboardCheck className="size-4" aria-hidden />
            Voir l&apos;évaluation
          </Link>
        }
      >
        {rubric && !rubric.complete && (
          <Alert tone="warning" title="À compléter pour le contrat">
            <ul className="list-disc space-y-0.5 pl-5">
              {rubric.missing.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </Alert>
        )}

        <ChoiceCards<"auto" | "bureau">
          name="mode"
          legend="Source du résultat"
          required
          value={mode}
          onChange={setMode}
          disabled={!editable}
          error={errors["evaluation.mode"]}
          options={[
            {
              value: "auto",
              label: "Rattacher l'évaluation de départ",
              icon: <ClipboardCheck className="size-4 text-brand" aria-hidden />,
              hint: !autoAvailable && saved && contract.evaluationMode === "auto" ? "Grille validée par l'auto-école et acceptée avec le devis. L'élève ne l'a pas signée : elle n'est pas jointe en annexe." : office && evaluationStatus === "a_realiser" ? "Pas d'évaluation faite dans l'application : la fiche papier ci-dessous est retenue." : STATUS_HINT[evaluationStatus],
            },
            {
              value: "bureau",
              label: "Saisir une fiche papier",
              icon: <FileText className="size-4 text-brand" aria-hidden />,
              hint: "Évaluation faite sur papier, à l'agence : date, heures évaluées, score si connu.",
              disabled: !manualAllowed,
              disabledReason: "L'élève a signé sa fiche dans l'application : le contrat la reprend.",
            },
          ]}
        />

        {mode === "auto" &&
          (showSaved && saved ? (
            <div className="rounded-2xl border border-line bg-subtle/40 p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-ink-muted">{saved.sourceLabel}</p>
                {saved.estimated && (
                  <Badge tone="warning" icon={TriangleAlert}>
                    Estimation, à confirmer au bilan pratique
                  </Badge>
                )}
              </div>
              <dl className="mt-3 grid grid-cols-3 gap-3">
                <div>
                  <dt className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">Heures évaluées</dt>
                  <dd className="mt-1">
                    <span className="inline-block rounded-lg bg-gold px-2 text-lg font-extrabold text-ink tabular-nums">{formatHours(saved.hours)}</span>
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">Date</dt>
                  <dd className="mt-1 font-semibold text-ink">{formatDay(saved.date)}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">Score de la grille</dt>
                  <dd className="mt-1 font-semibold text-ink tabular-nums">
                    {saved.practicalScore ? `${formatGridScore(saved.practicalScore.points)} / ${saved.practicalScore.max}` : <span className="font-medium text-ink-subtle italic">Pas encore noté</span>}
                  </dd>
                </div>
              </dl>
            </div>
          ) : autoAvailable ? (
            <Alert tone="info">Enregistrez l&apos;étape pour rattacher l&apos;évaluation de l&apos;élève au contrat.</Alert>
          ) : (
            <Alert tone="info" title="Aucune évaluation signée pour l'instant">
              L&apos;élève passe son évaluation de départ depuis son espace, ou en agence sur la tablette. Si elle a été faite sur papier, choisissez « Saisir une
              fiche papier ».
            </Alert>
          ))}

        {mode === "bureau" && copies && (
          // Sent on its own: choosing a file does not make the step « à enregistrer ».
          <div onInput={(e) => e.stopPropagation()} className="rounded-xl bg-subtle/70 px-3 py-2 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <p className="min-w-0 flex-1 basis-48">
                <span className="font-semibold text-ink">Justificatif</span>{" "}
                <span className="break-words text-ink-muted">· {copies[0]?.fileName ?? "aucun fichier joint (PDF, JPG ou PNG)"}</span>
              </p>
              <FileActions
                studentId={contract.student.id}
                documentId={PAPER_EVALUATION_KEY}
                label={PAPER_EVALUATION_LABEL}
                current={copies[0]?.id ?? null}
                download={copies[0] ? { href: studentFileHref(contract.student.id, PAPER_EVALUATION_KEY), name: copies[0].fileName } : null}
                locked={editable && canEditFile ? null : undefined}
                why="Aucun fichier joint."
              />
            </div>
            <FormerFiles studentId={contract.student.id} documentId={PAPER_EVALUATION_KEY} files={copies.slice(1)} title="Versions précédentes" />
          </div>
        )}

        {mode === "bureau" && (
          <div className="grid gap-3 @xl:grid-cols-3">
            <Field label="Date de l'évaluation" error={errors["evaluation.date"]} required>
              {({ id, describedBy, invalid }) => (
                <input
                  id={id}
                  type="date"
                  name="evaluation.date"
                  value={date}
                  max={today}
                  onChange={(e) => setDate(e.target.value)}
                  disabled={!editable}
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  className={inputStyles}
                />
              )}
            </Field>
            <Field label="Heures évaluées" hint="Par demi-heure, par exemple 28 ou 28,5." error={errors["evaluation.hours"]} required>
              {({ id, describedBy, invalid }) => (
                <input
                  id={id}
                  name="evaluation.hours"
                  inputMode="decimal"
                  value={hours}
                  onChange={(e) => setHours(e.target.value)}
                  disabled={!editable}
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  className={inputStyles}
                />
              )}
            </Field>
            <Field label={`Score de la grille (sur ${GRID_MAX})`} hint="Facultatif, par exemple 17,3." error={errors["evaluation.practicalPoints"]}>
              {({ id, describedBy, invalid }) => (
                <input
                  id={id}
                  name="evaluation.practicalPoints"
                  inputMode="decimal"
                  value={points}
                  onChange={(e) => setPoints(e.target.value)}
                  disabled={!editable}
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  className={inputStyles}
                />
              )}
            </Field>
          </div>
        )}
      </SubSection>

      <SubSection title="Formation et durée du contrat" description="La filière et la boîte viennent du dossier de l'élève (« Modifier la formation » à l'étape 1).">
        <ValueList
          items={[
            { label: "Catégorie", value: "Permis B" },
            { label: "Boîte de vitesses", value: training.gearbox === "automatique" ? "Automatique (B78)" : "Manuelle" },
            { label: "Filière", value: training.profile === "B" ? "Traditionnelle (B)" : training.profile === "AAC" ? "Apprentissage anticipé (AAC)" : "Conduite supervisée (CS)" },
            {
              label: "Volume minimal réglementaire",
              value: training.legalMinimumOpenRoadHours
                ? `${formatHours(training.legalMinimumHours)}, dont ${formatHours(training.legalMinimumOpenRoadHours)} sur voies ouvertes à la circulation`
                : formatHours(training.legalMinimumHours),
            },
          ]}
        />
        {affi && (
          <div className="rounded-2xl border border-info/25 bg-info-soft p-4">
            <p className="text-sm font-bold text-ink">Conditions de l&apos;attestation de fin de formation initiale (AFFI)</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-muted">
              {affi.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
        )}
        <div className="grid gap-3 @xs:grid-cols-2">
          <Field label="Date de début prévue" error={errors.startDate} required>
            {({ id, describedBy, invalid }) => (
              <input
                id={id}
                type="date"
                name="startDate"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                disabled={!editable}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                className={inputStyles}
              />
            )}
          </Field>
          <Field
            label="Durée du contrat (mois)"
            error={errors.durationMonths}
            required
            hint={endDate ? `Valable jusqu'au ${formatDay(endDate)} inclus.` : "De 1 à 36 mois, 12 par défaut."}
          >
            {({ id, describedBy, invalid }) => (
              <input
                id={id}
                type="number"
                name="durationMonths"
                min={1}
                max={36}
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                disabled={!editable}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                className={inputStyles}
              />
            )}
          </Field>
        </div>
      </SubSection>

      {editable && <StepActions previousHref={previousHref} next="formule" />}
    </form>
  );
}
