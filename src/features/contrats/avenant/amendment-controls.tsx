"use client";

// « Revenir au brouillon » and « Abandonner l'avenant », each confirmed in a dialog (C10).

import { useActionState, useState } from "react";
import { Ban, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/cn";
import { INITIAL_CONTRACT_STATE } from "../action-state";
import { ActionMessage } from "../wizard/form-bits";
import { cancelAmendmentAction, revertAmendmentAction } from "./actions";

type Props = { contractId: string; amendmentId: string; reference: string };

export function RevertAmendmentButton({ contractId, amendmentId, signed }: Props & { signed: number }) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(revertAmendmentAction, INITIAL_CONTRACT_STATE);
  return (
    <>
      <Button variant="secondary" icon={<Undo2 className="size-4" aria-hidden />} onClick={() => setOpen(true)}>
        Revenir au brouillon
      </Button>
      <Dialog
        open={open && state.status !== "success"}
        onClose={() => setOpen(false)}
        title="Revenir au brouillon ?"
        description={
          signed > 0
            ? `${signed} signature${signed > 1 ? "s ont" : " a"} déjà été donnée${signed > 1 ? "s" : ""} : ${signed > 1 ? "elles seront effacées" : "elle sera effacée"}, et les demandes à distance annulées.`
            : "L'avenant redevient modifiable. Les demandes de signature à distance sont annulées."
        }
      >
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="contractId" value={contractId} />
          <input type="hidden" name="amendmentId" value={amendmentId} />
          <ActionMessage state={state} />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Annuler
            </Button>
            <SubmitButton variant="danger" icon={<Undo2 className="size-4" aria-hidden />}>
              Revenir au brouillon
            </SubmitButton>
          </div>
        </form>
      </Dialog>
    </>
  );
}

export function CancelAmendmentButton({ contractId, amendmentId, reference }: Props) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(cancelAmendmentAction, INITIAL_CONTRACT_STATE);
  const [reason, setReason] = useState("");
  const error = state.status === "error" ? state.fieldErrors?.reason : undefined;
  return (
    <>
      <Button variant="danger-ghost" icon={<Ban className="size-4" aria-hidden />} onClick={() => setOpen(true)}>
        Abandonner l&apos;avenant
      </Button>
      <Dialog
        open={open && state.status !== "success"}
        onClose={() => setOpen(false)}
        title={`Abandonner l'avenant ${reference} ?`}
        description="Il reste au journal du contrat comme « Annulé ». Le contrat signé ne change pas."
      >
        <form key={state.attempt ?? 0} action={formAction} className="space-y-4">
          <input type="hidden" name="contractId" value={contractId} />
          <input type="hidden" name="amendmentId" value={amendmentId} />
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
              Garder l&apos;avenant
            </Button>
            <SubmitButton variant="danger" icon={<Ban className="size-4" aria-hidden />}>
              Abandonner l&apos;avenant
            </SubmitButton>
          </div>
        </form>
      </Dialog>
    </>
  );
}
