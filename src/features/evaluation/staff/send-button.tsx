"use client";

import { useActionState } from "react";
import { Send } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { SubmitButton } from "@/components/ui/submit-button";
import { sendEvaluationAction } from "./actions";
import { INITIAL_STAFF_EVALUATION_STATE } from "./action-state";

type SendEvaluationButtonProps = {
  studentId: string;
  /** "questionnaire": the invitation to take it ("a_realiser"); "fiche": the validated sheet. */
  kind: "questionnaire" | "fiche";
  /** Already sent once: « Relancer » / « Renvoyer à l'élève ». */
  again: boolean;
  /** For screen readers: whose evaluation (rows of the overview). */
  name?: string;
  variant?: "primary" | "secondary";
  className?: string;
};

/** « Envoyer le questionnaire » / « Relancer », or « Envoyer à l'élève » / « Renvoyer à l'élève », with its result. */
export function SendEvaluationButton({ studentId, kind, again, name, variant = "secondary", className }: SendEvaluationButtonProps) {
  const [state, formAction] = useActionState(sendEvaluationAction, INITIAL_STAFF_EVALUATION_STATE);
  const label = kind === "questionnaire" ? (again ? "Relancer" : "Envoyer le questionnaire") : again ? "Renvoyer à l'élève" : "Envoyer à l'élève";
  return (
    <form action={formAction} className="contents">
      <input type="hidden" name="studentId" value={studentId} />
      <input type="hidden" name="kind" value={kind} />
      <SubmitButton variant={variant} icon={<Send className="size-4" aria-hidden />} pendingLabel="Envoi…" className={className}>
        {label}
        {name && <span className="sr-only"> : {name}</span>}
      </SubmitButton>
      {state.status !== "idle" && state.message && (
        <Alert key={state.attempt} tone={state.status === "success" ? "success" : "danger"} role={state.status === "success" ? "status" : "alert"} className="w-full basis-full">
          {state.message}
        </Alert>
      )}
    </form>
  );
}
