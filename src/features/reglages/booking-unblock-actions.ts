"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { setStudentBookingUnblock } from "@/lib/api/gestion";
import { NETWORK_ERROR, type SettingsActionState } from "./settings-action-state";

const ID = /^[\w-]{1,64}$/;

/**
 * « Débloquer l'élève » despite the payment control (C13), or « Retirer le déblocage »: intent
 * "debloquer" or "retirer". The API checks "regles.gerer" and that the rules allow it.
 */
export async function bookingUnblockAction(prev: SettingsActionState, formData: FormData): Promise<SettingsActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const studentId = formData.get("studentId");
  const intent = formData.get("intent");
  if (typeof studentId !== "string" || !ID.test(studentId) || (intent !== "debloquer" && intent !== "retirer")) {
    return { status: "error", code: "invalide", message: "Cette action est introuvable. Rechargez la page.", attempt };
  }
  try {
    const result = await setStudentBookingUnblock(studentId, intent === "debloquer");
    if (!result.ok) return { status: "error", code: result.code, message: result.error, attempt };
    refresh();
    return {
      status: "success",
      message:
        intent === "debloquer"
          ? "Réservations débloquées : l'élève peut demander une leçon malgré son solde, jusqu'à ce que vous retiriez le déblocage."
          : "Déblocage retiré : le contrôle selon les paiements s'applique de nouveau.",
      attempt,
    };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}
