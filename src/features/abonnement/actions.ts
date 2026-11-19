"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { changePlan, regularizeSubscription } from "@/lib/api/gestion";
import type { ChangePlanState, RegularizeState } from "./action-state";

const NETWORK_ERROR = "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.";
const PLAN_ID = /^[\w-]{1,40}$/;

/** "Mettre à jour le moyen de paiement": mock of Stripe, the payment succeeds and the subscription is active again. */
export async function regularizeAction(prev: RegularizeState, formData: FormData): Promise<RegularizeState> {
  void formData;
  const attempt = (prev.attempt ?? 0) + 1;
  try {
    const result = await regularizeSubscription();
    if (!result.ok) return { status: "error", code: result.code, message: result.error, attempt };
    refresh();
    return {
      status: "success",
      message: "Paiement accepté : votre abonnement est de nouveau actif. Toute l'équipe, vos élèves et les parents retrouvent leur espace.",
      attempt,
    };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

/** "Passer à la formule …": the plan changes at once (mock of Stripe Billing). */
export async function changePlanAction(prev: ChangePlanState, formData: FormData): Promise<ChangePlanState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const planId = formData.get("planId");
  if (typeof planId !== "string" || !PLAN_ID.test(planId)) {
    return { status: "error", code: "invalide", message: "Choisissez une formule.", attempt };
  }
  try {
    const result = await changePlan(planId);
    if (!result.ok) return { status: "error", code: result.code, message: result.error, attempt };
    refresh();
    const { plan } = result.data.subscription;
    return { status: "success", message: `Votre formule est maintenant ${plan.name}. Ses nouvelles limites s'appliquent tout de suite.`, attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}
