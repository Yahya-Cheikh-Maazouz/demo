"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { CompactButton, ErrorNote } from "@/features/relances/ui";
import { formatDateShort, formatTime } from "@/lib/format";
import type { StudentInternalNote } from "@/lib/types";
import { INITIAL_STUDENT_FILE_STATE, type StudentFileActionState } from "./action-state";
import { addStudentNoteAction } from "./student-note-action";

/** Latest ones here, all of them in « Historique ». */
const SHOWN = 3;

/** « Mémo équipe »: never shown to the student. */
export function StudentInternalNotes({ studentId, notes, canManage }: { studentId: string; notes: StudentInternalNote[]; canManage: boolean }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(async (previous: StudentFileActionState, data: FormData) => {
    const next = await addStudentNoteAction(previous, data);
    if (next.status === "success") setOpen(false);
    return next;
  }, INITIAL_STUDENT_FILE_STATE);
  // Kept after a refusal: React empties the form of an action.
  const [text, setText] = useState("");

  return (
    <div className="text-sm">
      {notes.length === 0 && <p className="text-ink-muted">Aucune note pour cet élève.</p>}
      <ol className="space-y-2">
        {notes.slice(0, SHOWN).map((note) => (
          <li key={note.id} className="border-l-2 border-line-strong pl-3">
            <p className="break-words whitespace-pre-wrap text-ink">{note.body}</p>
            <p className="text-xs text-ink-subtle">{note.author} · {formatDateShort(note.createdAt)} à {formatTime(note.createdAt)}</p>
          </li>
        ))}
      </ol>
      {open ? (
        <form action={action} className="mt-3">
          <input type="hidden" name="studentId" value={studentId} />
          <textarea
            name="body" required maxLength={2000} rows={3} autoFocus aria-label="Note interne" value={text} onChange={(e) => setText(e.target.value)} placeholder="Visible par l'équipe uniquement…"
            className="w-full rounded-lg border border-line-strong px-3 py-2 text-sm text-ink focus:border-brand focus:ring-2 focus:ring-brand/15 focus:outline-none max-sm:text-base"
          />
          {state.status === "error" && <ErrorNote>{state.message}</ErrorNote>}
          <div className="mt-2 flex justify-end gap-2">
            <CompactButton onClick={() => setOpen(false)}>Annuler</CompactButton>
            <CompactButton type="submit" tone="green" disabled={pending}>{pending ? "Enregistrement…" : "Enregistrer la note"}</CompactButton>
          </div>
        </form>
      ) : (
        <p className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1">
          {canManage && <button type="button" onClick={() => { setText(""); setOpen(true); }} className="font-medium text-brand underline underline-offset-2 hover:text-brand-strong max-lg:min-h-11">Ajouter une note</button>}
          {notes.length > SHOWN && <Link href="?onglet=historique&filtre=dossier" className="font-medium text-brand hover:underline">Voir les {notes.length - SHOWN} autres dans l’historique</Link>}
        </p>
      )}
    </div>
  );
}
