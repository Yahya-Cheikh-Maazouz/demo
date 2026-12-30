"use server";

import { refresh } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { inviteQuoteSigner, saveQuote, signQuoteOnSite } from "@/lib/api/gestion";
import type { QuoteDraft, QuoteSignerRole } from "@/lib/types";
import type { OperationState, SaveQuoteResult } from "./action-state";
import { DOCUMENT_NUMBER_PATTERN, quoteSendHref, quoteSignHref, staffDocumentHref } from "./meta";

const NETWORK_ERROR = "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.";

export type QuoteIntent = "brouillon" | "creer" | "signer" | "envoyer";

/**
 * The buttons of the quote editor. « Brouillon » stays on the page; the others open what comes
 * next: the quote, its signature on site, the window that prepares its message.
 */
export async function saveQuoteAction(input: { number: string | null; draft: QuoteDraft; intent: QuoteIntent; requestId: string }): Promise<SaveQuoteResult> {
  let target: string;
  try {
    const result = await saveQuote({ number: input.number, draft: input.draft, intent: input.intent === "brouillon" ? "brouillon" : "creer", requestId: input.requestId });
    if (!result.ok) return { ok: false, message: result.error, field: Object.keys(result.fieldErrors ?? {})[0] };
    const { number } = result.data.document;
    if (input.intent === "brouillon") return { ok: true, number };
    target = input.intent === "signer" ? quoteSignHref(number) : input.intent === "envoyer" ? quoteSendHref(number) : `${staffDocumentHref(number)}?cree=1`;
  } catch (error) {
    unstable_rethrow(error);
    return { ok: false, message: NETWORK_ERROR };
  }
  redirect(target);
}

/** The window « Envoyer pour signature »: records the link displayed. Nothing is sent from here. */
export async function inviteSignerAction(number: string, input: Parameters<typeof inviteQuoteSigner>[1]) {
  if (!DOCUMENT_NUMBER_PATTERN.test(number)) return { ok: false as const, code: "introuvable", error: "Devis introuvable. Rechargez la page." };
  const result = await inviteQuoteSigner(number, { role: input.role, version: Number(input.version), token: String(input.token), how: input.how, email: String(input.email) });
  refresh();
  return result;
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
