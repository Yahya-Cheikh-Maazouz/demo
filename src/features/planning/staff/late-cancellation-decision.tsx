"use client";

import { useActionState, useState } from "react";
import { Check, X } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/cn";
import { formatHours } from "@/lib/format";
import { reviewLateCancellationAction } from "./actions";
import { hoursWord } from "./lesson-outcome";
import { INITIAL_REVIEW_STATE, type ReviewActionState } from "./review-state";

type Decision = "acceptee" | "refusee";

type LateCancellationDecisionProps = {
  lessonId: string;
  studentName: string;
  /** Hours charged by the late cancellation (re-credited if the proof is accepted). */
  hours: number;
  /**
   * "dialog" (default): the confirmation opens in a modal. "inline": it replaces the buttons, for
   * a place that already is a dialog (the planning's lesson panel), so Escape does not close both.
   */
  confirm?: "dialog" | "inline";
  /** Called with the confirmation message once the decision is saved. */
  onDone?: (message: string) => void;
  className?: string;
};

/**
 * « Accepter (recréditer 1 h) » / « Refuser (heure due) » for a late cancellation declared with a
 * proof, each behind a confirmation (the decision is final and logged). Shared by the gestion
 * home (« À traiter ») and the planning's lesson panel.
 */
export function LateCancellationDecision({
  lessonId,
  studentName,
  hours,
  confirm = "dialog",
  onDone,
  className,
}: LateCancellationDecisionProps) {
  const [decision, setDecision] = useState<Decision>("acceptee");
  const [confirming, setConfirming] = useState(false);
  const [openedAtAttempt, setOpenedAtAttempt] = useState(0);
  const [state, formAction] = useActionState(async (prev: ReviewActionState, formData: FormData) => {
    const result = await reviewLateCancellationAction(prev, formData);
    if (result.status === "success") {
      setConfirming(false);
      if (result.message) onDone?.(result.message);
    }
    return result;
  }, INITIAL_REVIEW_STATE);
  const ownError = state.status === "error" && (state.attempt ?? 0) > openedAtAttempt;

  const hoursLabel = formatHours(hours);
  const open = (next: Decision) => {
    setOpenedAtAttempt(state.attempt ?? 0);
    setDecision(next);
    setConfirming(true);
  };
  const accept = decision === "acceptee";
  const title = accept ? "Accepter le justificatif ?" : "Refuser le justificatif ?";
  const description = accept
    ? `${hoursLabel} ${hoursWord(hours, "est recréditée", "sont recréditées")} sur le solde de ${studentName}, qui verra « Annulation acceptée ».`
    : `${hoursLabel} ${hoursWord(hours, "reste due", "restent dues")} par ${studentName}, qui verra « Justificatif refusé ».`;

  const error =
    ownError && state.message ? (
      <Alert tone="danger" role="alert" className="mt-4">
        {state.message}
      </Alert>
    ) : null;
  const form = (
    <form action={formAction} className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
      <input type="hidden" name="lessonId" value={lessonId} />
      <input type="hidden" name="decision" value={decision} />
      <Button variant="secondary" onClick={() => setConfirming(false)}>
        Retour
      </Button>
      {accept ? (
        <SubmitButton icon={<Check className="size-4" aria-hidden />} pendingLabel="Enregistrement…">
          Accepter et recréditer {hoursLabel}
        </SubmitButton>
      ) : (
        <SubmitButton variant="danger" icon={<X className="size-4" aria-hidden />} pendingLabel="Enregistrement…">
          Refuser le justificatif
        </SubmitButton>
      )}
    </form>
  );
  const buttons = (
    <div className={cn("flex flex-col gap-2 sm:flex-row sm:flex-wrap", className)}>
      <Button
        icon={<Check className="size-4" aria-hidden />}
        aria-haspopup={confirm === "dialog" ? "dialog" : undefined}
        onClick={() => open("acceptee")}
      >
        Accepter (recréditer {hoursLabel})
      </Button>
      <Button
        variant="secondary"
        icon={<X className="size-4" aria-hidden />}
        aria-haspopup={confirm === "dialog" ? "dialog" : undefined}
        onClick={() => open("refusee")}
      >
        Refuser ({hoursWord(hours, "heure due", "heures dues")})
      </Button>
    </div>
  );

  if (confirm === "inline") {
    if (!confirming) return buttons;
    return (
      <div
        role="group"
        aria-label={title}
        tabIndex={-1}
        // The clicked button is gone: bring keyboard and screen-reader users to the question.
        autoFocus
        className={cn("rounded-2xl border p-4 outline-none", accept ? "border-brand/25 bg-brand-soft" : "border-danger/25 bg-danger-soft", className)}
      >
        <p className="font-semibold text-ink">{title}</p>
        <p className="mt-1 text-sm text-ink-muted">{description}</p>
        <p className="mt-1 text-sm text-ink-muted">La décision est définitive et inscrite au journal de l&apos;auto-école.</p>
        {error}
        {form}
      </div>
    );
  }

  return (
    <>
      {buttons}
      <Dialog open={confirming} onClose={() => setConfirming(false)} title={title} description={description}>
        <p className="text-sm text-ink-muted">La décision est définitive et inscrite au journal de l&apos;auto-école.</p>
        {error}
        <div className="mt-2">{form}</div>
      </Dialog>
    </>
  );
}
