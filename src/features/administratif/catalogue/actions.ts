"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { deleteFormula, saveFormula } from "@/lib/api/gestion";
import { readLines } from "../lines-form-data";
import type { FormulaActionState } from "./action-state";

const NETWORK_ERROR = "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.";
const ID = /^[\w-]{1,64}$/;

function read(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

/** Creates a formula (no id) or updates it: name, package it details, lines. */
export async function saveFormulaAction(prev: FormulaActionState, formData: FormData): Promise<FormulaActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const id = read(formData, "id");
  const packageId = read(formData, "packageId");
  const name = read(formData, "name").replace(/\s+/g, " ");
  const { lines, fieldErrors } = readLines(formData);
  if (id && !ID.test(id)) return { status: "error", code: "invalide", message: "Cette formule est introuvable. Rechargez la page.", attempt };
  if (name.length < 2 || name.length > 80) fieldErrors.name = "Saisissez le nom de la formule (2 à 80 caractères).";
  if (packageId && !ID.test(packageId)) fieldErrors.packageId = "Choisissez un forfait de la liste.";
  if (Object.keys(fieldErrors).length > 0) return { status: "error", code: "champs", message: "Vérifiez les champs signalés.", fieldErrors, attempt };

  try {
    const result = await saveFormula({ ...(id ? { id } : {}), name, packageId: packageId || null, lines });
    if (!result.ok) {
      return { status: "error", code: result.code === "invalide" ? "champs" : result.code, message: result.error, fieldErrors: result.fieldErrors, attempt };
    }
    refresh();
    const { formula } = result.data;
    return { status: "success", message: id ? `Formule « ${formula.name} » enregistrée.` : `Formule « ${formula.name} » ajoutée au catalogue.`, formulaId: formula.id, attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

export async function deleteFormulaAction(prev: FormulaActionState, formData: FormData): Promise<FormulaActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const id = read(formData, "id");
  if (!ID.test(id)) return { status: "error", code: "invalide", message: "Cette formule est introuvable. Rechargez la page.", attempt };
  try {
    const result = await deleteFormula(id);
    if (!result.ok) return { status: "error", code: result.code, message: result.error, attempt };
    refresh();
    return { status: "success", message: "Formule supprimée du catalogue. Les devis et factures déjà émis gardent leurs lignes.", attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}
