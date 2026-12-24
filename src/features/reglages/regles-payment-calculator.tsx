"use client";

import { Calculator } from "lucide-react";
import { useId, useState } from "react";
import { parseEuros, parseQuantity, toEuros } from "@/lib/billing-amounts";
import { cn } from "@/lib/cn";
import { formatCurrency, formatHours } from "@/lib/format";
import { UnitField } from "./unit-field";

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
  const help =
    p === null || p <= 0 ? "Indiquez un prix de forfait supérieur à 0 € pour obtenir le résultat." : "Indiquez les heures du forfait et le montant payé pour obtenir le résultat.";
  const field = (label: string, unit: string, value: string, onChange: (value: string) => void) => (
    <UnitField
      label={label}
      unit={unit}
      inputMode="decimal"
      autoComplete="off"
      maxLength={9}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      // Enter in an example field must not save the rules of the surrounding form.
      onKeyDown={(e) => {
        if (e.key === "Enter") e.preventDefault();
      }}
    />
  );

  return (
    <section aria-labelledby={headingId} className={cn("rounded-xl border border-line p-3.5", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={headingId} className="flex items-center gap-2 text-sm font-bold text-ink">
          <Calculator className="size-4 text-brand" aria-hidden />
          Calcul des heures financées
        </h3>
        <span className="rounded-md bg-subtle px-2 py-0.5 text-xs font-bold tracking-wide text-ink">H × M ÷ P</span>
      </div>
      <p className="mt-1 text-[13px] text-ink-muted">
        Heures du forfait × montant payé ÷ prix du forfait. L&apos;élève dispose des heures financées, moins celles déjà faites ou réservées.
      </p>

      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {field("Heures du forfait (H)", "h", hours, setHours)}
        {field("Montant payé (M)", "€", paid, setPaid)}
        {field("Prix du forfait (P)", "€", price, setPrice)}
      </div>

      <output
        aria-live="polite"
        className="mt-3 flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-0.5 rounded-lg border border-success/20 bg-success-soft px-3 py-2"
      >
        {example === null ? (
          <span className="text-[13px] text-ink">{help}</span>
        ) : (
          <>
            <span className="text-[13px] text-ink tabular-nums">
              {formatHours(example.h)} × {formatCurrency(toEuros(example.m), { round: true })} ÷ {formatCurrency(toEuros(example.p), { round: true })}
            </span>
            <span className="text-base font-extrabold text-brand-strong tabular-nums">= {formatHours(example.result)} financées</span>
          </>
        )}
      </output>
      <p className="mt-1.5 text-xs text-ink-muted">Simple simulation : aucune facture ni aucun règlement n&apos;est modifié.</p>
    </section>
  );
}
