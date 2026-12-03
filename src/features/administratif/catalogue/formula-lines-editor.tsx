"use client";

import { Car, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { inputStyles } from "@/components/ui/field";
import { computeLines, formatVatRate, parseEuros, parseQuantity, toEuros, VAT_RATES } from "@/lib/billing-amounts";
import { cn } from "@/lib/cn";
import { drivingHoursOf, LINE_UNIT_LABELS, LINE_UNITS } from "@/lib/contract-rules";
import { formatCurrency } from "@/lib/format";
import type { CatalogueLine, LineUnit } from "@/lib/types";
import { draftFromLine, type LineDraft } from "../lines-editor";
import { LINE_FIELDS, MAX_LINES } from "../lines-form-data";
import { FORMULA_LINE_FIELDS } from "./formula-lines-form-data";

/** A catalogue line as typed: the billing line plus its unit and the « Conduite » flag. */
export type FormulaLineDraft = LineDraft & { lineUnit: LineUnit; driving: boolean };

export function formulaDraftFromLine(line: CatalogueLine, key: string): FormulaLineDraft {
  return { ...draftFromLine(line, key), lineUnit: line.unit, driving: line.driving };
}

export function emptyFormulaLine(key: string, defaultVatRate: number): FormulaLineDraft {
  return { key, label: "", quantity: "1", unit: "", vat: String(defaultVatRate), lineUnit: "forfait", driving: false };
}

/** Driving hours of the lines as typed (the API sums the same lines once saved). */
export function previewDrivingHours(lines: FormulaLineDraft[]): number {
  return drivingHoursOf(lines.map((l) => ({ quantity: parseQuantity(l.quantity) ?? 0, driving: l.driving })));
}

const cellInput = cn(inputStyles, "h-11 px-3 text-base xl:text-sm");
/** One row per line from `xl` (8 columns); stacked cards below, where the settings column is narrower. */
const ROW_GRID = "xl:grid-cols-[minmax(0,1fr)_4.5rem_8.25rem_6.5rem_5.75rem_5.5rem_6.5rem_2.75rem]";

type Props = {
  lines: FormulaLineDraft[];
  onChange: (lines: FormulaLineDraft[]) => void;
  /** Builds a new key (the parent keeps the counter). */
  newKey: () => string;
  defaultVatRate: number;
  errors?: Record<string, string>;
  /** Id of the heading that names the lines. */
  labelledBy: string;
};

/**
 * Lines of a catalogue formula: désignation, quantité, unité (forfait, heure, pack, prestation),
 * prix unitaire HT, TVA, « Conduite » and the amount TTC computed as you type. A « Conduite »
 * line counts in the driving hours of the formula, so its unit is the hour. Fields are posted as
 * repeated values, in order (formula-lines-form-data.ts reads them).
 */
export function FormulaLinesEditor({ lines, onChange, newKey, defaultVatRate, errors, labelledBy }: Props) {
  const listRef = useRef<HTMLOListElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<string | null>(null);

  useEffect(() => {
    const key = pendingFocus.current;
    if (!key) return;
    pendingFocus.current = null;
    listRef.current?.querySelector<HTMLInputElement>(`[data-line="${key}"] input`)?.focus();
  }, [lines]);

  const update = (key: string, patch: Partial<FormulaLineDraft>) => onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  function add() {
    const key = newKey();
    pendingFocus.current = key;
    onChange([...lines, emptyFormulaLine(key, defaultVatRate)]);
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
        <div aria-hidden className={cn("hidden gap-2 px-1 pb-1.5 text-xs font-semibold tracking-wide text-ink-subtle uppercase xl:grid", ROW_GRID)}>
          <span>Désignation</span>
          <span>Qté</span>
          <span>Unité</span>
          <span>Prix unit. HT</span>
          <span>TVA</span>
          <span>Conduite</span>
          <span className="text-right">Montant TTC</span>
          <span />
        </div>
      )}
      <ol ref={listRef} aria-labelledby={labelledBy} className="space-y-3 xl:space-y-2">
        {lines.map((line, i) => {
          const n = i + 1;
          const quantity = parseQuantity(line.quantity);
          const price = parseEuros(line.unit);
          const ttc = quantity !== null && price !== null ? computeLines([{ label: "", quantity, unitPriceHt: price, vatRate: Number(line.vat) || 0 }]).totals.totalTtc : null;
          const ids = {
            label: `${line.key}-label`,
            quantity: `${line.key}-qty`,
            lineUnit: `${line.key}-lineunit`,
            unit: `${line.key}-unit`,
            vat: `${line.key}-vat`,
            driving: `${line.key}-driving`,
          };
          const message = (field: keyof typeof ids, apiField: string) => {
            const text = err(i, apiField);
            return text ? (
              <p id={`${ids[field]}-error`} className="mt-1 text-xs font-medium text-danger">
                {text}
              </p>
            ) : null;
          };
          const a11y = (field: keyof typeof ids, apiField: string) => ({
            "aria-invalid": err(i, apiField) ? true : undefined,
            "aria-describedby": err(i, apiField) ? `${ids[field]}-error` : undefined,
          });
          const cellLabel = "mb-1 block text-xs font-semibold text-ink-muted xl:sr-only";
          return (
            <li
              key={line.key}
              data-line={line.key}
              className={cn(
                "grid grid-cols-2 gap-x-2 gap-y-2 rounded-2xl border border-line bg-surface p-3 sm:grid-cols-4",
                "xl:items-start xl:rounded-none xl:border-0 xl:border-b xl:bg-transparent xl:p-0 xl:pb-2",
                ROW_GRID,
              )}
            >
              <div className="col-span-2 sm:col-span-4 xl:col-span-1">
                <label htmlFor={ids.label} className={cellLabel}>
                  Désignation
                  <span className="sr-only">, ligne {n}</span>
                </label>
                <input
                  id={ids.label}
                  name={LINE_FIELDS.label}
                  value={line.label}
                  onChange={(e) => update(line.key, { label: e.target.value })}
                  maxLength={120}
                  autoComplete="off"
                  placeholder="Leçon de conduite B manuelle"
                  className={cellInput}
                  {...a11y("label", "label")}
                />
                {message("label", "label")}
              </div>
              <div>
                <label htmlFor={ids.quantity} className={cellLabel}>
                  Quantité
                  <span className="sr-only">, ligne {n}</span>
                </label>
                <input
                  id={ids.quantity}
                  name={LINE_FIELDS.quantity}
                  value={line.quantity}
                  onChange={(e) => update(line.key, { quantity: e.target.value })}
                  inputMode="decimal"
                  autoComplete="off"
                  className={cn(cellInput, "tabular-nums")}
                  {...a11y("quantity", "quantity")}
                />
                {message("quantity", "quantity")}
              </div>
              <div>
                <label htmlFor={ids.lineUnit} className={cellLabel}>
                  Unité
                  <span className="sr-only">, ligne {n}</span>
                </label>
                <select
                  id={ids.lineUnit}
                  name={FORMULA_LINE_FIELDS.lineUnit}
                  value={line.lineUnit}
                  onChange={(e) => {
                    const lineUnit = e.target.value as LineUnit;
                    // A « Conduite » line counts in hours: another unit takes the flag off.
                    update(line.key, { lineUnit, driving: lineUnit === "heure" ? line.driving : false });
                  }}
                  className={cn(cellInput, "pr-7")}
                  {...a11y("lineUnit", "unit")}
                >
                  {LINE_UNITS.map((unit) => (
                    <option key={unit} value={unit}>
                      {LINE_UNIT_LABELS[unit]}
                    </option>
                  ))}
                </select>
                {message("lineUnit", "unit")}
              </div>
              <div>
                <label htmlFor={ids.unit} className={cellLabel}>
                  Prix unitaire HT (€)
                  <span className="sr-only">, ligne {n}</span>
                </label>
                <input
                  id={ids.unit}
                  name={LINE_FIELDS.unit}
                  value={line.unit}
                  onChange={(e) => update(line.key, { unit: e.target.value })}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="45,00"
                  className={cn(cellInput, "tabular-nums")}
                  {...a11y("unit", "unitPriceHt")}
                />
                {message("unit", "unitPriceHt")}
              </div>
              <div>
                <label htmlFor={ids.vat} className={cellLabel}>
                  TVA
                  <span className="sr-only">, ligne {n}</span>
                </label>
                <select
                  id={ids.vat}
                  name={LINE_FIELDS.vat}
                  value={line.vat}
                  onChange={(e) => update(line.key, { vat: e.target.value })}
                  className={cn(cellInput, "pr-7")}
                  {...a11y("vat", "vatRate")}
                >
                  {VAT_RATES.map((rate) => (
                    <option key={rate} value={rate}>
                      {formatVatRate(rate)}
                    </option>
                  ))}
                </select>
                {message("vat", "vatRate")}
              </div>
              <div className="col-span-2 sm:col-span-2 xl:col-span-1">
                <span aria-hidden className="mb-1 block text-xs font-semibold text-ink-muted xl:hidden">
                  Heures de conduite
                </span>
                {/* The checkbox has no name: an unchecked box is not posted, the hidden field always is (order kept). */}
                <input type="hidden" name={FORMULA_LINE_FIELDS.driving} value={line.driving ? "oui" : "non"} />
                <label
                  htmlFor={ids.driving}
                  className="flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-line-strong px-3 text-sm font-semibold text-ink has-checked:border-brand has-checked:bg-brand-soft xl:justify-center xl:px-2"
                >
                  <input
                    id={ids.driving}
                    type="checkbox"
                    checked={line.driving}
                    onChange={(e) => update(line.key, { driving: e.target.checked, lineUnit: e.target.checked ? "heure" : line.lineUnit })}
                    className="size-4.5 shrink-0 accent-brand"
                  />
                  <Car className="size-4 shrink-0 text-ink-muted" aria-hidden />
                  {/* From xl the column header names it: the word stays for screen readers. */}
                  <span className="xl:sr-only">Conduite</span>
                  <span className="sr-only">, ligne {n}</span>
                </label>
              </div>
              <div className="col-span-2 flex items-center justify-between gap-2 sm:col-span-2 xl:contents">
                <p className="text-sm text-ink-muted xl:flex xl:h-11 xl:items-center xl:justify-end xl:text-right">
                  <span className="xl:sr-only">Montant TTC : </span>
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
        Ajouter une ligne
      </Button>
    </div>
  );
}
