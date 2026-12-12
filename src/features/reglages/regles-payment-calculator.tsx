"use client";

import { Calculator } from "lucide-react";
import { useId, useState } from "react";
import { TextField } from "@/components/ui/field";
import { parseEuros, parseQuantity, toEuros } from "@/lib/billing-amounts";
import { cn } from "@/lib/cn";
import { formatCurrency, formatHours } from "@/lib/format";

/**
 * Hours financed by a payment, H × M ÷ P, to the hundredth: the rule the API applies to every
 * payment (contract-rules.ts splitHours). Only an example for the gérant: a student's real
 * bookable hours always come from the API (Balance.afterReservationsHours).
 */
function financedHours(hours: number, paidCents: number, priceCents: number): number {
  return Math.round(((hours * paidCents) / priceCents) * 100) / 100;
}

/**
 * « Calcul des heures financées » with a live example. Its fields have no name: they are never
 * sent with the rules.
 */
export function FinancedHoursCalculator({ className }: { className?: string }) {
  const headingId = useId();
  const [hours, setHours] = useState("21");
  const [paid, setPaid] = useState("400");
  const [price, setPrice] = useState("1200");

  const h = parseQuantity(hours);
  const m = parseEuros(paid);
  const p = parseEuros(price);
  const example = h !== null && m !== null && p !== null && p > 0 && m >= 0 ? { h, m, p, result: financedHours(h, m, p) } : null;
  // Enter in an example field must not save the rules of the surrounding form.
  const noSubmit = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") e.preventDefault();
  };

  return (
    <section aria-labelledby={headingId} className={cn("rounded-2xl border border-line bg-subtle/60 p-3 sm:p-4", className)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow">H × M ÷ P</p>
          <h4 id={headingId} className="mt-1 flex items-center gap-2 text-base font-bold text-ink">
            <Calculator className="size-4 text-brand" aria-hidden />
            Calcul des heures financées
          </h4>
          <p className="mt-1 max-w-prose text-sm text-ink-muted">
            <strong className="font-semibold text-ink">Heures financées = heures du forfait × montant payé ÷ prix du forfait.</strong> Chaque paiement
            crédite les heures qu&apos;il finance ; l&apos;élève peut réserver les heures financées moins celles déjà faites ou réservées.
          </p>
        </div>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <TextField
          label="Heures du forfait (H)"
          inputMode="decimal"
          autoComplete="off"
          maxLength={6}
          value={hours}
          onChange={(e) => setHours(e.target.value)}
          onKeyDown={noSubmit}
          className="[&_input]:bg-surface"
        />
        <TextField
          label="Montant payé (M, €)"
          inputMode="decimal"
          autoComplete="off"
          maxLength={9}
          value={paid}
          onChange={(e) => setPaid(e.target.value)}
          onKeyDown={noSubmit}
          className="[&_input]:bg-surface"
        />
        <TextField
          label="Prix du forfait (P, €)"
          inputMode="decimal"
          autoComplete="off"
          maxLength={9}
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          onKeyDown={noSubmit}
          className="[&_input]:bg-surface"
        />
      </div>

      <output
        aria-live="polite"
        className="mt-3 flex flex-col gap-1 rounded-xl border border-brand/25 bg-brand-soft px-3 py-2.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4"
      >
        {example === null ? (
          <span className="text-sm text-ink-muted">Saisissez des heures, un montant payé et un prix de forfait supérieur à 0.</span>
        ) : (
          <>
            <span className="text-sm text-ink-muted tabular-nums">
              Exemple : {formatHours(example.h)} × {formatCurrency(toEuros(example.m), { round: true })} ÷{" "}
              {formatCurrency(toEuros(example.p), { round: true })}
            </span>
            <span className="text-lg font-extrabold text-ink tabular-nums">= {formatHours(example.result)} réservables</span>
          </>
        )}
      </output>
    </section>
  );
}
