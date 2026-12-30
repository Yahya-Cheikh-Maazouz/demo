"use client";

import { useActionState, useEffect, useRef, useState, type Ref } from "react";
import { BadgeCheck, Check, CircleAlert, CircleCheck, FilePen, Hourglass, Signature } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { formatDate, formatTime } from "@/lib/format";
import type { EvaluationStudentSignature } from "@/lib/types";
import { INITIAL_SIGN_STATE } from "./action-state";
import { signEvaluationAction } from "./actions";
import { contractMetaOf, PENDING_SCHOOL_STEP } from "./meta";

const SHEET_TITLE_ID = "evaluation-fiche";
const ACK_ERROR_ID = "evaluation-fiche-case-erreur";
const TOAST_MS = 6000;

type SheetCardProps = {
  /** Null while the sheet is to sign ("terminee"). */
  signature: EvaluationStudentSignature | null;
  acknowledgementText: string;
  contract: { unlocked: boolean };
  /** The school's validation after the practical part ("validee"). */
  validation: { validatedAt: string; validatedBy: string } | null;
  /** The school's space is read-only: no signature form (it would be refused), a notice instead. */
  readOnly: boolean;
};

/**
 * « Fiche d'évaluation » (client's prototype, screen 3): « Dernière étape : valider la fiche »
 * with the typed full name and the acknowledgement while "terminee", then « Fiche validée et
 * signée » with the timestamp and the contract unlocked. Stays mounted when the page refreshes
 * after the signature, so it can confirm it (toast) and move the focus to the signed card.
 */
