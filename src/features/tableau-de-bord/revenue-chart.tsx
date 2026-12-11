"use client";

import { ArrowRight } from "lucide-react";
import { useId, useState } from "react";
import { ButtonLink } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/cn";
import { formatCurrency, formatDateShort } from "@/lib/format";
import type { DashboardRevenueMonths } from "@/lib/types";
import { PAYMENT_METHOD_META } from "../paiements/payment-meta";
import { ChartViewport, ColumnTooltip, Gridlines, PLOT_HEIGHT, YAxis } from "./chart-parts";
import { axisTicks, percentOf, tooltipAlign } from "./chart-scale";
import { DialogFooter, DialogRow, DialogRowList } from "./dialog-rows";

type Month = DashboardRevenueMonths["months"][number];

/** The two series: invoiced first, collected second; the legend and the tooltip always name them. */
export const REVENUE_SERIES = {
  invoiced: { label: "Facturé TTC", swatch: "bg-motif-evaluation" },
  collected: { label: "Encaissé", swatch: "bg-brand" },
} as const;

const money = (amount: number) => formatCurrency(amount, { round: true });

/**
 * « Chiffre d'affaires · 6 mois »: two columns per month (invoiced TTC, collected) on one euro
 * axis. Each month is a button (tooltip on hover and focus) opening its invoices and payments;
 * the same numbers are in a visually hidden table. `monthListHref`: the month's invoices in
 * Devis et factures, null without "administratif.gerer".
 */
