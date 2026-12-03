"use client";

// Step 6, on the school's device: the face-to-face signature of one signer (pad + « Lu et
// approuvé », the time comes from the server), and the remote request to the student or the
// legal guardian (they sign from their own space with an SMS code).

import { useActionState } from "react";
import { PenLine, Send } from "lucide-react";
import { SubmitButton } from "@/components/ui/submit-button";
import { formatDate, formatTime } from "@/lib/format";
import type { ContractSigner } from "@/lib/types";
import { INITIAL_CONTRACT_STATE } from "../action-state";
import { sendRemoteSignatureAction, signInPersonAction } from "../actions";
import { SignatureFields, useSignatureDraft } from "../signature/signature-fields";
import { ActionMessage } from "./form-bits";

const SIGN_LABELS: Record<ContractSigner["role"], string> = {
  etablissement: "Signer pour l'établissement",
  eleve: "Valider la signature de l'élève",
  representant_legal: "Valider la signature du représentant légal",
};

export function InPersonSignatureForm({ contractId, signer, amendmentId = null }: { contractId: string; signer: ContractSigner; amendmentId?: string | null }) {
  // Above the keyed <form>: the drawing survives an error of the API.
  const draft = useSignatureDraft();
  const [state, formAction] = useActionState(signInPersonAction, INITIAL_CONTRACT_STATE);
  const errors = state.status === "error" ? (state.fieldErrors ?? {}) : {};
  const hintId = `signature-${signer.role}-aide`;
  return (
    <form key={state.attempt ?? 0} action={formAction} className="space-y-4">
      <input type="hidden" name="contractId" value={contractId} />
      <input type="hidden" name="role" value={signer.role} />
      {amendmentId && <input type="hidden" name="amendmentId" value={amendmentId} />}
      <ActionMessage state={state} />
      <SignatureFields
        draft={draft}
        label={`Signature de ${signer.name}`}
        description="Sur cet appareil, en présence de l'auto-école."
        errors={{ signature: errors.signature, acknowledged: errors.acknowledged }}
        hideLabel
      />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p id={hintId} className="text-sm text-ink-subtle">
          {draft.ready ? "Signature prête : l'heure est donnée par le serveur." : "Tracez la signature et cochez « Lu et approuvé » pour valider."}
        </p>
        <SubmitButton disabled={!draft.ready} aria-describedby={hintId} icon={<PenLine className="size-4" aria-hidden />} pendingLabel="Enregistrement…">
          {SIGN_LABELS[signer.role]}
        </SubmitButton>
      </div>
    </form>
  );
}

export function RemoteRequestForm({ contractId, signer, amendmentId = null }: { contractId: string; signer: ContractSigner; amendmentId?: string | null }) {
  const [state, formAction] = useActionState(sendRemoteSignatureAction, INITIAL_CONTRACT_STATE);
  const request = signer.remoteRequest;
  const where = signer.role === "eleve" ? "son espace élève" : "l'espace parent";
  return (
    <form action={formAction} className="space-y-3 rounded-xl border border-line bg-subtle/50 p-3.5">
      <input type="hidden" name="contractId" value={contractId} />
      <input type="hidden" name="role" value={signer.role} />
      {amendmentId && <input type="hidden" name="amendmentId" value={amendmentId} />}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-ink-muted">
          {request ? (
            <>
              Demande envoyée le{" "}
              <time dateTime={request.sentAt} className="font-semibold text-ink">
                {formatDate(request.sentAt)} à {formatTime(request.sentAt)}
              </time>{" "}
              au <span className="font-semibold whitespace-nowrap text-ink tabular-nums">{request.sentTo}</span> : signature depuis {where} avec le code reçu par SMS.
            </>
          ) : (
            <>Pas sur place ? La personne signe depuis {where}, avec un code reçu par SMS.</>
          )}
        </p>
        <SubmitButton variant="secondary" icon={<Send className="size-4" aria-hidden />} className="shrink-0">
          {request ? "Renvoyer la demande" : "Envoyer pour signature à distance"}
        </SubmitButton>
      </div>
      <ActionMessage state={state} />
    </form>
  );
}
