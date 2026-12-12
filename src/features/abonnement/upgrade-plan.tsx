"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { SubmitButton } from "@/components/ui/submit-button";
import { formatCurrency } from "@/lib/format";
import type { PlatformPlan } from "@/lib/types";
import { INITIAL_CHANGE_PLAN_STATE } from "./action-state";
import { changePlanAction } from "./actions";

const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

/**
 * The next plan up, proposed when a quota reaches 80 % or its limit (`offer`; null: nothing to
 * propose). Confirmed in a dialog, applied at once. Render it whatever the quotas, so the
 * confirmation stays on screen once the new limits are far away.
 */
export function UpgradePlan({ current, offer }: { current: PlatformPlan; offer: PlatformPlan | null }) {
  const [state, formAction] = useActionState(changePlanAction, INITIAL_CHANGE_PLAN_STATE);
  const [since, setSince] = useState<number | null>(null);
  const resolved = since !== null && state.status === "success" && (state.attempt ?? 0) > since;
  const open = since !== null && !resolved;
  const ownError = state.status === "error" && Boolean(state.message) && (state.attempt ?? 0) > (since ?? 0);
  const messageRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.status === "success") messageRef.current?.focus();
    if (state.status === "error") errorRef.current?.focus();
  }, [state]);

  return (
    <>
      {state.status === "success" && state.message && (
        <div ref={messageRef} tabIndex={-1} className="mt-4 rounded-2xl outline-none">
          <Alert tone="success" key={state.attempt}>
            {state.message}
          </Alert>
        </div>
      )}
      {offer && (
        <div className="mt-5 border-t border-line pt-5">
          <p className="text-sm font-semibold text-brand">Formule supérieure</p>
          <p className="mt-1 text-lg font-extrabold tracking-[-0.02em] text-ink">
            {offer.name} · <span className="tabular-nums">{formatCurrency(offer.monthlyPrice, { round: true })}</span> / mois
          </p>
          <p className="mt-1 text-sm text-ink-muted">
            {plural(offer.limits.students, "élève actif", "élèves actifs")} · {plural(offer.limits.instructors, "moniteur", "moniteurs")} ·{" "}
            {plural(offer.limits.offices, "site", "sites")}
          </p>
          <Button
            className="mt-4 h-auto min-h-11 py-2.5 whitespace-normal"
            fullWidth
            icon={<ArrowUpRight className="size-4 shrink-0" aria-hidden />}
            aria-haspopup="dialog"
            onClick={() => setSince(state.attempt ?? 0)}
          >
            Passer à la formule {offer.name}
          </Button>
          <Dialog
            open={open}
            onClose={() => setSince(null)}
            title={`Passer à la formule ${offer.name} ?`}
            description={`Votre formule passe de ${current.name} (${formatCurrency(current.monthlyPrice, { round: true })} par mois) à ${offer.name} (${formatCurrency(offer.monthlyPrice, { round: true })} par mois), tout de suite. La différence du mois en cours est ajoutée à votre prochain prélèvement.`}
          >
            {open && (
              <form action={formAction} className="space-y-4">
                <input type="hidden" name="planId" value={offer.id} />
                {ownError && (
                  <div ref={errorRef} tabIndex={-1} className="rounded-2xl outline-none">
                    <Alert tone="danger" role="alert" key={state.attempt}>
                      {state.message}
                    </Alert>
                  </div>
                )}
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button variant="secondary" onClick={() => setSince(null)}>
                    Annuler
                  </Button>
                  <SubmitButton pendingLabel="Changement…">Passer à {offer.name}</SubmitButton>
                </div>
              </form>
            )}
          </Dialog>
        </div>
      )}
    </>
  );
}
