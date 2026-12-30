"use client";

// Under the quote opened by a secret link: its signer draws, accepts and transmits, or refuses.

import { CircleX, PenLine, RotateCcw } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { SIGNATURE_ANCHOR } from "@/features/contrats/document/meta";
import { SignatureFields, useSignatureDraft } from "@/features/contrats/signature/signature-fields";
import { tellOtherTabs } from "@/features/eleves/refresh-on-return";
import { cn } from "@/lib/cn";
import { DEMO_SIGNATURE, QUOTE_ACKNOWLEDGEMENT } from "@/lib/quote-rules";
import { INITIAL_OPERATION_STATE, type OperationState } from "./action-state";
import { noteOpenedAction, refuseByLinkAction, signByLinkAction } from "./link-actions";

/** « Page ouverte »: said by the browser that displays it, not by what only fetches the address (preview of a mailbox). */
export function NoteOpened({ token }: { token: string }) {
  useEffect(() => { void noteOpenedAction(token).then(tellOtherTabs, () => {}); }, [token]);
  return null;
}

type Answer = (state: OperationState, data: FormData) => Promise<OperationState>;

/** The school's tab follows at once when it is open in the same browser. */
const thenTell = (action: Answer): Answer => async (state, data) => {
  const next = await action(state, data);
  if (next.status === "success") tellOtherTabs();
  return next;
};

export function LinkSignature({ token, version, signerName }: { token: string; version: number; signerName: string }) {
  const [state, sign] = useActionState(thenTell(signByLinkAction.bind(null, token)), INITIAL_OPERATION_STATE);
  const [refusing, setRefusing] = useState(false);
  const draft = useSignatureDraft();
  const onField = state.code === "signature_invalide" || state.code === "acquittement";
  return (
    <section id={SIGNATURE_ANCHOR} aria-labelledby="signature-titre" className="mt-6 scroll-mt-4 rounded-2xl border border-brand/30 bg-surface p-4 shadow-card sm:p-6 print:hidden">
      <h2 id="signature-titre" className="text-xl font-extrabold tracking-[-0.02em] text-ink">Signer ce devis</h2>
      <p className="mt-1 text-ink-muted">Vous signez en tant que <strong className="font-semibold text-ink">{signerName}</strong>. Lisez le devis en entier, cochez la mention, puis signez avec la souris, un stylet ou le doigt.</p>
      <form action={sign} className="mt-4 space-y-4" noValidate>
        <input type="hidden" name="version" value={version} />
        {state.status === "error" && !onField && <Alert tone="danger" role="alert">{state.message}</Alert>}
        <SignatureFields
          draft={draft}
          label={`Signature de ${signerName}`}
          labelAs="h3"
          acknowledgement={QUOTE_ACKNOWLEDGEMENT}
          errors={{ signature: state.code === "signature_invalide" ? state.message : undefined, acknowledged: state.code === "acquittement" ? state.message : undefined }}
        />
        <div className="flex flex-col gap-2 border-t border-line pt-4 sm:flex-row-reverse sm:flex-wrap">
          <SubmitButton disabled={!draft.ready} aria-describedby="signature-aide" icon={<PenLine className="size-4" aria-hidden />} pendingLabel="Transmission…">Valider et transmettre ma signature</SubmitButton>
          <Button variant="secondary" onClick={draft.reset} icon={<RotateCcw className="size-4" aria-hidden />}>Recommencer</Button>
          <Button variant="danger-ghost" className="sm:mr-auto" onClick={() => setRefusing(true)} icon={<CircleX className="size-4" aria-hidden />}>Refuser le devis…</Button>
        </div>
        <p id="signature-aide" className="text-sm text-ink-muted">
          {draft.ready ? "Prêt à transmettre. " : "Le tracé et la mention « Lu et approuvé, bon pour accord » sont tous les deux nécessaires. "}
          {DEMO_SIGNATURE}
        </p>
      </form>
      {refusing && <RefuseDialog action={refuseByLinkAction.bind(null, token)} onClose={() => setRefusing(false)} />}
    </section>
  );
}

/** Under the signature panel of the student and parent spaces. */
export function RefuseQuote({ action }: { action: Answer }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-3 print:hidden">
      <Button variant="danger-ghost" onClick={() => setOpen(true)} icon={<CircleX className="size-4" aria-hidden />}>Refuser le devis…</Button>
      {open && <RefuseDialog action={action} onClose={() => setOpen(false)} />}
    </div>
  );
}

function RefuseDialog({ action, onClose }: { action: Answer; onClose: () => void }) {
  const [state, refuse] = useActionState(thenTell(action), INITIAL_OPERATION_STATE);
  const [reason, setReason] = useState("");
  return (
    <Dialog open onClose={onClose} title="Refuser le devis ?" description="Votre auto-école verra votre refus. Ce devis ne pourra plus être signé : elle pourra vous en proposer un autre.">
      <form action={refuse} className="space-y-4" noValidate>
        {state.status === "error" && <Alert tone="danger" role="alert">{state.message}</Alert>}
        <Field label="Motif (facultatif)">
          {({ id, describedBy }) => <textarea id={id} name="reason" rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} aria-describedby={describedBy} className={cn(inputStyles, "h-auto min-h-24 py-3")} />}
        </Field>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>Revenir au devis</Button>
          <SubmitButton variant="danger" pendingLabel="Enregistrement…">Refuser le devis</SubmitButton>
        </div>
      </form>
    </Dialog>
  );
}
