"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { QUOTE_VALIDITY_ERROR, QUOTE_VALIDITY_MIN_DAYS, VAT_RATES } from "@/lib/billing-amounts";
import {
  addSchoolCertification,
  getSchoolCompliance,
  removeSchoolCertification,
  updateSchoolCompliance,
  updateSchoolIdentity,
  updateSchoolLogo,
} from "@/lib/api/gestion";
import type { SchoolQuality } from "@/lib/types";
import type { IdentityActionState } from "./identite-action-state";
import { LABEL_IMAGE_MAX_BYTES, LOGO_MAX_BYTES, LOGO_TYPES } from "./identite-meta";

const NETWORK_ERROR = "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.";
const QUALITIES: SchoolQuality[] = ["aucune", "locataire_gerant", "gerant_mandataire", "franchise"];
const LABEL_ID = /^[\w-]{1,64}$/;

function read(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

/** The legal identity printed on every document: saved once, never typed again. */
export async function saveIdentityAction(prev: IdentityActionState, formData: FormData): Promise<IdentityActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const fieldErrors: Record<string, string> = {};

  const capitalRaw = read(formData, "shareCapital").replace(/[\s  €]/g, "").replace(",", ".");
  let shareCapital: number | null = null;
  if (capitalRaw) {
    shareCapital = Number(capitalRaw);
    if (!/^\d+(\.\d{1,2})?$/.test(capitalRaw)) fieldErrors.shareCapital = "Saisissez le capital social en euros, par exemple 8 000.";
  }
  const quality = read(formData, "quality") as SchoolQuality;
  if (!QUALITIES.includes(quality)) fieldErrors.quality = "Choisissez la qualité.";
  const defaultVatRate = Number(read(formData, "defaultVatRate"));
  if (!(VAT_RATES as readonly number[]).includes(defaultVatRate)) fieldErrors.defaultVatRate = "Choisissez le taux de TVA.";
  const validity = read(formData, "defaultQuoteValidityDays");
  if (!/^\d{1,3}$/.test(validity) || Number(validity) < QUOTE_VALIDITY_MIN_DAYS) fieldErrors.defaultQuoteValidityDays = QUOTE_VALIDITY_ERROR;
  // The representative signs the contracts (Réglages « Conformité » of the API): optional here.
  const representativeName = read(formData, "representativeName").replace(/\s+/g, " ");
  const representativeRole = read(formData, "representativeRole").replace(/\s+/g, " ");
  if (representativeName.length > 120) fieldErrors.representativeName = "120 caractères au plus.";
  if (representativeRole.length > 120) fieldErrors.representativeRole = "120 caractères au plus.";
  if (Object.keys(fieldErrors).length > 0) {
    return { status: "error", code: "champs", message: "Vérifiez les champs signalés.", fieldErrors, attempt };
  }

  try {
    const result = await updateSchoolIdentity({
      legalName: read(formData, "legalName"),
      legalForm: read(formData, "legalForm"),
      shareCapital,
      quality,
      registration: read(formData, "registration"),
      siret: read(formData, "siret").replace(/\s/g, ""),
      vatNumber: read(formData, "vatNumber") || null,
      approvalNumber: read(formData, "approvalNumber"),
      address: { line1: read(formData, "addressLine1"), postalCode: read(formData, "postalCode"), city: read(formData, "city") },
      email: read(formData, "email"),
      phone: read(formData, "phone"),
      defaultVatRate,
      defaultQuoteValidityDays: Number(validity),
      footerText: (typeof formData.get("footerText") === "string" ? (formData.get("footerText") as string) : "").slice(0, 2000),
    });
    if (!result.ok) {
      return { status: "error", code: result.code === "invalide" ? "champs" : result.code, message: result.error, fieldErrors: result.fieldErrors, attempt };
    }
    // Same right as the identity (identite.gerer), checked again by the API.
    const compliance = await getSchoolCompliance();
    if (compliance.representativeName !== representativeName || compliance.representativeRole !== representativeRole) {
      const saved = await updateSchoolCompliance({
        representativeName,
        representativeRole,
        approvalValidUntil: compliance.approvalValidUntil,
        insuranceCompany: compliance.insuranceCompany,
        insurancePolicyNumber: compliance.insurancePolicyNumber,
        guaranteeOrganisation: compliance.guaranteeOrganisation,
        guaranteeContractNumber: compliance.guaranteeContractNumber,
        mediatorName: compliance.mediatorName,
        mediatorAddress: compliance.mediatorAddress,
        mediatorWebsite: compliance.mediatorWebsite,
      });
      if (!saved.ok) {
        refresh();
        return {
          status: "error",
          code: saved.code === "invalide" ? "champs" : saved.code,
          message: `Identité enregistrée, mais pas le responsable : ${saved.error}`,
          fieldErrors: saved.fieldErrors,
          attempt,
        };
      }
    }
    refresh();
    return {
      status: "success",
      message: result.data.identity.complete
        ? "Identité enregistrée. Elle est reprise sur les prochains devis, factures et contrats."
        : "Identité enregistrée. Complétez les champs restants pour pouvoir émettre des devis et des factures.",
      attempt,
    };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

/** Reads an image posted under `name`: null when no file was chosen. */
async function readImage(formData: FormData, name: string, maxBytes: number, maxLabel: string): Promise<Uint8Array | { error: string } | null> {
  const file = formData.get(name);
  if (!(file instanceof File) || file.size === 0) return null;
  if (!LOGO_TYPES.includes(file.type)) return { error: "Choisissez une image PNG, JPG ou WebP." };
  if (file.size > maxBytes) return { error: `Cette image est trop lourde : ${maxLabel} au plus.` };
  return new Uint8Array(await file.arrayBuffer());
}

/** intent=envoyer with a file "logo", or intent=retirer. */
export async function logoAction(prev: IdentityActionState, formData: FormData): Promise<IdentityActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const remove = read(formData, "intent") === "retirer";
  let bytes: Uint8Array | null = null;
  if (!remove) {
    const image = await readImage(formData, "logo", LOGO_MAX_BYTES, "500 Ko");
    if (image === null) return { status: "error", code: "champs", message: "Choisissez le fichier du logo.", fieldErrors: { logo: "Choisissez le fichier du logo." }, attempt };
    if ("error" in image) return { status: "error", code: "champs", message: image.error, fieldErrors: { logo: image.error }, attempt };
    bytes = image;
  }
  try {
    const result = await updateSchoolLogo(bytes);
    if (!result.ok) return { status: "error", code: result.code, message: result.error, fieldErrors: result.code === "fichier" ? { logo: result.error } : undefined, attempt };
    refresh();
    return { status: "success", message: remove ? "Logo retiré : vos documents affichent les initiales de l'auto-école." : "Logo enregistré : il apparaît en haut de vos documents.", attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

/** A label or certification (text, optional image) printed at the bottom of the documents. */
export async function addLabelAction(prev: IdentityActionState, formData: FormData): Promise<IdentityActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const label = read(formData, "label").replace(/\s+/g, " ");
  const fieldErrors: Record<string, string> = {};
  if (label.length < 2 || label.length > 80) fieldErrors.label = "Saisissez le libellé (2 à 80 caractères).";
  const image = await readImage(formData, "image", LABEL_IMAGE_MAX_BYTES, "300 Ko");
  if (image && "error" in image) fieldErrors.image = image.error;
  if (Object.keys(fieldErrors).length > 0) return { status: "error", code: "champs", message: "Vérifiez les champs signalés.", fieldErrors, attempt };
  try {
    const result = await addSchoolCertification({ label, image: image && !("error" in image) ? image : null });
    if (!result.ok) return { status: "error", code: result.code === "invalide" ? "champs" : result.code, message: result.error, fieldErrors: result.fieldErrors, attempt };
    refresh();
    return { status: "success", message: `« ${result.data.certification.label} » ajouté au pied de vos documents.`, attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

export async function removeLabelAction(prev: IdentityActionState, formData: FormData): Promise<IdentityActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const id = read(formData, "id");
  if (!LABEL_ID.test(id)) return { status: "error", code: "invalide", message: "Ce label est introuvable. Rechargez la page.", attempt };
  try {
    const result = await removeSchoolCertification(id);
    if (!result.ok) return { status: "error", code: result.code, message: result.error, attempt };
    refresh();
    return { status: "success", message: "Label retiré du pied de vos documents.", attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}
