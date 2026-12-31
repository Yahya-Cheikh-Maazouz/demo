"use client";

// « Créer un contrat » from Administratif > Contrats: choose an evaluated student whose quote is
// signed and who has no contract yet, then the draft opens on its first step. Prospects are not built (C2).

import { useActionState, useState } from "react";
import Link from "next/link";
import { FilePlus2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { INITIAL_CONTRACT_STATE } from "../action-state";
import { createContractAction } from "../actions";
import { ActionMessage } from "../wizard/form-bits";

export type ContractCandidate = { id: string; name: string; detail: string; isNew: boolean };

export function CreateContractButton({ students, canEnrol }: { students: ContractCandidate[]; canEnrol: boolean }) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(createContractAction, INITIAL_CONTRACT_STATE);
  const [studentId, setStudentId] = useState(students[0]?.id ?? "");
  const error = state.status === "error" ? state.fieldErrors?.studentId : undefined;
  return (
    <>
      <Button icon={<FilePlus2 className="size-4" aria-hidden />} onClick={() => setOpen(true)}>
        Créer un contrat
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Créer un contrat"
        description="Pour un élève évalué, avec un devis signé. Sa fiche et son devis sont repris ; le brouillon s'enregistre à chaque étape."
      >
        {students.length === 0 ? (
          <div className="space-y-4">
            <p className="text-sm text-ink-muted">Aucun élève à proposer : il faut une évaluation de départ et un devis signé, sans contrat en cours ni signé.</p>
            {canEnrol && (
              <Link href="/gestion/eleves/nouveau" className="az-btn text-brand hover:underline">
                <UserPlus className="size-4" aria-hidden />
                Inscrire un nouvel élève
              </Link>
            )}
          </div>
        ) : (
          <form key={state.attempt ?? 0} action={formAction} className="space-y-4">
            {state.status === "error" && !error && <ActionMessage state={state} />}
            <Field label="Élève" error={error} hint={`${students.length} élève${students.length > 1 ? "s" : ""} prêt${students.length > 1 ? "s" : ""} pour un contrat.`} required>
              {({ id, describedBy, invalid }) => (
                <select
                  id={id}
                  name="studentId"
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  className={inputStyles}
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} · {s.detail}
                      {s.isNew ? " · nouveau" : ""}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            {canEnrol && (
              <p className="text-sm text-ink-muted">
                Pas encore inscrit ?{" "}
                <Link href="/gestion/eleves/nouveau" className="font-semibold text-brand underline-offset-2 hover:underline">
                  Inscrire l&apos;élève
                </Link>{" "}
                d&apos;abord.
              </p>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="ghost" onClick={() => setOpen(false)}>
                Annuler
              </Button>
              <SubmitButton icon={<FilePlus2 className="size-4" aria-hidden />} pendingLabel="Création…">
                Créer le contrat
              </SubmitButton>
            </div>
          </form>
        )}
      </Dialog>
    </>
  );
}
