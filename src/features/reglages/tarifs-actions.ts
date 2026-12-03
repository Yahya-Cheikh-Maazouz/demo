"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { updateContractDefaults } from "@/lib/api/gestion";
import { parseEuros } from "@/lib/billing-amounts";
import { UNIT_PRICE_KINDS } from "@/lib/contract-rules";
import type { ContractDefaultsInput } from "@/lib/types";
import { NETWORK_ERROR, type SettingsActionState } from "./settings-action-state";

function read(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

/**
 * « Tarifs hors forfait » and the contract's default duration (C6 / C12). Prices are typed TTC in
 * euros and sent in cents; new contracts copy them, existing contracts keep their own.
 */
export async function saveContractDefaultsAction(prev: SettingsActionState, formData: FormData): Promise<SettingsActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const fieldErrors: Record<string, string> = {};
  const unitPrices: ContractDefaultsInput["unitPrices"] = [];
  for (const kind of UNIT_PRICE_KINDS) {
    const name = `unitPrices.${kind}`;
    const cents = parseEuros(read(formData, name).replace(/[\s  €]/g, ""));
    if (cents === null || cents < 0 || cents > 100_000) fieldErrors[name] = "Prix TTC en euros entre 0 et 1 000, par exemple 60 ou 62,50.";
    else unitPrices.push({ kind, priceTtc: cents });
  }
  const months = read(formData, "durationMonths").replace(/[\s  ]|mois/g, "");
  if (!/^\d{1,2}$/.test(months) || Number(months) < 1 || Number(months) > 36) fieldErrors.durationMonths = "Durée entre 1 et 36 mois, par exemple 12.";
  if (Object.keys(fieldErrors).length > 0) return { status: "error", code: "champs", message: "Vérifiez les champs signalés.", fieldErrors, attempt };

  try {
    const result = await updateContractDefaults({ unitPrices, durationMonths: Number(months) });
    if (!result.ok) {
      return { status: "error", code: result.code === "invalide" ? "champs" : result.code, message: result.error, fieldErrors: result.fieldErrors, attempt };
    }
    refresh();
    return {
      status: "success",
      message: "Tarifs enregistrés. Ils sont repris dans les prochains contrats ; les contrats déjà créés gardent les leurs.",
      attempt,
    };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}
