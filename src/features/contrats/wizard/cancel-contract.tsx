"use client";

// « Abandonner ce contrat » (a draft or a contract to sign): confirmed in a dialog with a reason,
// kept in the list as « Annulé ». A new contract can then be created for the student.

import { useActionState, useState } from "react";
import { Ban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/cn";
import { INITIAL_CONTRACT_STATE } from "../action-state";
import { cancelContractAction } from "../actions";
import { ActionMessage } from "./form-bits";

export function CancelContractButton({ contractId, reference }: { contractId: string; reference: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(cancelContractAction, INITIAL_CONTRACT_STATE);
  const [reason, setReason] = useState("");
  const error = state.status === "error" ? state.fieldErrors?.reason : undefined;
  return (
    <>
      <Button variant="danger-ghost" fullWidth icon={<Ban className="size-4" aria-hidden />} onClick={() => setOpen(true)}>
        Abandonner ce contrat
      </Button>
      <Dialog
        open={open && state.status !== "success"}
        onClose={() => setOpen(false)}
        title={`Abandonner le contrat ${reference} ?`}
        description="Il reste dans la liste comme « Annulé », avec son journal. Vous pourrez créer un nouveau contrat pour l'élève."
      >
        <form key={state.attempt ?? 0} action={formAction} className="space-y-4">
          <input type="hidden" name="contractId" value={contractId} />
          {state.status === "error" && !error && <ActionMessage state={state} />}
          <Field label="Motif" error={error} required hint="Gardé au journal du contrat.">
            {({ id, describedBy, invalid }) => (
              <textarea
                id={id}
                name="reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
                maxLength={300}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                className={cn(inputStyles, "h-auto py-3")}
              />
            )}
          </Field>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Garder le contrat
            </Button>
            <SubmitButton variant="danger" icon={<Ban className="size-4" aria-hidden />}>
              Abandonner le contrat
            </SubmitButton>
          </div>
        </form>
      </Dialog>
    </>
  );
}
