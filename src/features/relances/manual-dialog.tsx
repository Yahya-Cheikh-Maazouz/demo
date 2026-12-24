"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { inputStyles } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import type { ManualReminderDraft } from "@/lib/student-reminders";
import { manualDraftAction, sendManualAction } from "./actions";
import { CompactButton, DialogFooter, ErrorNote, ModuleDialog, useRun } from "./ui";

/**
 * « Envoyer une relance manuelle »: a message in the internal mailbox, never an e-mail nor an SMS.
 * The same `requestId` goes with every try, so a lost answer never sends the message twice.
 */
export function ManualDialog({ studentId, piecesOnly = false, onClose }: { studentId: string; piecesOnly?: boolean; onClose: () => void }) {
  const [draft, setDraft] = useState<ManualReminderDraft | null>(null);
  const [message, setMessage] = useState("");
  const requestId = useRef<string>(null);
  const { pending, error, setError, run } = useRun();

  useEffect(() => {
    let current = true;
    manualDraftAction(studentId, piecesOnly).then(
      (result) => {
        if (!current) return;
        if (!result.ok) return setError(result.error);
        setDraft(result.data.draft);
        setMessage(result.data.draft.body);
      },
      () => current && setError("Le serveur n'a pas répondu. Fermez puis réessayez."),
    );
    return () => {
      current = false;
    };
  }, [studentId, piecesOnly, setError]);

  const send = () => {
    requestId.current ??= crypto.randomUUID();
    const id = requestId.current;
    run(() => sendManualAction(studentId, { message, requestId: id }, piecesOnly), onClose);
  };
  const plural = (draft?.recipients.length ?? 0) > 1;

  return (
    <ModuleDialog
      title="Envoyer une relance manuelle"
      onClose={onClose}
      description={<>Destinataire{plural ? "s" : ""} dans la messagerie interne : <strong className="font-semibold">{draft ? draft.recipients.map((r) => r.name).join(", ") || "à déterminer" : "…"}</strong></>}
    >
      {draft?.recipients.filter((r) => r.problem).map((r) => (
        <p key={r.role} className="mb-2 rounded-lg bg-warning-soft px-3 py-2 text-[13px] text-ink-muted">
          <strong className="font-semibold text-warning">{r.name} · {r.problem}.</strong> Le message ne lui parviendra pas. <Link href={`/gestion/eleves/${studentId}/modifier`} className="font-semibold text-brand underline">Corriger la fiche</Link>
        </p>
      ))}
      <label className="block text-[13px] font-semibold text-ink-muted">Message
        <textarea
          data-autofocus
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          disabled={!draft}
          rows={6}
          maxLength={2000}
          className={cn(inputStyles, "mt-1 h-auto resize-y border-brand/60 py-2.5 text-[13px]! leading-[1.4] font-normal text-ink max-sm:text-base!")}
        />
      </label>
      <ErrorNote>{error ?? (draft?.recipients.length === 0 ? draft.problem : null)}</ErrorNote>
      <DialogFooter>
        <CompactButton onClick={onClose}>Annuler</CompactButton>
        <CompactButton tone="green" disabled={!draft || Boolean(draft.problem) || pending || !message.trim()} onClick={send}>
          {pending ? "Envoi…" : error && draft ? "Réessayer l’envoi" : "Confirmer l’envoi"}
        </CompactButton>
      </DialogFooter>
    </ModuleDialog>
  );
}
