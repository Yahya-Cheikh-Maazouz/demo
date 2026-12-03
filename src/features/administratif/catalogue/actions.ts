"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { deleteFormula, duplicateFormula, saveFormula, setFormulaActive } from "@/lib/api/gestion";
import type { TrainingGearbox, TrainingProfile } from "@/lib/types";
import type { FormulaActionState } from "./action-state";
import { readFormulaLines } from "./formula-lines-form-data";

const NETWORK_ERROR = "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.";
const ID = /^[\w-]{1,64}$/;
const TRACKS: TrainingProfile[] = ["B", "AAC", "CS"];
const GEARBOXES: TrainingGearbox[] = ["manuelle", "automatique"];
const CODE = /^[A-Z0-9][A-Z0-9-]{0,11}$/;

function read(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Creates a formula (no id) or updates it: name, code, description, tracks, gearbox, active, the
 * package it details, and its lines with their unit and « Conduite » flag. Quotes, invoices and
 * contracts already created keep their own copy of the lines.
 */
export async function saveFormulaAction(prev: FormulaActionState, formData: FormData): Promise<FormulaActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const id = read(formData, "id");
  const packageId = read(formData, "packageId");
  const name = read(formData, "name").replace(/\s+/g, " ");
  const code = read(formData, "code").toUpperCase();
  const description = read(formData, "description").replace(/\s+/g, " ");
  const tracks = formData.getAll("tracks").filter((t): t is TrainingProfile => typeof t === "string" && (TRACKS as string[]).includes(t));
  const gearboxRaw = read(formData, "gearbox");
  const { lines, fieldErrors } = readFormulaLines(formData);
  if (id && !ID.test(id)) return { status: "error", code: "invalide", message: "Cette formule est introuvable. Rechargez la page.", attempt };
  if (name.length < 2 || name.length > 80) fieldErrors.name = "Saisissez le nom de la formule (2 à 80 caractères).";
  if (code && !CODE.test(code)) fieldErrors.code = "Code de 1 à 12 caractères : lettres, chiffres ou tirets (par exemple B20).";
  if (description.length > 160) fieldErrors.description = "160 caractères au plus.";
  if (gearboxRaw && !(GEARBOXES as string[]).includes(gearboxRaw)) fieldErrors.gearbox = "Choisissez la boîte : toutes, manuelle ou automatique.";
  if (packageId && !ID.test(packageId)) fieldErrors.packageId = "Choisissez un forfait de la liste.";
  if (Object.keys(fieldErrors).length > 0) return { status: "error", code: "champs", message: "Vérifiez les champs signalés.", fieldErrors, attempt };

  try {
    const result = await saveFormula({
      ...(id ? { id } : {}),
      name,
      code,
      description,
      tracks,
      gearbox: gearboxRaw ? (gearboxRaw as TrainingGearbox) : null,
      active: read(formData, "active") === "oui",
      packageId: packageId || null,
      lines,
    });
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
    if (!result.ok) return { status: "error", code: result.code, message: result.error, formulaId: id, attempt };
    refresh();
    return { status: "success", message: "Formule supprimée du catalogue. Les devis, factures et contrats déjà créés gardent leurs lignes.", attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

/**
 * The quick actions of a formula of the list: intent "dupliquer" (a copy « … (copie) », opened in
 * the editor), "desactiver" or "reactiver".
 */
export async function formulaRowAction(prev: FormulaActionState, formData: FormData): Promise<FormulaActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const id = read(formData, "id");
  const intent = read(formData, "intent");
  if (!ID.test(id)) return { status: "error", code: "invalide", message: "Cette formule est introuvable. Rechargez la page.", attempt };
  try {
    if (intent === "dupliquer") {
      const result = await duplicateFormula(id);
      if (!result.ok) return { status: "error", code: result.code, message: result.error, formulaId: id, attempt };
      refresh();
      const { formula } = result.data;
      return {
        status: "success",
        code: "duplique",
        message: `Copie créée : « ${formula.name} »${formula.code ? ` (code ${formula.code})` : ""}. Renommez-la et ajustez ses lignes.`,
        formulaId: formula.id,
        attempt,
      };
    }
    if (intent === "desactiver" || intent === "reactiver") {
      const active = intent === "reactiver";
      const result = await setFormulaActive(id, active);
      if (!result.ok) return { status: "error", code: result.code, message: result.error, formulaId: id, attempt };
      refresh();
      const { formula } = result.data;
      return {
        status: "success",
        message: active
          ? `« ${formula.name} » est de nouveau proposée sur les nouveaux devis et contrats.`
          : `« ${formula.name} » est désactivée : elle n'est plus proposée sur les nouveaux devis et contrats. Les documents existants ne changent pas.`,
        formulaId: formula.id,
        attempt,
      };
    }
    return { status: "error", code: "invalide", message: "Action inconnue. Rechargez la page.", attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}
