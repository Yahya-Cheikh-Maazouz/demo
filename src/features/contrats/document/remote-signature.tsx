"use client";

// « Lire et signer le contrat » (C9), under the document in the student space and in the parent
// space: 1. receive the code by SMS, 2. sign with the finger / mouse, tick « Lu et approuvé » and
// type the code. The same pad as the school's face-to-face signature (../signature). The server
// gives the time and seals the document at the last signature; the page then shows the signature
// given instead of this panel.

import { useActionState, useId, useState } from "react";
import { MessageSquareText, PenLine, Send } from "lucide-react";
import { inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/cn";
import { formatDate, formatTime } from "@/lib/format";
import { INITIAL_CONTRACT_STATE } from "../action-state";
import { QUOTE_ACKNOWLEDGEMENT } from "@/lib/quote-rules";
import { SignatureFields, useSignatureDraft } from "../signature/signature-fields";
import { ActionMessage, useFocusOnError } from "../wizard/form-bits";
import { SIGNATURE_ANCHOR } from "./meta";
import { requestGuardianCodeAction, requestStudentCodeAction, signAsGuardianAction, signAsStudentAction } from "./remote-actions";

export type RemoteSignaturePanelProps = {
  space: "eleve" | "parent";
  /** The contract's id, or the quote's number with `quote`. */
  contractId: string;
  /** A quote is signed (« Bon pour accord »), not a contract. */
  quote?: boolean;
  /** The avenant to sign, or null: the contract itself. */
  amendmentId: string | null;
  /** `submittedAt` of what is read here: the API refuses the signature once the content was reopened. */
  version?: string;
  /** Reference of what is signed: « CTR-2026-0007 » or « CTR-2026-0001-A2 ». */
  reference: string;
  signerName: string;
  /** « Élève mineure », « Père, représentant légal ». */
  signerTitle: string;
  /** Parent space: the child, whose legal guardian signs. */
  child: { id: string; firstName: string } | null;
  /** The SMS code already sent (mock): when and to which masked number. */
  code: { sentAt: string; sentTo: string } | null;
  /** The code of the mock: no SMS leaves, nobody could sign without it. To drop with the real sender. */
  demoCode: string;
};

function StepNumber({ n, done }: { n: number; done: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-extrabold tabular-nums",
        done ? "bg-success text-white" : "bg-brand-soft text-brand",
      )}
    >
      {n}
    </span>
  );
}

