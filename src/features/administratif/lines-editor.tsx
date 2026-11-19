"use client";

import { Plus, Trash2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { inputStyles } from "@/components/ui/field";
import { centsToInput, computeLines, formatVatRate, parseEuros, parseQuantity, quantityToInput, toEuros, VAT_RATES } from "@/lib/billing-amounts";
import { cn } from "@/lib/cn";
import { formatCurrency } from "@/lib/format";
import type { BillingLineInput, BillingTotals } from "@/lib/types";
import { LINE_FIELDS, MAX_LINES } from "./lines-form-data";

/** A line as typed (strings), with a stable key for React. */
export type LineDraft = { key: string; label: string; quantity: string; unit: string; vat: string };

export function draftFromLine(line: BillingLineInput, key: string): LineDraft {
  return {
    key,
    label: line.label,
    quantity: quantityToInput(line.quantity),
    unit: centsToInput(line.unitPriceHt),
    vat: String(line.vatRate),
  };
}

/** The lines that can be read, for the live preview (the API computes the real amounts). */
export function previewTotals(lines: LineDraft[]): BillingTotals {
  const readable = lines.map((l) => ({
    label: l.label,
    quantity: parseQuantity(l.quantity) ?? 0,
    unitPriceHt: parseEuros(l.unit) ?? 0,
    vatRate: Number(l.vat) || 0,
  }));
  return computeLines(readable).totals;
}

const cellInput = cn(inputStyles, "h-11 px-3 text-base sm:text-sm");

type LinesEditorProps = {
  lines: LineDraft[];
  onChange: (lines: LineDraft[]) => void;
  /** Builds a new key (the parent keeps the counter). */
  newKey: () => string;
  defaultVatRate: number;
  errors?: Record<string, string>;
  /** Id of the heading or legend that names the lines. */
  labelledBy: string;
  /** Key of a line just added from outside (a formula): focus its first field. */
  focusKey?: string | null;
};

/**
 * Lines of a formula or a document: désignation, quantité, prix unitaire HT, TVA, and the
 * amount TTC computed as you type. Fields are posted as repeated "line-*" values, in order.
 * Stacked on a phone, one row per line from `sm`.
 */
export function LinesEditor({ lines, onChange, newKey, defaultVatRate, errors, labelledBy, focusKey }: LinesEditorProps) {
  const listRef = useRef<HTMLOListElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<string | null>(null);

  useEffect(() => {
    const key = pendingFocus.current ?? focusKey;
    if (!key) return;
    pendingFocus.current = null;
    listRef.current?.querySelector<HTMLInputElement>(`[data-line="${key}"] input`)?.focus();
  }, [lines, focusKey]);

  const update = (key: string, patch: Partial<LineDraft>) => onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  function add() {
    const key = newKey();
    pendingFocus.current = key;
    onChange([...lines, { key, label: "", quantity: "1", unit: "", vat: String(defaultVatRate) }]);
  }

  function remove(index: number) {
    const next = lines.filter((_, i) => i !== index);
    const neighbour = next[Math.min(index, next.length - 1)];
    if (neighbour) pendingFocus.current = neighbour.key;
    else requestAnimationFrame(() => addRef.current?.focus());
    onChange(next);
  }

  const err = (i: number, field: string) => errors?.[`lines.${i}.${field}`];

  return (
    <div>
      {lines.length > 0 && (
        <div
          aria-hidden
          className="hidden grid-cols-[minmax(0,1fr)_5rem_7rem_6rem_6.5rem_2.75rem] gap-2 px-1 pb-1.5 text-xs font-semibold tracking-wide text-ink-subtle uppercase sm:grid"
        >
          <span>Désignation</span>
          <span>Qté</span>
          <span>Prix unit. HT</span>
          <span>TVA</span>
          <span className="text-right">Montant TTC</span>
          <span />
        </div>
      )}
      <ol ref={listRef} aria-labelledby={labelledBy} className="space-y-3 sm:space-y-2">
        {lines.map((line, i) => {
          const n = i + 1;
          const quantity = parseQuantity(line.quantity);
          const unit = parseEuros(line.unit);
          const ttc = quantity !== null && unit !== null ? computeLines([{ label: "", quantity, unitPriceHt: unit, vatRate: Number(line.vat) || 0 }]).totals.totalTtc : null;
          const ids = { label: `${line.key}-label`, quantity: `${line.key}-qty`, unit: `${line.key}-unit`, vat: `${line.key}-vat` };
          const fieldError = (field: keyof typeof ids, apiField: string) => {
            const message = err(i, apiField);
            return message ? (
              <p id={`${ids[field]}-error`} className="mt-1 text-xs font-medium text-danger">
                {message}
              </p>
            ) : null;
          };
          const described = (field: keyof typeof ids, apiField: string) => (err(i, apiField) ? `${ids[field]}-error` : undefined);
          return (
            <li
              key={line.key}
              data-line={line.key}
              className="grid grid-cols-3 gap-x-2 gap-y-2 rounded-2xl border border-line bg-subtle/50 p-3 sm:grid-cols-[minmax(0,1fr)_5rem_7rem_6rem_6.5rem_2.75rem] sm:items-start sm:rounded-none sm:border-0 sm:border-b sm:bg-transparent sm:p-0 sm:pb-2"
            >
              <div className="col-span-3 sm:col-span-1">
                <label htmlFor={ids.label} className="mb-1 block text-xs font-semibold text-ink-muted sm:sr-only">
                  Désignation, ligne {n}
                </label>
                <input
                  id={ids.label}
                  name={LINE_FIELDS.label}
                  value={line.label}
                  onChange={(e) => update(line.key, { label: e.target.value })}
                  maxLength={120}
                  autoComplete="off"
                  aria-invalid={err(i, "label") ? true : undefined}
                  aria-describedby={described("label", "label")}
                  placeholder="Leçon de conduite B manuelle"
                  className={cellInput}
                />
                {fieldError("label", "label")}
              </div>
              <div>
                <label htmlFor={ids.quantity} className="mb-1 block text-xs font-semibold text-ink-muted sm:sr-only">
                  Quantité, ligne {n}
                </label>
                <input
                  id={ids.quantity}
                  name={LINE_FIELDS.quantity}
                  value={line.quantity}
                  onChange={(e) => update(line.key, { quantity: e.target.value })}
                  inputMode="decimal"
                  autoComplete="off"
                  aria-invalid={err(i, "quantity") ? true : undefined}
                  aria-describedby={described("quantity", "quantity")}
                  className={cn(cellInput, "tabular-nums")}
                />
                {fieldError("quantity", "quantity")}
              </div>
              <div>
                <label htmlFor={ids.unit} className="mb-1 block text-xs font-semibold text-ink-muted sm:sr-only">
                  Prix unitaire HT (€), ligne {n}
                </label>
                <input
                  id={ids.unit}
                  name={LINE_FIELDS.unit}
                  value={line.unit}
                  onChange={(e) => update(line.key, { unit: e.target.value })}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="45,00"
                  aria-invalid={err(i, "unitPriceHt") ? true : undefined}
                  aria-describedby={described("unit", "unitPriceHt")}
                  className={cn(cellInput, "tabular-nums")}
                />
                {fieldError("unit", "unitPriceHt")}
              </div>
              <div>
                <label htmlFor={ids.vat} className="mb-1 block text-xs font-semibold text-ink-muted sm:sr-only">
                  TVA, ligne {n}
                </label>
                <select
                  id={ids.vat}
                  name={LINE_FIELDS.vat}
                  value={line.vat}
                  onChange={(e) => update(line.key, { vat: e.target.value })}
                  aria-invalid={err(i, "vatRate") ? true : undefined}
                  aria-describedby={described("vat", "vatRate")}
                  className={cn(cellInput, "pr-7")}
                >
                  {VAT_RATES.map((rate) => (
                    <option key={rate} value={rate}>
                      {formatVatRate(rate)}
                    </option>
                  ))}
                </select>
                {fieldError("vat", "vatRate")}
              </div>
              <p className="col-span-2 self-center text-sm text-ink-muted sm:col-span-1 sm:flex sm:h-11 sm:items-center sm:justify-end sm:text-right">
                <span className="sm:sr-only">Montant TTC : </span>
                <span className="font-semibold text-ink tabular-nums">{ttc === null ? "—" : formatCurrency(toEuros(ttc))}</span>
              </p>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => remove(i)}
                  className="flex size-11 items-center justify-center rounded-xl text-ink-subtle transition-colors hover:bg-danger-soft hover:text-danger"
                  aria-label={`Retirer la ligne ${n}${line.label ? ` « ${line.label} »` : ""}`}
                >
                  <Trash2 className="size-4.5" aria-hidden />
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      <Button
        ref={addRef}
        variant="ghost"
        onClick={add}
        disabled={lines.length >= MAX_LINES}
        icon={<Plus className="size-4" aria-hidden />}
        className="mt-2 -ml-2"
      >
        Ajouter une ligne libre
      </Button>
    </div>
  );
}
