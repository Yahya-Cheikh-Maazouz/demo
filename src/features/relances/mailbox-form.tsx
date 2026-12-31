"use client";

// The address the reminders leave from: in « Réglages », and in a dialog of « Automatisations ».

import { useState } from "react";
import { inputStyles } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { saveMailAddressAction } from "./actions";
import { MailboxSelect } from "./mailbox-choice";
import { CompactButton, DialogFooter, ErrorNote, useRun } from "./ui";

export function MailboxForm({ address, directSend, canEdit, onClose }: { address: string | null; directSend: boolean; canEdit: boolean; onClose?: () => void }) {
  const [value, setValue] = useState(address ?? "");
  const [saved, setSaved] = useState(false);
  const { pending, error, run } = useRun();
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); setSaved(false); run(() => saveMailAddressAction(value), onClose ?? (() => setSaved(true))); }}>
      <p className={cn("rounded-lg px-3 py-2 text-[13px]", directSend ? "bg-success-soft text-brand" : "bg-info-soft text-ink-muted")}>
        {directSend ? "Envoi direct connecté : chaque message part après votre clic sur « Envoyer »." : "Envoi direct non connecté : il demande une configuration technique du serveur. Votre messagerie reste utilisable tout de suite."}
      </p>
      <div className="mt-3 text-[13px]">
        <span className="block font-semibold text-ink">Ma messagerie</span>
        <MailboxSelect className="mt-1" />
        <span className="mt-1 block text-ink-muted">Retenue sur cet ordinateur dès que vous la choisissez.</span>
      </div>
      <label className="mt-3 block text-[13px] font-semibold text-ink">Adresse e-mail de l’école <span className="font-normal text-ink-muted">{directSend ? "(les réponses des élèves y arrivent)" : "(Gmail s’ouvre sur ce compte)"}</span>
        <input data-autofocus type="email" autoComplete="email" value={value} disabled={!canEdit} onChange={(e) => setValue(e.target.value)} placeholder="contact@votre-ecole.fr" className={cn(inputStyles, "mt-1 font-normal")} />
      </label>
      {!canEdit && <p className="mt-2 text-[13px] text-ink-muted">Seul le gérant peut modifier cette adresse.</p>}
      <ErrorNote>{error}</ErrorNote>
      <p role="status" className="mt-2 text-[13px] font-medium text-success empty:hidden">{saved && "Adresse enregistrée."}</p>
      <DialogFooter>
        {onClose && <CompactButton onClick={onClose}>{canEdit ? "Annuler" : "Fermer"}</CompactButton>}
        {canEdit && <CompactButton type="submit" tone="green" disabled={pending}>{pending ? "Enregistrement…" : "Enregistrer"}</CompactButton>}
      </DialogFooter>
    </form>
  );
}
