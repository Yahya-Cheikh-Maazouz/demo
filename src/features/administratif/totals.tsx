import { formatVatRate, toEuros } from "@/lib/billing-amounts";
import { cn } from "@/lib/cn";
import { formatCurrency } from "@/lib/format";
import type { BillingTotals } from "@/lib/types";

/** "Total HT / TVA 20 % / Total TTC", as a description list. Works on server and client. */
export function TotalsSummary({ totals, className, emphasis = true }: { totals: BillingTotals; className?: string; emphasis?: boolean }) {
  const multipleRates = totals.vatByRate.length > 1;
  return (
    <dl className={cn("space-y-1.5 text-sm", className)}>
      <div className="flex items-baseline justify-between gap-4">
        <dt className="text-ink-muted">Total HT</dt>
        <dd className="font-semibold text-ink tabular-nums">{formatCurrency(toEuros(totals.totalHt))}</dd>
      </div>
      {totals.vatByRate.length === 0 ? (
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-ink-muted">TVA</dt>
          <dd className="font-semibold text-ink tabular-nums">{formatCurrency(0)}</dd>
        </div>
      ) : (
        totals.vatByRate.map((v) => (
          <div key={v.rate} className="flex items-baseline justify-between gap-4">
            <dt className="text-ink-muted">
              TVA {formatVatRate(v.rate)}
              {multipleRates && <span className="text-ink-subtle"> sur {formatCurrency(toEuros(v.base))}</span>}
            </dt>
            <dd className="font-semibold text-ink tabular-nums">{formatCurrency(toEuros(v.vat))}</dd>
          </div>
        ))
      )}
      {multipleRates && (
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-ink-muted">Total TVA</dt>
          <dd className="font-semibold text-ink tabular-nums">{formatCurrency(toEuros(totals.vat))}</dd>
        </div>
      )}
      <div className={cn("flex items-baseline justify-between gap-4 border-t border-line pt-2", emphasis && "mt-1")}>
        <dt className="font-bold text-ink">Total TTC</dt>
        <dd className={cn("font-extrabold text-ink tabular-nums", emphasis ? "text-xl" : "text-base")}>
          {formatCurrency(toEuros(totals.totalTtc))}
        </dd>
      </div>
    </dl>
  );
}