export function RevenueChart({ months, monthListHrefs }: { months: Month[]; monthListHrefs: Record<string, string> | null }) {
  const [openMonth, setOpenMonth] = useState<string | null>(null);
  const open = months.find((m) => m.month === openMonth) ?? null;
  const ticks = axisTicks(Math.max(0, ...months.flatMap((m) => [m.invoicedTtc, m.collected])));
  const top = ticks[ticks.length - 1];
  const current = months.at(-1)?.month;
  const invoicesId = useId();
  const paymentsId = useId();

  return (
    <div className="flex flex-1 flex-col px-3 pt-2 pb-2">
      <ChartViewport>
        <div className="flex flex-1 gap-2">
          <YAxis ticks={ticks} format={money} className="w-14 sm:w-16" />
          <div className={cn("relative min-w-0 flex-1", PLOT_HEIGHT)}>
            <Gridlines ticks={ticks} />
            <div role="group" aria-label="Chiffre d'affaires des six derniers mois" className="absolute inset-0 grid grid-cols-6">
              {months.map((m, index) => {
                const invoiced = percentOf(m.invoicedTtc, top);
                const collected = percentOf(m.collected, top);
                return (
                  <button
                    key={m.month}
                    type="button"
                    aria-haspopup="dialog"
                    aria-label={`${m.label} : facturé ${formatCurrency(m.invoicedTtc)} TTC, encaissé ${formatCurrency(m.collected)}, voir les factures et les règlements`}
                    onClick={() => setOpenMonth(m.month)}
                    className="group relative flex h-full items-end justify-center gap-0.5 rounded-md transition-colors hover:bg-subtle/60"
                  >
                    <span
                      aria-hidden
                      className={cn("w-[30%] max-w-6 rounded-t-[4px]", REVENUE_SERIES.invoiced.swatch)}
                      style={{ height: `${invoiced}%` }}
                    />
                    <span
                      aria-hidden
                      className={cn("w-[30%] max-w-6 rounded-t-[4px]", REVENUE_SERIES.collected.swatch)}
                      style={{ height: `${collected}%` }}
                    />
                    <ColumnTooltip bottom={Math.max(invoiced, collected)} align={tooltipAlign(index, months.length)}>
                      <span className="block font-bold">{m.label}</span>
                      <SeriesLine swatch={REVENUE_SERIES.invoiced.swatch} value={formatCurrency(m.invoicedTtc)} label={REVENUE_SERIES.invoiced.label} />
                      <SeriesLine swatch={REVENUE_SERIES.collected.swatch} value={formatCurrency(m.collected)} label={REVENUE_SERIES.collected.label} />
                    </ColumnTooltip>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        <div aria-hidden className="ml-16 grid grid-cols-6 pt-2 text-center text-xs leading-none sm:ml-18">
          {months.map((m) => (
            <span key={m.month} className={m.month === current ? "font-bold text-ink" : "text-ink-subtle"}>
              {m.shortLabel}
            </span>
          ))}
        </div>
      </ChartViewport>

      <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs font-semibold text-ink-muted" aria-label="Légende">
        {Object.values(REVENUE_SERIES).map((series) => (
          <li key={series.label} className="flex items-center gap-1.5">
            <span aria-hidden className={cn("size-2.5 rounded-[3px]", series.swatch)} />
            {series.label}
          </li>
        ))}
      </ul>

      {/* A table ignores the 1 px width of sr-only: its wrapper clips it (no page overflow on a phone). */}
      <div className="sr-only">
        <table>
          <caption>Chiffre d&apos;affaires des six derniers mois, en euros</caption>
          <thead>
            <tr>
              <th scope="col">Mois</th>
              <th scope="col">Facturé TTC</th>
              <th scope="col">Encaissé</th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month}>
                <th scope="row">{m.label}</th>
                <td>{formatCurrency(m.invoicedTtc)}</td>
                <td>{formatCurrency(m.collected)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog
        open={open !== null}
        onClose={() => setOpenMonth(null)}
        title={open ? `Chiffre d'affaires · ${open.label}` : ""}
        description={open ? `Facturé TTC : ${formatCurrency(open.invoicedTtc)} · Encaissé : ${formatCurrency(open.collected)}` : undefined}
        footer={
          <DialogFooter onClose={() => setOpenMonth(null)}>
            {open && monthListHrefs?.[open.month] && (
              <ButtonLink href={monthListHrefs[open.month]}>
                Factures du mois
                <ArrowRight className="size-4" aria-hidden />
              </ButtonLink>
            )}
          </DialogFooter>
        }
      >
        {open && (
          <div className="space-y-5">
            <section aria-labelledby={invoicesId}>
              <h3 id={invoicesId} className="mb-1.5 text-sm font-bold text-ink">
                Factures et avoirs <span className="font-semibold text-ink-muted tabular-nums">({open.invoices.length})</span>
              </h3>
              <DialogRowList empty="Aucune facture émise ce mois-ci." count={open.invoices.length}>
                {open.invoices.map((invoice) => (
                  <DialogRow
                    key={invoice.number}
                    title={invoice.number}
                    detail={`${invoice.client} · ${formatDateShort(invoice.issuedAt)}`}
                    figure={formatCurrency(invoice.totalTtc)}
                    href={monthListHrefs ? invoice.href : null}
                    srAction="ouvrir le document"
                  />
                ))}
              </DialogRowList>
            </section>
            <section aria-labelledby={paymentsId}>
              <h3 id={paymentsId} className="mb-1.5 text-sm font-bold text-ink">
                Règlements reçus <span className="font-semibold text-ink-muted tabular-nums">({open.payments.length})</span>
              </h3>
              <DialogRowList empty="Aucun règlement reçu ce mois-ci." count={open.payments.length}>
                {open.payments.map((payment, i) => (
                  <DialogRow
                    key={`${payment.date}-${i}`}
                    title={payment.label}
                    detail={`${formatDateShort(payment.date)} · ${PAYMENT_METHOD_META[payment.method]?.label ?? payment.method}`}
                    figure={formatCurrency(payment.amount)}
                  />
                ))}
              </DialogRowList>
            </section>
          </div>
        )}
      </Dialog>
    </div>
  );
}

function SeriesLine({ swatch, value, label }: { swatch: string; value: string; label: string }) {
  return (
    <span className="mt-1 flex items-center gap-1.5">
      <span aria-hidden className={cn("h-0.5 w-3 rounded-full", swatch)} />
      <span className="font-bold tabular-nums">{value}</span>
      <span className="text-surface/80">{label}</span>
    </span>
  );
}
