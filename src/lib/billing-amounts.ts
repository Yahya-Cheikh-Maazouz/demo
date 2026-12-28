// Amounts of quotes and invoices, in integer cents. The API computes them (the mock uses this
// file); the forms only use it for a live preview, with the same rule:
//   1. each line is rounded on its own: HT = quantity × unit price HT, TVA = HT × rate;
//      TTC = HT + TVA (half-cent rounded away from zero);
//   2. the document totals are the sums of the lines, and the VAT is also summed per rate.
// Pure: safe on the client and the server.

import type { BillingLine, BillingLineInput, BillingTotals, QuoteLicence } from "@/lib/types";

/** Shortest validity of a quote: the client has 14 days to think it over. */
export const QUOTE_VALIDITY_MIN_DAYS = 14;
export const QUOTE_VALIDITY_ERROR = `Durée de validité entre ${QUOTE_VALIDITY_MIN_DAYS} et 365 jours.`;

/** « Permis envisagé » of a quote. */
export const QUOTE_LICENCE_LABELS: Record<QuoteLicence, string> = {
  b: "Permis B, boîte manuelle",
  b_auto: "Permis B, boîte automatique",
  aac: "Conduite accompagnée (AAC)",
  cs: "Conduite supervisée (CS)",
};

/** Legal limit of a payment in cash to a professional, in cents. */
export const CASH_LIMIT = 100_000;
export const CASH_LIMIT_ERROR = "Le règlement d'une facture en espèces est plafonné à 1 000 € : choisissez un autre moyen de paiement.";

/** VAT rates offered on a line, in basis points (2000 = 20 %). */
export const VAT_RATES = [2000, 1000, 550, 210, 0] as const;

/** Half rounded away from zero, so a credit line rounds like its invoice line. */
function roundHalfAway(value: number): number {
  return Math.sign(value) * Math.round(Math.abs(value));
}

export function computeLine(line: BillingLineInput): BillingLine {
  // Quantity in hundredths, to stay in integers.
  const quantityHundredths = Math.round(line.quantity * 100);
  const totalHt = roundHalfAway((quantityHundredths * line.unitPriceHt) / 100);
  const vat = roundHalfAway((totalHt * line.vatRate) / 10_000);
  return { ...line, totalHt, vat, totalTtc: totalHt + vat };
}

export function computeTotals(lines: BillingLine[]): BillingTotals {
  const byRate = new Map<number, { base: number; vat: number }>();
  for (const line of lines) {
    const entry = byRate.get(line.vatRate) ?? { base: 0, vat: 0 };
    entry.base += line.totalHt;
    entry.vat += line.vat;
    byRate.set(line.vatRate, entry);
  }
  const totalHt = lines.reduce((sum, l) => sum + l.totalHt, 0);
  const vat = lines.reduce((sum, l) => sum + l.vat, 0);
  return {
    totalHt,
    vat,
    totalTtc: totalHt + vat,
    vatByRate: [...byRate.entries()].sort(([a], [b]) => b - a).map(([rate, v]) => ({ rate, ...v })),
  };
}

export function computeLines(lines: BillingLineInput[]): { lines: BillingLine[]; totals: BillingTotals } {
  const computed = lines.map(computeLine);
  return { lines: computed, totals: computeTotals(computed) };
}

/** 2000 → "20 %", 550 → "5,5 %" (narrow no-break space, like Intl). */
export function formatVatRate(rate: number): string {
  return `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(rate / 100)} %`;
}

/** Cents → euros, for formatCurrency(). */
export const toEuros = (cents: number) => cents / 100;

/** "1 200,50", "1200.5", "45" → cents; null when it is not an amount. */
export function parseEuros(raw: string): number | null {
  const text = raw.replace(/[\s  €]/g, "").replace(",", ".");
  if (!/^-?\d+(\.\d{1,2})?$/.test(text)) return null;
  return Math.round(Number(text) * 100);
}

/** "1,5" or "20" → number with at most 2 decimals; null otherwise. */
export function parseQuantity(raw: string): number | null {
  const text = raw.replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  return Number(text);
}

/** Cents → "45,00" for an input (no currency sign). */
export function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

/** 1.5 → "1,5" for an input. */
export function quantityToInput(quantity: number): string {
  return String(quantity).replace(".", ",");
}

/** SIRET: 14 digits whose Luhn sum is a multiple of 10. */
export function isValidSiret(siret: string): boolean {
  if (!/^\d{14}$/.test(siret)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    let digit = Number(siret[13 - i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}
