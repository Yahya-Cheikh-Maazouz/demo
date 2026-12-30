"use server";

import { refresh } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { applyBillingOperation, createBillingDocument, getBillingDocument, issueDepositInvoice, type BillingOperation } from "@/lib/api/gestion";
import { createContractFromQuote } from "@/lib/api/contrats";
import { parseEuros } from "@/lib/billing-amounts";
import { formatCurrency, formatDate } from "@/lib/format";
import type { BillingClientKind, PaymentMethod } from "@/lib/types";
import { contractHref } from "@/features/contrats/meta";
import { readLines } from "../lines-form-data";
import type { DocumentFormState, OperationState } from "./action-state";
import { DOCUMENT_NUMBER_PATTERN, newQuoteHref, staffDocumentHref } from "./meta";

const NETWORK_ERROR = "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.";
const REF_ID = /^[\w-]{1,64}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const CLIENT_KINDS: BillingClientKind[] = ["eleve", "prospect", "manuel"];
const METHODS: PaymentMethod[] = ["especes", "cheque", "carte", "virement", "klarna"];

function read(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

/** New invoice; opens it once issued. A quote goes through its own editor (quote-actions.ts). */
export async function createDocumentAction(prev: DocumentFormState, formData: FormData): Promise<DocumentFormState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const clientKind = read(formData, "clientKind") as BillingClientKind;
  const refId = read(formData, "clientRef");
  const issuedOn = read(formData, "issuedOn");
  const { lines, fieldErrors } = readLines(formData);

  if (!CLIENT_KINDS.includes(clientKind) || (clientKind !== "manuel" && !REF_ID.test(refId))) {
    fieldErrors.client = "Choisissez un élève dans la liste, ou saisissez le client à la main.";
  }
  if (read(formData, "clientName").length < 2) fieldErrors["client.name"] = "Saisissez le nom du client.";
  if (read(formData, "clientAddress").length < 5) {
    fieldErrors["client.address"] = "Saisissez l'adresse postale complète du client (rue, code postal, ville).";
  }
  if (!DAY.test(issuedOn)) fieldErrors.issuedOn = "Saisissez la date d'émission.";
  if (read(formData, "title").length < 2) fieldErrors.title = "Saisissez le titre du document, par exemple le nom de la formule.";
  if (Object.keys(fieldErrors).length > 0) {
    return { status: "error", code: "champs", message: "Vérifiez les champs signalés.", fieldErrors, attempt };
  }

  let number: string;
  try {
    const result = await createBillingDocument({
      kind: "facture",
      client: {
        kind: clientKind,
        refId: clientKind === "manuel" ? null : refId,
        name: read(formData, "clientName"),
        address: read(formData, "clientAddress"),
        email: read(formData, "clientEmail") || null,
        phone: read(formData, "clientPhone") || null,
      },
      issuedOn,
      title: read(formData, "title"),
      lines,
      validityDays: null,
      note: read(formData, "note") || null,
      draft: false,
    });
    if (!result.ok) {
      return {
        status: "error",
        code: result.code === "invalide" ? "champs" : result.code,
        message: result.error,
        fieldErrors: result.fieldErrors,
        attempt,
      };
    }
    number = result.data.document.number;
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
  redirect(`${staffDocumentHref(number)}?cree=1`);
}

/** « Facture d'acompte » on the first instalment of the student's contract; opens the invoice once issued. */
export async function issueDepositAction(prev: DocumentFormState, formData: FormData): Promise<DocumentFormState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const studentId = read(formData, "studentId");
  const amount = parseEuros(read(formData, "amount"));
  if (!REF_ID.test(studentId)) return { status: "error", code: "invalide", message: "Élève inconnu. Rechargez la page.", attempt };
  if (amount === null) {
    const error = "Saisissez un montant, par exemple 300 ou 120,50.";
    return { status: "error", code: "champs", message: error, fieldErrors: { amount: error }, attempt };
  }
  let number: string;
  try {
    const result = await issueDepositInvoice(studentId, amount);
    if (!result.ok) return { status: "error", code: result.code, message: result.error, fieldErrors: result.fieldErrors, attempt };
    number = result.data.document.number;
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
  redirect(`${staffDocumentHref(number)}?cree=1`);
}

const OPERATIONS = ["envoyer", "revoquer", "modifier", "dupliquer", "signer", "refuser", "valider_cpf", "facturer", "payer", "remettre", "annuler", "contrat", "verifier"] as const;
type Op = (typeof OPERATIONS)[number];

/**
 * Send, revoke the link, sign, refuse, take back or copy a quote (opens the editor), make the contract (opens it), convert into an
 * invoice (opens it), record a payment, take a cheque to the bank, cancel by a credit note (opens the credit note: from the
 * list, the cancelled invoice leaves the default view), check the seal again.
 */
export async function documentOperationAction(prev: OperationState, formData: FormData): Promise<OperationState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const number = read(formData, "number");
  const op = read(formData, "op") as Op;
  if (!DOCUMENT_NUMBER_PATTERN.test(number) || !OPERATIONS.includes(op)) {
    return { status: "error", op, code: "invalide", message: "Action impossible sur ce document. Rechargez la page.", attempt };
  }

  if (op === "contrat") return createContractFrom(number, attempt);
  if (op === "verifier") return verifySeal(number, attempt);

  let operation: BillingOperation;
  if (op === "payer") {
    const method = read(formData, "method") as PaymentMethod;
    if (!METHODS.includes(method)) {
      return { status: "error", op, code: "champs", message: "Choisissez le moyen de paiement.", fieldErrors: { method: "Choisissez le moyen de paiement." }, attempt };
    }
    const amount = parseEuros(read(formData, "amount"));
    if (amount === null || amount <= 0) {
      const error = "Saisissez un montant, par exemple 300 ou 120,50.";
      return { status: "error", op, code: "champs", message: error, fieldErrors: { amount: error }, attempt };
    }
    operation = { op, method, amount };
  } else if (op === "remettre") {
    operation = { op, paymentId: read(formData, "paymentId") };
  } else if (op === "annuler") {
    const reason = read(formData, "reason").replace(/\s+/g, " ");
    if (reason.length < 3 || reason.length > 300) {
      return {
        status: "error",
        op,
        code: "champs",
        message: "Indiquez le motif de l'annulation.",
        fieldErrors: { reason: "Indiquez le motif (3 à 300 caractères) : il est imprimé sur l'avoir." },
        attempt,
      };
    }
    operation = { op, reason };
  } else if (op === "refuser") {
    operation = { op, reason: read(formData, "reason").replace(/\s+/g, " ") };
  } else {
    operation = { op };
  }

  let created: string | null = null;
  try {
    const result = await applyBillingOperation(number, operation);
    if (!result.ok) {
      if (op === "dupliquer" && result.code === "evaluation") {
        // Nothing to copy without an evaluation: a new quote for the same person says what is missing.
        const client = (await getBillingDocument(number))?.client;
        redirect(newQuoteHref(client?.kind === "eleve" ? { eleve: client.refId! } : {}));
      }
      const fieldErrors = result.fieldErrors as OperationState["fieldErrors"];
      return { status: "error", op, code: result.code === "invalide" ? "champs" : result.code, message: result.error, fieldErrors, attempt };
    }
    const doc = result.data.document;
    // A new document was issued (the invoice of a quote, the credit note of a cancelled
    // invoice): open it, like a created quote or invoice.
    if (op === "facturer" || op === "annuler") {
      created = `${staffDocumentHref(doc.number)}?cree=1`;
    } else if (op === "modifier" || op === "dupliquer") {
      created = newQuoteHref({ devis: doc.number });
    } else {
      refresh();
      const kind = number.startsWith("D") ? "devis" : "facture";
      const messages: Record<Exclude<Op, "facturer" | "annuler" | "modifier" | "dupliquer" | "contrat" | "verifier">, string> = {
        envoyer:
          // Every message is built whatever the operation: a quote may have no link yet.
          doc.status === "a_signer" && doc.linkExpiresAt
            ? `Lien de signature du devis ${number} ouvert jusqu'au ${formatDate(doc.linkExpiresAt)}. Aucun message n'est envoyé : prévenez le signataire.`
            : kind === "devis"
              ? `Devis ${number} renvoyé : l'élève le retrouve dans son espace.`
              : `Facture ${number} envoyée : ${doc.client.name} la retrouve dans son espace.`,
        revoquer: `Lien de signature du devis ${number} révoqué : plus personne ne peut le signer en ligne.`,
        valider_cpf: `Validation CPF du devis ${number} enregistrée.`,
        signer: `Devis ${number} déclaré signé sur papier. Gardez l'original : préparez maintenant le contrat.`,
        refuser: `Devis ${number} marqué comme refusé.`,
        payer: doc.left ? `Règlement enregistré sur la facture ${number}. Reste à payer : ${formatCurrency(doc.left / 100)}.` : `Règlement enregistré : la facture ${number} est soldée.`,
        remettre: "Chèque remis en banque.",
      };
      return { status: "success", op, message: messages[op], attempt };
    }
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", op, code: "reseau", message: NETWORK_ERROR, attempt };
  }
  redirect(created);
}

