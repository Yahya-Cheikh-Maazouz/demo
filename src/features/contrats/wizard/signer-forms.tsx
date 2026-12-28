"use client";

// Step 6, on the school's device: the face-to-face signature of one signer (pad + « Lu et
// approuvé », the time comes from the server), and the remote link of the student or the legal
// guardian: valid 7 days, passed on by the school itself, signed from their own space with an SMS code.

import { useActionState, useSyncExternalStore } from "react";
import { Link2, Mail, MessageSquareText, PenLine, TriangleAlert } from "lucide-react";
import { buttonStyles } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { smsHref } from "@/features/moniteur/terrain/model";
import { CopyLinkField } from "@/features/planning/copy-link-field";
import { REMOTE_SIGNATURE_DAYS } from "@/lib/contract-rules";
import { formatDate, formatTime } from "@/lib/format";
import type { ContractSigner, TrainingContract } from "@/lib/types";
import { INITIAL_CONTRACT_STATE } from "../action-state";
import { sendRemoteSignatureAction, signInPersonAction } from "../actions";
import { parentContractHref, SIGNATURE_ANCHOR, studentContractHref } from "../document/meta";
import { SignatureFields, useSignatureDraft } from "../signature/signature-fields";
import { ActionMessage } from "./form-bits";

const SIGN_LABELS: Record<ContractSigner["role"], string> = {
  etablissement: "Signer pour l'établissement",
  eleve: "Valider la signature de l'élève",
  representant_legal: "Valider la signature du représentant légal",
};

type SignerFormProps = {
  contractId: string;
  signer: ContractSigner;
  /** Only this signature is missing: it seals the document. */
  last: boolean;
  amendmentId?: string | null;
};

export function InPersonSignatureForm({ contractId, signer, last, amendmentId = null }: SignerFormProps) {
  // Above the keyed <form>: the drawing survives an error of the API.
  const draft = useSignatureDraft();
  const [state, formAction] = useActionState(signInPersonAction, INITIAL_CONTRACT_STATE);
  const errors = state.status === "error" ? (state.fieldErrors ?? {}) : {};
  const hintId = `signature-${signer.role}-aide`;
  return (
    <form key={state.attempt ?? 0} action={formAction} className="space-y-3">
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
      <p id={hintId} className="text-[13px] text-ink-subtle">
        {draft.ready ? "Signature prête : l'heure est donnée par le serveur." : "Tracez la signature et cochez « Lu et approuvé » pour valider."}
      </p>
      <SubmitButton fullWidth className="h-auto! whitespace-normal!" disabled={!draft.ready} aria-describedby={hintId} icon={<PenLine className="size-4" aria-hidden />} pendingLabel="Enregistrement…">
        {last ? "Signer, horodater et sceller" : SIGN_LABELS[signer.role]}
      </SubmitButton>
    </form>
  );
}

const never = () => () => {};

function RemoteLink({ contract, signer, reference, amendmentId }: { contract: TrainingContract; signer: ContractSigner; reference: string; amendmentId: string | null }) {
  const [state, formAction] = useActionState(sendRemoteSignatureAction, INITIAL_CONTRACT_STATE);
  const origin = useSyncExternalStore(never, () => window.location.origin, () => "");
  const request = signer.remoteRequest;
  const student = signer.role === "eleve";
  const contact = student ? contract.student : contract.guardian;
  const url = `${origin}${student ? studentContractHref(contract.id, { anchor: SIGNATURE_ANCHOR }) : parentContractHref(contract.id, contract.student.id, { anchor: SIGNATURE_ANCHOR })}`;
  const until = request ? `${formatDate(request.expiresAt)} à ${formatTime(request.expiresAt)}` : "";
  const what = amendmentId ? `l'avenant ${reference}` : `le contrat ${reference}`;
  const message = `Bonjour,\n\nVoici le lien pour lire et signer ${what}${student ? "" : ` de ${contract.student.firstName}`} : ${url}\n\nConnectez-vous à votre espace, puis signez avec le code reçu par SMS. Le lien est valable jusqu'au ${until}.\n\n${contract.school.tradeName || contract.school.legalName}`;
  const share = buttonStyles({ variant: "secondary" });

  return (
    <div className="space-y-3 rounded-xl border border-line bg-subtle/50 p-3 text-[13px]">
      {request?.expired ? (
        <p className="flex items-start gap-2 font-semibold text-warning">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          Le lien a expiré le {until} : il ne signe plus.
        </p>
      ) : request ? (
        <>
          <p className="text-ink-muted">
            Lien créé le {formatDate(request.sentAt)} à {formatTime(request.sentAt)}, valable jusqu&apos;au <strong className="font-semibold text-ink">{until}</strong>. Transmettez-le vous-même :
            la personne se connecte à {student ? "son espace élève" : "l'espace parent"} et signe avec un code reçu par SMS.
          </p>
          <CopyLinkField url={url} label={`Lien de signature de ${signer.name}`} />
          <div className="flex flex-wrap gap-2">
            {contact?.email && (
              <a href={`mailto:${encodeURIComponent(contact.email)}?subject=${encodeURIComponent(`À signer : ${what}`)}&body=${encodeURIComponent(message)}`} className={share}>
                <Mail className="size-4" aria-hidden />
                Préparer l&apos;e-mail
              </a>
            )}
            {contact?.phone && (
              <a href={smsHref(contact.phone, message)} className={share}>
                <MessageSquareText className="size-4" aria-hidden />
                Préparer le SMS
              </a>
            )}
          </div>
        </>
      ) : (
        <p className="text-ink-muted">Pas sur place ? Créez un lien valable {REMOTE_SIGNATURE_DAYS} jours, à transmettre par e-mail ou SMS.</p>
      )}
      <form action={formAction} className="space-y-3">
        <input type="hidden" name="contractId" value={contract.id} />
        <input type="hidden" name="role" value={signer.role} />
        {amendmentId && <input type="hidden" name="amendmentId" value={amendmentId} />}
        <ActionMessage state={state} />
        <SubmitButton variant={request && !request.expired ? "ghost" : "secondary"} icon={<Link2 className="size-4" aria-hidden />}>
          {request ? `Créer un nouveau lien (${REMOTE_SIGNATURE_DAYS} jours)` : "Créer un lien de signature"}
        </SubmitButton>
      </form>
    </div>
  );
}

/** The student or the guardian: on this device, or through their link. The way already chosen comes first. */
export function ClientSignatureForms({ contract, signer, last, amendment = null }: { contract: TrainingContract; signer: ContractSigner; last: boolean; amendment?: { id: string; reference: string } | null }) {
  const pad = <InPersonSignatureForm contractId={contract.id} signer={signer} last={last} amendmentId={amendment?.id} />;
  const link = <RemoteLink contract={contract} signer={signer} reference={amendment?.reference ?? contract.reference} amendmentId={amendment?.id ?? null} />;
  if (!signer.remoteRequest) {
    return (
      <div className="space-y-3">
        {pad}
        {link}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {link}
      <details>
        <summary className="flex min-h-(--button-height) cursor-pointer items-center text-[13px] font-semibold text-brand">Signer finalement sur cet appareil</summary>
        <div className="mt-2">{pad}</div>
      </details>
    </div>
  );
}
