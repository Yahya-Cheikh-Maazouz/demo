"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { registerCodeSession, unregisterCodeSession } from "@/lib/api/eleve";
import type { CodeSessionActionState } from "./action-state";

const ID = /^[\w-]{1,80}$/;
const NETWORK_ERROR = "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.";
/** Errors meaning the table the student sees is out of date: reload it with the message. */
const STALE = new Set(["introuvable", "passe", "deja_inscrit", "complet", "non_inscrit", "delai_depasse"]);

function read(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

/** intent=inscrire (« S'inscrire ») or intent=desinscrire (« Se désinscrire ») on sessionId. */
export async function codeSessionAction(prev: CodeSessionActionState, formData: FormData): Promise<CodeSessionActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const sessionId = read(formData, "sessionId");
  const intent = read(formData, "intent");
  if (!ID.test(sessionId) || (intent !== "inscrire" && intent !== "desinscrire")) {
    return { status: "error", code: "invalide", message: "Action impossible sur cette séance.", attempt };
  }
  try {
    const result = intent === "inscrire" ? await registerCodeSession(sessionId) : await unregisterCodeSession(sessionId);
    if (!result.ok) {
      if (STALE.has(result.code)) refresh();
      return { status: "error", code: result.code, message: result.error, attempt };
    }
    refresh();
    return {
      status: "success",
      code: intent,
      message:
        intent === "inscrire"
          ? "Inscription enregistrée. Présentez-vous à l'agence quelques minutes avant le début."
          : "Désinscription enregistrée : votre place est libérée.",
      attempt,
    };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}
