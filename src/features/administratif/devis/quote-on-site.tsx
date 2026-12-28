"use client";

// « Signer sur place »: the quote is read on the school's device, then each person signs in turn.
// The drawing never leaves this page before « Signer », and is kept if the server refuses it.

import { CircleCheck, CircleX, Clock, PenLine } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { SignatureFields, useSignatureDraft } from "@/features/contrats/signature/signature-fields";
import { cn } from "@/lib/cn";
import { formatDate, formatTime } from "@/lib/format";
import { QUOTE_ON_SITE_ACKNOWLEDGEMENT, QUOTE_SIGNER_LABELS } from "@/lib/quote-rules";
import type { QuoteSigner, QuoteSignerRole } from "@/lib/types";
import { INITIAL_OPERATION_STATE, type OperationState } from "./action-state";
import { ConfirmDialog } from "./document-actions";
import { staffDocumentHref } from "./meta";
import { signQuoteOnSiteAction } from "./quote-actions";

export function QuoteOnSite({ number, version, signers }: { number: string; version: number; signers: QuoteSigner[] }) {
  const router = useRouter();
  const [state, formAction] = useActionState(signQuoteOnSiteAction, INITIAL_OPERATION_STATE);
  const [chosen, setChosen] = useState<QuoteSignerRole | null>(null);
  const [refusing, setRefusing] = useState(false);
  const waiting = signers.filter((s) => !s.signature);
  const signer = waiting.find((s) => s.role === chosen) ?? waiting[0];

  return (
    <section aria-labelledby="signature-sur-place" className="space-y-4 rounded-2xl border border-line bg-surface p-4 shadow-card print:hidden">
      <div>
        <h2 id="signature-sur-place" className="text-lg font-extrabold tracking-[-0.02em] text-ink">
          Signatures ({signers.length - waiting.length} sur {signers.length})
        </h2>
        <p className="text-sm text-ink-muted">Faites lire le devis en entier, puis passez l&apos;appareil à chaque signataire. Rien n&apos;est scellé avant la dernière signature.</p>
      </div>
      <ul className="space-y-1.5">
        {signers.map((s) => (
          <li key={s.role}>
            <button
              type="button"
              disabled={s.signature !== null}
              aria-pressed={s.role === signer?.role}
              onClick={() => setChosen(s.role)}
              className={cn("flex min-h-(--button-height) w-full items-center gap-2 rounded-xl border px-3 py-1.5 text-left text-sm", s.role === signer?.role ? "border-brand bg-brand-soft/60" : "border-line")}
            >
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-ink">{s.name}</span>
                <span className="block text-xs text-ink-muted">
                  {QUOTE_SIGNER_LABELS[s.role]}
                  {s.signature && ` · signé le ${formatDate(s.signature.signedAt)} à ${formatTime(s.signature.signedAt)}`}
                </span>
              </span>
              <Badge tone={s.signature ? "success" : "warning"} icon={s.signature ? CircleCheck : Clock}>
                {s.signature ? "Signé" : "En attente"}
              </Badge>
            </button>
          </li>
        ))}
      </ul>
      {state.status !== "idle" && state.code !== "signature_invalide" && state.code !== "acquittement" && (
        <Alert tone={state.status === "success" ? "success" : "danger"} role={state.status === "success" ? "status" : "alert"}>
          {state.message}
        </Alert>
      )}
      {signer && <SignerForm key={signer.role} signer={signer} number={number} version={version} state={state} formAction={formAction} />}
      <Button variant="danger-ghost" onClick={() => setRefusing(true)} icon={<CircleX className="size-4" aria-hidden />}>
        Le client refuse le devis…
      </Button>
      {refusing && <ConfirmDialog kind="refuser" number={number} onClose={() => setRefusing(false)} onDone={() => router.push(staffDocumentHref(number))} />}
    </section>
  );
}

function SignerForm({ signer, number, version, state, formAction }: { signer: QuoteSigner; number: string; version: number; state: OperationState; formAction: (data: FormData) => void }) {
  const draft = useSignatureDraft();
  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="number" value={number} />
      <input type="hidden" name="role" value={signer.role} />
      <input type="hidden" name="version" value={version} />
      <SignatureFields
        draft={draft}
        label={`Signature de ${signer.name}`}
        labelAs="h3"
        acknowledgement={QUOTE_ON_SITE_ACKNOWLEDGEMENT}
        errors={{ signature: state.code === "signature_invalide" ? state.message : undefined, acknowledged: state.code === "acquittement" ? state.message : undefined }}
      />
      <SubmitButton fullWidth disabled={!draft.ready} aria-describedby="signature-aide" icon={<PenLine className="size-4" aria-hidden />} pendingLabel="Signature…">
        Signer le devis
      </SubmitButton>
      <p id="signature-aide" className="text-sm text-ink-muted">
        {draft.ready ? "La date et l'heure sont données par le serveur." : "Le tracé et « Bon pour accord » sont tous les deux nécessaires."}
      </p>
    </form>
  );
}