export function SheetSignatureCard({ signature, acknowledgementText, contract, validation, readOnly }: SheetCardProps) {
  const [state, formAction] = useActionState(signEvaluationAction, INITIAL_SIGN_STATE);
  const attempt = state.attempt ?? 0;
  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [toastDismissedFor, setToastDismissedFor] = useState(0);
  useFocusAfterError(formRef, state, undefined, alertRef);

  const justSigned = state.status === "success" && signature !== null;
  const showToast = justSigned && toastDismissedFor !== attempt;
  // Signed by this action, or found already signed by it (another tab): the form is gone.
  const signedAfterAction = signature !== null && state.status !== "idle";

  useEffect(() => {
    if (signedAfterAction) headingRef.current?.focus();
  }, [signedAfterAction, attempt]);

  // The toast hides itself after a while: the signed card keeps the information.
  useEffect(() => {
    if (!justSigned) return;
    const timer = window.setTimeout(() => setToastDismissedFor(attempt), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [justSigned, attempt]);

  const contractMeta = contractMetaOf(contract);

  return (
    <>
      {signature ? (
        <SignedCard signature={signature} validation={validation} contractMeta={contractMeta} headingRef={headingRef} />
      ) : state.status === "success" ? (
        <p role="status" className="flex items-center gap-2 rounded-3xl border border-success/25 bg-success-soft p-5 font-semibold text-success">
          <CircleCheck className="size-5 shrink-0" aria-hidden />
          Signature enregistrée. Mise à jour de votre fiche…
        </p>
      ) : (
        <section aria-labelledby={SHEET_TITLE_ID} className="rounded-3xl border border-warning/30 bg-warning-soft p-5">
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] lg:gap-8">
            <div className="flex min-w-0 items-start gap-3 sm:gap-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface text-warning shadow-card">
                <FilePen className="size-5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="eyebrow">Fiche d&apos;évaluation</p>
                  <Badge tone={contractMeta.tone} icon={contractMeta.icon} className="ring-1 ring-current/20">
                    {contractMeta.badge}
                  </Badge>
                </div>
                <h2 id={SHEET_TITLE_ID} className="mt-1.5 text-lg leading-snug font-bold text-ink">
                  Dernière étape : valider la fiche
                </h2>
                <p className="mt-1 text-sm text-ink-muted">Relisez l&apos;estimation puis signez pour assurer la traçabilité du dossier.</p>
                <p className="mt-2 text-sm text-ink-muted">Votre signature est horodatée et déverrouille votre contrat de formation.</p>
              </div>
            </div>

            {readOnly ? (
              <ReadOnlyNotice className="self-start bg-surface">
                La signature de la fiche est momentanément indisponible. Votre estimation est enregistrée : vous pourrez signer dès
                que l&apos;espace en ligne sera de nouveau ouvert. Pour toute question, contactez votre auto-école.
              </ReadOnlyNotice>
            ) : (
            <form key={attempt} ref={formRef} action={formAction} noValidate className="min-w-0 space-y-3">
              <TextField
                label="Votre nom complet"
                name="fullName"
                autoComplete="name"
                placeholder="Tapez votre nom complet"
                hint="Votre prénom puis votre nom, comme dans votre dossier."
                defaultValue={state.values?.fullName ?? ""}
                maxLength={120}
                required
                error={state.fieldErrors?.fullName}
              />
              <div>
                <label className="flex min-h-(--button-height) cursor-pointer items-start gap-3 py-1">
                  <input
                    type="checkbox"
                    name="acknowledged"
                    value="1"
                    defaultChecked={state.values?.acknowledged ?? false}
                    aria-invalid={state.fieldErrors?.acknowledged ? true : undefined}
                    aria-describedby={state.fieldErrors?.acknowledged ? ACK_ERROR_ID : undefined}
                    className="mt-0.5 size-5 shrink-0 accent-brand"
                  />
                  <span className="text-sm text-ink">{acknowledgementText}</span>
                </label>
                {state.fieldErrors?.acknowledged && (
                  <p id={ACK_ERROR_ID} className="mt-1 flex items-start gap-1.5 text-sm font-medium text-danger">
                    <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                    {state.fieldErrors.acknowledged}
                  </p>
                )}
              </div>
              {state.status === "error" && !state.fieldErrors && state.message && (
                <div ref={alertRef} tabIndex={-1} className="rounded-2xl outline-none">
                  <Alert tone="danger" role="alert" title={state.message} />
                </div>
              )}
              <SubmitButton pendingLabel="Signature…" icon={<Signature className="size-4" aria-hidden />} className="w-full">
                Signer et valider
              </SubmitButton>
            </form>
            )}
          </div>
        </section>
      )}

      {/* Always in the page, so that the confirmation is announced when it appears. */}
      <div
        role="status"
        className="pointer-events-none fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 flex justify-center lg:bottom-8 lg:left-72"
      >
        {showToast && (
          <p className="inline-flex items-center gap-2 rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-surface shadow-raised">
            <CircleCheck className="size-4 shrink-0 text-brand-bright" aria-hidden />
            Fiche signée · contrat déverrouillé.
          </p>
        )}
      </div>
    </>
  );
}

type SignedCardProps = {
  signature: EvaluationStudentSignature;
  validation: SheetCardProps["validation"];
  contractMeta: ReturnType<typeof contractMetaOf>;
  headingRef: Ref<HTMLHeadingElement>;
};

function SignedCard({ signature, validation, contractMeta, headingRef }: SignedCardProps) {
  return (
    <section aria-labelledby={SHEET_TITLE_ID} className="rounded-3xl border border-brand/25 bg-brand-soft/70 p-5 shadow-card">
      <div className="flex items-start gap-3 sm:gap-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface text-brand shadow-card">
          <Check className="size-5" strokeWidth={2.5} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="eyebrow">Fiche d&apos;évaluation</p>
            <Badge tone={contractMeta.tone} icon={contractMeta.icon} className="ring-1 ring-current/20">
              {contractMeta.badge}
            </Badge>
          </div>
          <h2 id={SHEET_TITLE_ID} ref={headingRef} tabIndex={-1} className="mt-1.5 text-lg leading-snug font-bold text-ink outline-none">
            Fiche validée et signée
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Signée par <span className="font-semibold text-ink">{signature.name}</span> le{" "}
            <time dateTime={signature.signedAt}>
              {formatDate(signature.signedAt)} à {formatTime(signature.signedAt)}
            </time>
            .
          </p>
          <p className="mt-1 text-xs text-ink-subtle">« {signature.acknowledgement} »</p>
          {validation ? (
            <p className="mt-3 flex items-start gap-2 text-sm font-semibold text-success">
              <BadgeCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                Validée par l&apos;auto-école le{" "}
                <time dateTime={validation.validatedAt}>{formatDate(validation.validatedAt)}</time> ({validation.validatedBy}) après
                le bilan pratique.
              </span>
            </p>
          ) : (
            <p className="mt-3 flex items-start gap-2 text-sm font-semibold text-info">
              <Hourglass className="mt-0.5 size-4 shrink-0" aria-hidden />
              {PENDING_SCHOOL_STEP}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
