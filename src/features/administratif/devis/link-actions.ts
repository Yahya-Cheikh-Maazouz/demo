"use server";

// The secret signing link (src/app/devis/[token]): no session, the token is checked by the API.
// And the refusal of a quote, by its link or from the space of its signer.

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { noteQuoteLinkOpened, refuseQuoteByLink, signQuoteByLink } from "@/lib/api/devis";
import { refuseMyQuote } from "@/lib/api/eleve";
import { refuseChildQuote } from "@/lib/api/parent";
import type { ActionResult } from "@/lib/types";
import type { OperationState } from "./action-state";

const NETWORK_ERROR = "Le serveur n'a pas répondu. Votre signature n'est pas perdue : vérifiez votre connexion puis réessayez.";
/** The page itself says these better once read again. */
const PAGE_SAYS = ["deja_signe", "etat", "expire", "revoque", "remplace", "statut", "lien"];

export async function noteOpenedAction(token: string): Promise<void> {
  await noteQuoteLinkOpened(String(token));
}

/** « Valider et transmettre ma signature ». Sent twice, the second one changes nothing. */
export async function signByLinkAction(token: string, prev: OperationState, formData: FormData): Promise<OperationState> {
  const attempt = (prev.attempt ?? 0) + 1;
  let signature: unknown = null;
  try {
    signature = JSON.parse(String(formData.get("signature")));
  } catch {
    // Unreadable: refused by the API as an empty signature.
  }
  try {
    const result = await signQuoteByLink(String(token), {
      signature,
      acknowledged: formData.get("acknowledged") === "1",
      device: String(formData.get("device") ?? "") || undefined,
      version: Number(formData.get("version")),
    });
    if (result.ok || PAGE_SAYS.includes(result.code)) refresh();
    return result.ok ? { status: "success", attempt } : { status: "error", code: result.code, message: result.error, attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

export async function refuseByLinkAction(token: string, prev: OperationState, formData: FormData): Promise<OperationState> {
  return refuse(prev, formData, (reason) => refuseQuoteByLink(String(token), reason));
}

/** From the student space, or the parent space with `childId`: the session decides whose quote it is. */
export async function refuseFromSpaceAction(number: string, childId: string | null, prev: OperationState, formData: FormData): Promise<OperationState> {
  return refuse(prev, formData, (reason) => (childId === null ? refuseMyQuote(String(number), reason) : refuseChildQuote(String(childId), String(number), reason)));
}

async function refuse(prev: OperationState, formData: FormData, call: (reason: string) => Promise<ActionResult>): Promise<OperationState> {
  const attempt = (prev.attempt ?? 0) + 1;
  try {
    const result = await call(String(formData.get("reason") ?? ""));
    if (result.ok || PAGE_SAYS.includes(result.code)) refresh();
    return result.ok ? { status: "success", attempt } : { status: "error", code: result.code, message: result.error, attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.", attempt };
  }
}