export function RemoteSignaturePanel({ space, contractId, quote = false, amendmentId, version, reference, signerName, signerTitle, child, code, demoCode }: RemoteSignaturePanelProps) {
  const [codeState, codeAction] = useActionState(space === "parent" ? requestGuardianCodeAction : requestStudentCodeAction, INITIAL_CONTRACT_STATE);
  const [state, signAction] = useActionState(space === "parent" ? signAsGuardianAction : signAsStudentAction, INITIAL_CONTRACT_STATE);
  // Above the keyed <form>: the drawing, the box and the code survive an error of the API.
  const draft = useSignatureDraft();
  const [typed, setTyped] = useState("");
  const { formRef, alertRef } = useFocusOnError(state);
  const uid = useId();
  const titleId = `${SIGNATURE_ANCHOR}-titre`;
  const codeId = `${uid}-code`;
  const codeHintId = `${uid}-code-aide`;
  const codeErrorId = `${uid}-code-erreur`;
  const hintId = `${uid}-pret`;
  const errors = state.status === "error" ? (state.fieldErrors ?? {}) : {};
  const what = quote ? "le devis" : amendmentId ? "l'avenant" : "le contrat";
  const mention = quote ? "Lu et approuvé, bon pour accord" : "Lu et approuvé";
  const ready = draft.ready && /^\d{6}$/.test(typed) && code !== null;
  const hidden = (
    <>
      <input type="hidden" name="contractId" value={contractId} />
      {quote && <input type="hidden" name="quote" value="1" />}
      {amendmentId && <input type="hidden" name="amendmentId" value={amendmentId} />}
      {version && <input type="hidden" name="version" value={version} />}
      {child && <input type="hidden" name="childId" value={child.id} />}
    </>
  );

  return (
    <section
      id={SIGNATURE_ANCHOR}
      aria-labelledby={titleId}
      className="mt-6 scroll-mt-24 rounded-3xl border border-brand/30 bg-surface p-5 shadow-card sm:p-7 print:hidden"
    >
      <p className="eyebrow">Signature à distance</p>
      <h2 id={titleId} className="mt-1.5 text-2xl leading-tight font-extrabold tracking-[-0.03em] text-ink">
        Signer {what} <span className="whitespace-nowrap tabular-nums">{reference}</span>
      </h2>
      <p className="mt-1.5 text-ink-muted">
        {child ? (
          <>
            Vous signez en qualité de représentant légal de {child.firstName} : <strong className="font-semibold text-ink">{signerName}</strong>
            {signerTitle ? `, ${signerTitle.charAt(0).toLowerCase()}${signerTitle.slice(1)}` : ""}.
          </>
        ) : (
          <>
            Vous signez pour vous-même : <strong className="font-semibold text-ink">{signerName}</strong>.
          </>
        )}{" "}
        Relisez le document avant de signer : votre signature vaut acceptation de ses conditions.
      </p>

      <ol className="mt-6 space-y-6">
        <li className="flex gap-3 sm:gap-4">
          <StepNumber n={1} done={code !== null} />
          <div className="min-w-0 flex-1">
            <h3 className="font-bold text-ink">Recevoir le code de signature</h3>
            <p className="mt-0.5 text-sm text-ink-muted">
              {code ? (
                <>
                  Code envoyé le{" "}
                  <time dateTime={code.sentAt} className="font-semibold text-ink">
                    {formatDate(code.sentAt)} à {formatTime(code.sentAt)}
                  </time>{" "}
                  au <span className="font-semibold whitespace-nowrap text-ink tabular-nums">{code.sentTo}</span>.
                </>
              ) : (
                "Un code à 6 chiffres est envoyé par SMS au numéro connu de l'auto-école."
              )}
            </p>
            <form action={codeAction} className="mt-3 space-y-3">
              {hidden}
              <SubmitButton variant={code ? "secondary" : "primary"} icon={<Send className="size-4" aria-hidden />} pendingLabel="Envoi…">
                {code ? "Renvoyer le code" : "Recevoir le code par SMS"}
              </SubmitButton>
              {codeState.status === "error" && <ActionMessage state={codeState} />}
            </form>
          </div>
        </li>

        <li className="flex gap-3 sm:gap-4">
          <StepNumber n={2} done={false} />
          <div className="min-w-0 flex-1">
            <h3 className="font-bold text-ink">Signer</h3>
            <p className="mt-0.5 text-sm text-ink-muted">Tracez votre signature, cochez « {mention} » et saisissez le code reçu.</p>
            <form ref={formRef} key={state.attempt ?? 0} action={signAction} className="mt-3 space-y-4" noValidate>
              {hidden}
              <ActionMessage state={state} alertRef={alertRef} />
              <SignatureFields
                draft={draft}
                label={`Votre signature — ${signerName}`}
                errors={{ signature: errors.signature, acknowledged: errors.acknowledged }}
                acknowledgement={quote ? QUOTE_ACKNOWLEDGEMENT : undefined}
                hideLabel
              />
              <div className="max-w-xs space-y-1.5">
                <label htmlFor={codeId} className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                  <MessageSquareText className="size-4 text-ink-subtle" aria-hidden />
                  Code reçu par SMS
                </label>
                <input
                  id={codeId}
                  name="code"
                  value={typed}
                  onChange={(event) => setTyped(event.target.value.replace(/\D/g, "").slice(0, 6))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  placeholder="6 chiffres"
                  aria-invalid={errors.code ? true : undefined}
                  aria-describedby={[errors.code ? codeErrorId : null, codeHintId].filter(Boolean).join(" ")}
                  className={cn(inputStyles, "text-lg tracking-[0.3em] tabular-nums")}
                />
                {errors.code && (
                  <p id={codeErrorId} className="text-sm font-semibold text-danger">
                    {errors.code}
                  </p>
                )}
                <p id={codeHintId} className="text-sm text-ink-subtle">
                  {code ? "Pas reçu ? Renvoyez le code à l'étape 1." : "Recevez d'abord le code à l'étape 1."}
                  <span className="block font-semibold">Démonstration : aucun SMS ne part, le code est {demoCode}.</span>
                </p>
              </div>
              <div className="flex flex-col gap-2 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p id={hintId} className="text-sm text-ink-subtle">
                  {ready ? "Prêt : l'heure de signature est donnée par le serveur." : `Signature, « ${mention} » et code : les trois sont nécessaires.`}
                </p>
                <SubmitButton disabled={!ready} aria-describedby={hintId} icon={<PenLine className="size-4" aria-hidden />} pendingLabel="Signature…" className="shrink-0">
                  Signer {what}
                </SubmitButton>
              </div>
            </form>
          </div>
        </li>
      </ol>
    </section>
  );
}
