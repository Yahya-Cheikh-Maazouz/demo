"use client";

import { useActionState, useState } from "react";
import { MessageSquareText } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { INITIAL_STUDENT_FILE_STATE } from "./action-state";
import { messageStudentAction } from "./message-student-action";

export function StudentMessageDialog({ studentId, firstName, compact = false }: { studentId: string; firstName: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [formInstance, setFormInstance] = useState(0);
  const openComposer = () => {
    setFormInstance((current) => current + 1);
    setOpen(true);
  };
  return (
    <>
      <Button variant="secondary" size="sm" className={compact ? "h-8 px-2.5 text-xs staff:h-8 staff:px-2.5 staff:text-xs" : undefined} icon={<MessageSquareText className="size-3.5" aria-hidden />} onClick={openComposer}>Message</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={`Écrire à ${firstName}`} description="Le message apparaîtra dans la messagerie Autozen de l’élève. Aucun e-mail ou SMS ne partira.">
        <StudentMessageForm key={formInstance} studentId={studentId} onClose={() => setOpen(false)} />
      </Dialog>
    </>
  );
}

function StudentMessageForm({ studentId, onClose }: { studentId: string; onClose: () => void }) {
  const [state, formAction] = useActionState(messageStudentAction, INITIAL_STUDENT_FILE_STATE);
  return (
    <form action={formAction} className="mt-4 space-y-3">
      <input type="hidden" name="studentId" value={studentId} />
      <label className="block space-y-1.5 text-sm font-semibold text-ink">
        Objet
        <input name="subject" required maxLength={120} className={inputStyles} placeholder="À propos de votre formation" />
      </label>
      <label className="block space-y-1.5 text-sm font-semibold text-ink">
        Message
        <textarea name="body" required maxLength={2000} rows={5} className={`${inputStyles} h-auto py-2.5`} placeholder="Écrivez votre message…" />
      </label>
      {state.status === "error" && state.message && <Alert tone="danger" role="alert">{state.message}</Alert>}
      {state.status === "success" && state.message && <Alert tone="success">{state.message}</Alert>}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose}>Fermer</Button>
        {state.status !== "success" && <SubmitButton pendingLabel="Enregistrement…">Ajouter à la messagerie</SubmitButton>}
      </div>
    </form>
  );
}
