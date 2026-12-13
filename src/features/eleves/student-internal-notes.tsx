"use client";

import { useActionState } from "react";
import { StickyNote } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { formatDateShort, formatTime } from "@/lib/format";
import type { StudentInternalNote } from "@/lib/types";
import Link from "next/link";
import { INITIAL_STUDENT_FILE_STATE } from "./action-state";
import { addStudentNoteAction } from "./student-note-action";

export function StudentInternalNotes({ studentId, notes, canManage, compact = false, maxEntries }: { studentId: string; notes: StudentInternalNote[]; canManage: boolean; compact?: boolean; maxEntries?: number }) {
  const [state, formAction] = useActionState(addStudentNoteAction, INITIAL_STUDENT_FILE_STATE);
  const visibleNotes = maxEntries ? notes.slice(0, maxEntries) : notes;
  const hiddenCount = notes.length - visibleNotes.length;
  return (
    <div className={compact ? "space-y-2" : "space-y-4"}>
      {canManage && <form action={formAction} className={`space-y-2 rounded-xl border border-line bg-subtle/35 ${compact ? "p-2" : "p-3"}`}>
        <input type="hidden" name="studentId" value={studentId} />
        <label className="block space-y-1.5 text-sm font-semibold text-ink">
          Ajouter une note privée
          <textarea name="body" required maxLength={2000} rows={compact ? 2 : 3} className={`${inputStyles} h-auto py-2.5`} placeholder="Visible par l’équipe uniquement…" />
        </label>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-ink-subtle">Cette note ne sera pas visible par l’élève.</p>
          <SubmitButton size="sm" pendingLabel="Enregistrement…">Enregistrer la note</SubmitButton>
        </div>
        {state.status === "error" && <Alert tone="danger" role="alert">{state.message}</Alert>}
        {state.status === "success" && <Alert tone="success">{state.message}</Alert>}
      </form>}
      {notes.length === 0 ? <EmptyState icon={StickyNote} title="Aucune note d’équipe" description={canManage ? "Ajoutez ici un mémo interne sur le suivi de l’élève." : "Aucune note interne n’a été partagée avec votre rôle."} /> :
        <ol className={compact ? "space-y-2" : "space-y-3"}>
          {visibleNotes.map((note) => <li key={note.id} className={`relative rounded-xl border border-line bg-surface ${compact ? "p-2" : "p-3"}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-ink">{note.author}</p>
              <Badge tone="neutral">Privée</Badge>
            </div>
            <p className="mt-1 whitespace-pre-wrap text-sm text-ink-muted">{note.body}</p>
            <p className="mt-2 text-[11px] text-ink-subtle">{formatDateShort(note.createdAt)} · {formatTime(note.createdAt)}</p>
          </li>)}
        </ol>}
      {hiddenCount > 0 && <Link href="?onglet=historique" className="inline-flex text-xs font-semibold text-brand hover:underline">Voir les {hiddenCount} autres notes dans l’historique</Link>}
    </div>
  );
}
