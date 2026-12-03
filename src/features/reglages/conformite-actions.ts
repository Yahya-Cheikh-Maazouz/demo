"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { getSchoolCompliance, getStaffUser, updateSchoolCompliance } from "@/lib/api/gestion";
import { can } from "@/lib/permissions";
import type { SchoolComplianceInput } from "@/lib/types";
import { NETWORK_ERROR, type SettingsActionState } from "./settings-action-state";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function read(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

/**
 * Réglages « Conformité » (C12): approval validity, RC insurance, financial guarantee, consumer
 * mediator. Empty fields are allowed (the contracts list them as « à compléter »); they never
 * block quotes and invoices. The representative is saved with the identity form, so it is taken
 * from the current compliance and left as it is.
 */
export async function saveComplianceAction(prev: SettingsActionState, formData: FormData): Promise<SettingsActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const fieldErrors: Record<string, string> = {};
  const approvalValidUntil = read(formData, "approvalValidUntil");
  if (approvalValidUntil && !DAY.test(approvalValidUntil)) fieldErrors.approvalValidUntil = "Choisissez la date de fin de validité de l'agrément.";
  const website = read(formData, "mediatorWebsite");
  if (website && !/^https?:\/\//i.test(website)) fieldErrors.mediatorWebsite = "Indiquez l'adresse complète du site, par exemple https://www.mediateur.fr.";
  if (Object.keys(fieldErrors).length > 0) return { status: "error", code: "champs", message: "Vérifiez les champs signalés.", fieldErrors, attempt };

  try {
    // The read below throws without the right: answer like the API does instead.
    if (!can(await getStaffUser(), "identite.gerer")) {
      return { status: "error", code: "interdit", message: "Seul le gérant peut modifier les mentions de conformité de l'auto-école.", attempt };
    }
    const current = await getSchoolCompliance();
    const input: SchoolComplianceInput = {
      representativeName: current.representativeName,
      representativeRole: current.representativeRole,
      approvalValidUntil: approvalValidUntil || null,
      insuranceCompany: read(formData, "insuranceCompany"),
      insurancePolicyNumber: read(formData, "insurancePolicyNumber"),
      guaranteeOrganisation: read(formData, "guaranteeOrganisation"),
      guaranteeContractNumber: read(formData, "guaranteeContractNumber"),
      mediatorName: read(formData, "mediatorName"),
      mediatorAddress: read(formData, "mediatorAddress"),
      mediatorWebsite: website,
    };
    const result = await updateSchoolCompliance(input);
    if (!result.ok) {
      return { status: "error", code: result.code === "invalide" ? "champs" : result.code, message: result.error, fieldErrors: result.fieldErrors, attempt };
    }
    refresh();
    const missing = result.data.compliance.missing.length;
    return {
      status: "success",
      message:
        missing === 0
          ? "Conformité enregistrée. Ces mentions sont reprises sur chaque nouveau contrat."
          : `Conformité enregistrée. Encore ${missing} ${missing > 1 ? "informations" : "information"} à compléter avant de faire signer un contrat.`,
      attempt,
    };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}
