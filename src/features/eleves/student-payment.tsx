"use client";

// « Nouvel encaissement » of the student file, and the cheque taken to the bank.

import { useActionState, useEffect, useState, type ComponentProps, type ReactNode } from "react";
import Link from "next/link";
import { INITIAL_OPERATION_STATE, type OperationState } from "@/features/administratif/devis/action-state";
import { documentOperationAction } from "@/features/administratif/devis/actions";
import { PayDialog } from "@/features/administratif/devis/document-actions";
import { compact } from "@/features/relances/compact";
import { CompactButton } from "@/features/relances/ui";

const TOAST_MS = 4000;

export function PaymentButton({ invoices, cashHref, className, children }: { invoices: ComponentProps<typeof PayDialog>["invoices"]; cashHref: string | null; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<OperationState | null>(null);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [done]);
  // Nothing invoiced is left to settle: an instalment or hours are taken at the cash desk.
  const trigger = invoices.length ? <CompactButton tone="green" className={className} onClick={() => setOpen(true)}>{children}</CompactButton> : cashHref && <Link href={cashHref} className={compact("green", false, className)}>{children}</Link>;
  return (
    <>
      {trigger}
      {open && invoices.length > 0 && (
        <PayDialog invoices={invoices} onClose={() => setOpen(false)} onDone={setDone}>
          {cashHref && <p className="text-sm text-ink-muted">Échéance du forfait ou heures en plus : <Link href={cashHref} className="font-semibold text-brand hover:underline">encaisser à la caisse</Link>.</p>}
        </PayDialog>
      )}
      {done && <p role="status" className="fixed right-6 bottom-6 z-50 rounded-lg bg-ink px-4 py-2.5 text-sm font-semibold text-white shadow-lg max-sm:left-6">{done.message}</p>}
    </>
  );
}

export function BankChequeButton({ number, paymentId }: { number: string; paymentId: string }) {
  const [state, action, pending] = useActionState(documentOperationAction, INITIAL_OPERATION_STATE);
  return (
    <form action={action} className="inline-flex flex-wrap items-center gap-2">
      <input type="hidden" name="op" value="remettre" />
      <input type="hidden" name="number" value={number} />
      <input type="hidden" name="paymentId" value={paymentId} />
      <CompactButton type="submit" small disabled={pending}>{pending ? "Enregistrement…" : "Remis en banque"}</CompactButton>
      {state.status === "error" && <span role="alert" className="text-xs font-medium text-danger">{state.message}</span>}
    </form>
  );
}
