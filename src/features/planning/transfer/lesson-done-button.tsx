"use client";

import { useState } from "react";
import { completeAsInstructorAction } from "@/features/eleves/report-sign-actions";
import { CompactButton, DialogFooter, ErrorNote, ModuleDialog, useRun } from "@/features/relances/ui";

/** The replacement declares the lesson given: its report can then be written and signed, each on their side. */
export function LessonDoneButton({ lessonId, who, when }: { lessonId: string; who: string; when: string }) {
  const [open, setOpen] = useState(false);
  const { pending, error, run } = useRun();
  return (
    <>
      <CompactButton tone="green" aria-haspopup="dialog" onClick={() => setOpen(true)}>Leçon réalisée</CompactButton>
      {open && (
        <ModuleDialog title="Confirmer la leçon réalisée" description={`${who} · ${when}`} onClose={() => setOpen(false)}>
          <p className="text-[13px] text-ink">Les heures prévues sont décomptées. Rédigez ensuite le bilan : l&apos;élève et vous le signez séparément.</p>
          <p className="mt-2 text-[13px] text-ink-muted">Élève absent ou signature sur la tablette : passez par la fiche de séance.</p>
          <ErrorNote>{error}</ErrorNote>
          <DialogFooter>
            <CompactButton onClick={() => setOpen(false)}>Annuler</CompactButton>
            <CompactButton tone="green" disabled={pending} onClick={() => run(() => completeAsInstructorAction(lessonId), () => setOpen(false))}>{pending ? "Enregistrement…" : "Confirmer"}</CompactButton>
          </DialogFooter>
        </ModuleDialog>
      )}
    </>
  );
}