/** « Vérifier le scellé »: the fingerprint computed again from the quote kept, compared with the one of the signature. */
async function verifySeal(number: string, attempt: number): Promise<OperationState> {
  try {
    const seal = (await getBillingDocument(number))?.seal;
    if (!seal) return { status: "error", op: "verifier", code: "introuvable", message: "Ce document n'est pas scellé.", attempt };
    return seal.verified
      ? { status: "success", op: "verifier", message: `Scellé vérifié : le devis ${number} est identique à celui qui a été signé (SHA-256 ${seal.sha256.slice(0, 16)}…).`, attempt }
      : { status: "error", op: "verifier", code: "scelle", message: `Le devis ${number} ne correspond plus à celui qui a été signé : ne l'utilisez pas et contactez l'assistance.`, attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", op: "verifier", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

/** « Valider et préparer le contrat »: opens the contract made from the quote (the same one if it already exists). */
async function createContractFrom(number: string, attempt: number): Promise<OperationState> {
  let id: string;
  try {
    const result = await createContractFromQuote(number);
    if (!result.ok) return { status: "error", op: "contrat", code: result.code, message: result.error, attempt };
    id = result.data.contract.id;
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", op: "contrat", code: "reseau", message: NETWORK_ERROR, attempt };
  }
  redirect(contractHref(id, "eleve"));
}
