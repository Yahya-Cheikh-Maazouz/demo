"use client";

// « Créer le contrat » for one student (file header, post-enrolment banner, contract card): the
// draft is created and its first step opens. An error (already a contract, archived file,
// read-only space) shows under the button.

import { useActionState } from "react";
import { FilePlus2 } from "lucide-react";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/cn";
import { INITIAL_CONTRACT_STATE } from "../action-state";
import { createContractAction } from "../actions";

export function CreateContractForm({
  studentId,
  label = "Créer le contrat",
  variant = "primary",
  className,
}: {
  studentId: string;
  label?: string;
  variant?: "primary" | "secondary";
  className?: string;
}) {
  const [state, formAction] = useActionState(createContractAction, INITIAL_CONTRACT_STATE);
  return (
    <form action={formAction} className={cn("flex flex-col gap-1.5", className)}>
      <input type="hidden" name="studentId" value={studentId} />
      <SubmitButton variant={variant} icon={<FilePlus2 className="size-4" aria-hidden />} pendingLabel="Création du contrat…">
        {label}
      </SubmitButton>
      {state.status === "error" && state.message && (
        <p role="alert" className="max-w-xs text-sm font-semibold text-danger">
          {state.message}
        </p>
      )}
    </form>
  );
}
