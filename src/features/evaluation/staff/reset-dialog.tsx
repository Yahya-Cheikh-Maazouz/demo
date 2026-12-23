"use client";

import { useActionState, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { cn } from "@/lib/cn";
import type { EvaluationStatus } from "@/lib/types";
import { INITIAL_STAFF_EVALUATION_STATE } from "./action-state";
import { resetEvaluationAction } from "./actions";

const REASON_MAX = 500;

/**
 * « Réinitialiser l'évaluation » (gérant only, right "evaluations.reinitialiser"): a mandatory
 * reason, logged in the audit journal. The attempt stays in the file as « annulée »; on success the
 * page refreshes, the evaluation is "a_realiser" again and this button unmounts.
 */
export function ResetEvaluationButton({
  studentId,
  firstName,
  status,
  hasQuote,
}: {
  studentId: string;
  firstName: string;
  /** Current status: what the reset cancels ("a_realiser": only the grid the school locked early). */
  status: EvaluationStatus;
  /** A quote in progress was made out to the student: it is not changed by the reset. */
  hasQuote: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(resetEvaluationAction, INITIAL_STAFF_EVALUATION_STATE);
  const [reason, setReason] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  useFocusAfterError(formRef, state, undefined, alertRef);

  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const generalError = state.status === "error" && state.message && !errors?.reason ? state.message : null;
  const signed = status === "signee" || status === "validee";
  const cancelled = ["réponses", "estimation", ...(signed ? ["signature de l'élève"] : []), ...(status === "validee" ? ["validation et heures retenues"] : [])];

  return (
    <>
      <Button variant="danger-ghost" icon={<RotateCcw className="size-4" aria-hidden />} onClick={() => setOpen(true)} aria-haspopup="dialog">
        Réinitialiser l&apos;évaluation
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Réinitialiser l'évaluation de ${firstName} ?`}
        description="Réservé aux cas exceptionnels : erreur de profil, évaluation passée par une autre personne, problème technique…"
      >
        <form ref={formRef} key={state.attempt ?? 0} action={formAction} noValidate className="space-y-5">
          <input type="hidden" name="studentId" value={studentId} />

          <Alert tone="warning" title="Ce que fait la réinitialisation">
            <ul className="list-disc space-y-1 pl-4">
              {status === "a_realiser" ? (
                <li>La grille de l&apos;auto-école est déverrouillée et redevient un brouillon, à corriger puis à valider de nouveau.</li>
              ) : (
                <>
                  <li>{firstName} devra repasser l&apos;évaluation complète depuis son espace élève.</li>
                  <li>La tentative actuelle ({cancelled.join(", ")}) reste visible dans le dossier comme « annulée ».</li>
                </>
              )}
              {signed && (
                <li>
                  La fiche signée n&apos;est plus téléchargeable et le contrat redevient verrouillé jusqu&apos;à la nouvelle signature
                  de {firstName}.
                </li>
              )}
              {status === "validee" && (
                <li>La réservation des leçons peut être bloquée jusqu&apos;à la nouvelle validation si votre auto-école l&apos;exige.</li>
              )}
              {hasQuote && <li>Le devis déjà préparé n&apos;est pas modifié : vérifiez-le après la nouvelle évaluation.</li>}
              <li>L&apos;action est enregistrée dans le journal d&apos;activité avec votre nom, la date et le motif.</li>
            </ul>
          </Alert>

          {generalError && (
            <div ref={alertRef} tabIndex={-1} className="outline-none">
              <Alert tone="danger" role="alert">
                {generalError}
              </Alert>
            </div>
          )}

          <Field
            label="Motif de la réinitialisation"
            required
            error={errors?.reason}
            hint={`Conservé pour la traçabilité (Qualiopi). ${reason.length} / ${REASON_MAX} caractères.`}
          >
            {({ id, describedBy, invalid }) => (
              <textarea
                id={id}
                name="reason"
                rows={3}
                required
                minLength={5}
                maxLength={REASON_MAX}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                placeholder="Par exemple : l'élève a passé l'évaluation avec le mauvais type de boîte de vitesses."
                className={cn(inputStyles, "h-auto py-2.5")}
              />
            )}
          </Field>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Annuler
            </Button>
            <SubmitButton variant="danger" icon={<RotateCcw className="size-4" aria-hidden />} pendingLabel="Réinitialisation…">
              Réinitialiser l&apos;évaluation
            </SubmitButton>
          </div>
        </form>
      </Dialog>
    </>
  );
}
