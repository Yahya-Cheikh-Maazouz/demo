"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { reviewLateCancellation } from "@/lib/api/gestion";
import { formatHours } from "@/lib/format";
import type { ReviewActionState } from "./review-state";

// Ids are opaque to the UI: only check they look like ids before calling the API.
const ID = /^[\w:.-]{1,160}$/;
const NETWORK_ERROR = "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.";

function read(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

/**
 * The gérant's decision on a late cancellation declared with a proof: "acceptee" re-credits the
 * charged hours, "refusee" keeps them due. The API checks the right ("eleves.gerer") and logs it.
 */
export async function reviewLateCancellationAction(prev: ReviewActionState, formData: FormData): Promise<ReviewActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const lessonId = read(formData, "lessonId");
  const decision = read(formData, "decision");
  if (!ID.test(lessonId)) return { status: "error", code: "introuvable", message: "Ce justificatif est introuvable. Rechargez la page.", attempt };
  if (decision !== "acceptee" && decision !== "refusee") {
    return { status: "error", code: "invalide", message: "Choisissez d'accepter ou de refuser le justificatif.", attempt };
  }

  try {
    const result = await reviewLateCancellation(lessonId, decision);
    if (!result.ok) return { status: "error", code: result.code, message: result.error, attempt };
    refresh();
    const { review } = result.data;
    const name = `${review.student.firstName} ${review.student.lastName}`.trim();
    const hours = review.lesson.durationHours;
    return {
      status: "success",
      message:
        decision === "acceptee"
          ? `Justificatif accepté : ${formatHours(hours)} ${hours > 1 ? "recréditées" : "recréditée"} sur le solde de ${name}.`
          : `Justificatif refusé : ${formatHours(hours)} ${hours > 1 ? "restent dues" : "reste due"} par ${name}.`,
      attempt,
    };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}
