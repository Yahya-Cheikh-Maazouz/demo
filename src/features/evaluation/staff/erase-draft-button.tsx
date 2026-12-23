"use client";

import { useActionState, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { INITIAL_STAFF_EVALUATION_STATE, type StaffEvaluationActionState } from "./action-state";
import { eraseGridDraftAction } from "./actions";

/** « Effacer le brouillon »: one draft per student, so the student is chosen first. */
export function EraseDraftButton({ drafts }: { drafts: Array<{ id: string; name: string }> }) {
  const [open, setOpen] = useState(false);
  const [studentId, setStudentId] = useState("");
  const [state, formAction] = useActionState(async (prev: StaffEvaluationActionState, formData: FormData) => {
    const next = await eraseGridDraftAction(prev, formData);
    if (next.status === "success") {
      setStudentId("");
      setOpen(false);
    }
    return next;
  }, INITIAL_STAFF_EVALUATION_STATE);

  return (
    <div className="flex items-center gap-2 text-sm text-ink-muted">
      <span role="status">{state.status === "success" && state.message}</span>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)} aria-haspopup="dialog">
        Effacer le brouillon
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Effacer un brouillon"
        description={
          drafts.length > 0
            ? "Tout ce qui a été saisi dans la grille de cet élève sera perdu. Les évaluations verrouillées ne changent pas."
            : "Aucun brouillon en cours."
        }
      >
        <form key={state.attempt ?? 0} action={formAction} className="space-y-5">
          {state.status === "error" && state.message && (
            <Alert tone="danger" role="alert">
              {state.message}
            </Alert>
          )}
          {drafts.length > 0 && (
            <Field label="Élève" required>
              {({ id }) => (
                <select
                  id={id}
                  name="studentId"
                  data-autofocus
                  required
                  value={studentId}
                  onChange={(event) => setStudentId(event.target.value)}
                  className={inputStyles}
                >
                  <option value="">Choisir un élève</option>
                  {drafts.map((draft) => (
                    <option key={draft.id} value={draft.id}>
                      {draft.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              {drafts.length > 0 ? "Annuler" : "Fermer"}
            </Button>
            {drafts.length > 0 && (
              <SubmitButton variant="danger" disabled={!studentId} pendingLabel="Suppression…">
                Effacer le brouillon
              </SubmitButton>
            )}
          </div>
        </form>
      </Dialog>
    </div>
  );
}
