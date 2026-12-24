"use client";

import { ReceiptText } from "lucide-react";
import { useActionState, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { centsToInput, toEuros } from "@/lib/billing-amounts";
import { formatCurrency, formatDateShort } from "@/lib/format";
import type { DepositOffer } from "@/lib/types";
import { INITIAL_DOCUMENT_FORM_STATE } from "./action-state";
import { issueDepositAction } from "./actions";

/**
 * « Facture d'acompte ». The amount is asked for, never guessed: the first instalment is only its
 * upper limit, offered in one click.
 */
export function DepositForm({ offer }: { offer: DepositOffer }) {
  const [state, formAction] = useActionState(issueDepositAction, INITIAL_DOCUMENT_FORM_STATE);
  const [amount, setAmount] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  useFocusAfterError(formRef, state, undefined, alertRef);
  const max = formatCurrency(toEuros(offer.max));
  return (
    <form ref={formRef} action={formAction} noValidate className="max-w-2xl">
      <input type="hidden" name="studentId" value={offer.studentId} />
      <Card>
        <CardHeader title={offer.studentName} description={`Contrat ${offer.contractReference}`} icon={<ReceiptText className="size-5" aria-hidden />} />
        <CardBody className="space-y-4">
          {state.status === "error" && !state.fieldErrors && (
            <div ref={alertRef} tabIndex={-1} className="outline-none">
              <Alert tone="danger" role="alert" title="La facture n'est pas émise">{state.message}</Alert>
            </div>
          )}
          <p className="text-sm text-ink-muted">
            Première échéance du contrat : <span className="font-semibold text-ink tabular-nums">{max}</span>, prévue le {formatDateShort(offer.dueAt)}. L&apos;acompte est pris dessus : le reste garde sa date.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <TextField
              label="Montant de l'acompte (€ TTC)"
              name="amount"
              required
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              error={state.fieldErrors?.amount}
              className="min-w-0 flex-1 basis-56"
            />
            <Button type="button" variant="secondary" onClick={() => setAmount(centsToInput(offer.max))}>Toute l&apos;échéance</Button>
          </div>
          <p className="text-sm text-ink-muted">Émettre la facture n&apos;enregistre aucun règlement. L&apos;élève la retrouve dans son espace, et un règlement solde la facture et l&apos;échéance en même temps.</p>
          <SubmitButton pendingLabel="Émission…">Émettre la facture d&apos;acompte</SubmitButton>
        </CardBody>
      </Card>
    </form>
  );
}
