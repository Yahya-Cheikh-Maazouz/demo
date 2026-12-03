// Reads the catalogue lines posted by FormulaLinesEditor: the billing lines (lines-form-data.ts)
// plus each line's unit and « Conduite » flag. The API checks them again.

import { LINE_UNITS } from "@/lib/contract-rules";
import type { CatalogueLineInput, LineUnit } from "@/lib/types";
import { LINE_FIELDS, readLines } from "../lines-form-data";

/** Names of the repeated fields a catalogue line adds to a billing line. */
export const FORMULA_LINE_FIELDS = { lineUnit: "line-lineunit", driving: "line-driving" } as const;

const all = (formData: FormData, name: string) => formData.getAll(name).map((v) => (typeof v === "string" ? v.trim() : ""));

/** Lines with their unit and flag, and the format errors keyed like the API ("lines.0.unit"). */
export function readFormulaLines(formData: FormData): { lines: CatalogueLineInput[]; fieldErrors: Record<string, string> } {
  const { lines, fieldErrors } = readLines(formData);
  const count = all(formData, LINE_FIELDS.label).length;
  const units = all(formData, FORMULA_LINE_FIELDS.lineUnit);
  const driving = all(formData, FORMULA_LINE_FIELDS.driving);
  if (units.length !== count || driving.length !== count) {
    return { lines: [], fieldErrors: { lines: "Les lignes envoyées sont incomplètes. Rechargez la page." } };
  }
  return {
    lines: lines.map((line, i) => {
      const unit = units[i] as LineUnit;
      const isDriving = driving[i] === "oui";
      if (!LINE_UNITS.includes(unit)) fieldErrors[`lines.${i}.unit`] = "Choisissez l'unité : forfait, heure, pack ou prestation.";
      else if (isDriving && unit !== "heure") fieldErrors[`lines.${i}.unit`] = "Une ligne « Conduite » se compte en heures.";
      return { ...line, unit, driving: isDriving };
    }),
    fieldErrors,
  };
}
