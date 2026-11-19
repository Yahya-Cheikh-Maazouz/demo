// Reads the billing lines posted by LinesEditor (repeated fields, in order). Used by the Server
// Actions of the catalogue and of the documents, before the API checks them again.

import { parseEuros, parseQuantity, VAT_RATES } from "@/lib/billing-amounts";
import type { BillingLineInput } from "@/lib/types";

export const MAX_LINES = 30;

/** Names of the repeated fields of a line. */
export const LINE_FIELDS = { label: "line-label", quantity: "line-quantity", unit: "line-unit", vat: "line-vat" } as const;

const all = (formData: FormData, name: string) => formData.getAll(name).map((v) => (typeof v === "string" ? v.trim() : ""));

/**
 * Lines and the format errors, keyed like the API ("lines.0.quantity"). Amounts are typed in
 * euros ("45" or "41,67") and become cents; quantities keep 2 decimals.
 */
export function readLines(formData: FormData): { lines: BillingLineInput[]; fieldErrors: Record<string, string> } {
  const labels = all(formData, LINE_FIELDS.label);
  const quantities = all(formData, LINE_FIELDS.quantity);
  const units = all(formData, LINE_FIELDS.unit);
  const vats = all(formData, LINE_FIELDS.vat);
  const fieldErrors: Record<string, string> = {};
  const count = labels.length;
  if (count === 0) fieldErrors.lines = "Ajoutez au moins une ligne : une formule du catalogue ou une ligne libre.";
  if (count > MAX_LINES) fieldErrors.lines = `${MAX_LINES} lignes au plus.`;
  if (quantities.length !== count || units.length !== count || vats.length !== count) {
    return { lines: [], fieldErrors: { lines: "Les lignes envoyées sont incomplètes. Rechargez la page." } };
  }

  const lines = labels.slice(0, MAX_LINES).map((rawLabel, i) => {
    const label = rawLabel.replace(/\s+/g, " ").slice(0, 200);
    if (!label) fieldErrors[`lines.${i}.label`] = "Saisissez la désignation.";
    else if (label.length > 120) fieldErrors[`lines.${i}.label`] = "120 caractères au plus.";
    const quantity = parseQuantity(quantities[i]);
    if (quantity === null || quantity <= 0 || quantity > 9999) {
      fieldErrors[`lines.${i}.quantity`] = "Quantité entre 0,01 et 9 999, par exemple 20 ou 1,5.";
    }
    const unit = parseEuros(units[i]);
    if (unit === null || unit < 0 || unit > 10_000_000) {
      fieldErrors[`lines.${i}.unitPriceHt`] = "Prix unitaire HT en euros, par exemple 45 ou 41,67.";
    }
    const vatRate = Number(vats[i]);
    if (!(VAT_RATES as readonly number[]).includes(vatRate)) fieldErrors[`lines.${i}.vatRate`] = "Choisissez un taux de TVA.";
    return { label, quantity: quantity ?? 0, unitPriceHt: unit ?? 0, vatRate };
  });
  return { lines, fieldErrors };
}
