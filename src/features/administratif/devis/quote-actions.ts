"use server";

import { refresh } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { applyBillingOperation, saveQuote, signQuoteOnSite } from "@/lib/api/gestion";
import { evaluationGridHref } from "@/features/evaluation/staff/meta";
import type { QuoteDraft, QuoteSignerRole } from "@/lib/types";
import type { OperationState, SaveQuoteResult } from "./action-state";
import { DOCUMENT_NUMBER_PATTERN, quoteSignHref, staffDocumentHref } from "./meta";

const NETWORK_ERROR = "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.";

export type QuoteIntent = "brouillon" | "evaluation" | "creer" | "signer" | "envoyer";

/**
 * The buttons of the quote editor. « Brouillon » stays on the page; the others open what comes
 * next: the evaluation (the quote is kept as a draft), the quote, its signature on site.
 * Creating and sending are two operations: a quote that could not be sent is still created.
 */
export async function saveQuoteAction(input: { number: string | null; draft: QuoteDraft; intent: QuoteIntent; requestId: string }): Promise<SaveQuoteResult> {
  let target: string;
  try {
    const asDraft = input.intent === "brouillon" || input.intent === "evaluation";
    const result = await saveQuote({ number: input.number, draft: input.draft, intent: asDraft ? "brouillon" : "creer", requestId: input.requestId });
    if (!result.ok) return { ok: false, message: result.error, field: Object.keys(result.fieldErrors ?? {})[0] };
    const { number, client } = result.data.document;
    if (input.intent === "brouillon") return { ok: true, number };
    if (input.intent === "evaluation") {
      if (client.kind !== "eleve") return { ok: false, message: "Choisissez d'abord un élève inscrit : l'évaluation est rangée dans son dossier." };
      target = `${evaluationGridHref(client.refId!)}?devis=${number}`;
    } else if (input.intent === "signer") {
      target = quoteSignHref(number);
    } else {
      const sent = input.intent === "envoyer" ? await applyBillingOperation(number, { op: "envoyer" }) : null;
      target = `${staffDocumentHref(number)}?cree=1${sent ? `&envoi=${sent.ok ? "1" : "0"}` : ""}`;
    }
  } catch (error) {
    unstable_rethrow(error);
    return { ok: false, message: NETWORK_ERROR };
  }
  redirect(target);
}

/** « Signer sur place »: one signer at a time; the last signature seals the quote and opens it. */
export async function signQuoteOnSiteAction(prev: OperationState, formData: FormData): Promise<OperationState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const read = (name: string) => String(formData.get(name) ?? "");
  const number = read("number");
  if (!DOCUMENT_NUMBER_PATTERN.test(number)) return { status: "error", code: "introuvable", message: "Devis introuvable. Rechargez la page.", attempt };
  let signature: unknown = null;
  try {
    signature = JSON.parse(read("signature"));
  } catch {
    // Unreadable: refused by the API as an empty signature.
  }
  try {
    const result = await signQuoteOnSite(number, {
      role: read("role") as QuoteSignerRole,
      signature,
      acknowledged: read("acknowledged") === "1",
      device: read("device") || undefined,
      version: Number(read("version")),
    });
    if (!result.ok) return { status: "error", code: result.code, message: result.error, attempt };
    if (result.data.document.status !== "signe") {
      refresh();
      const waiting = result.data.document.signers!.filter((s) => !s.signature).map((s) => s.name);
      return { status: "success", message: `Signature enregistrée. Il reste à faire signer : ${waiting.join(", ")}.`, attempt };
    }
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
  redirect(`${staffDocumentHref(number)}?signe=1`);
}
