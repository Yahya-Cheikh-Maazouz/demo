"use server";

import { refresh } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { applyBillingOperation, createBillingDocument, issueDepositInvoice, type BillingOperation } from "@/lib/api/gestion";
import { createContractFromQuote } from "@/lib/api/contrats";
import { parseEuros, QUOTE_VALIDITY_ERROR, QUOTE_VALIDITY_MIN_DAYS } from "@/lib/billing-amounts";
import { formatCurrency } from "@/lib/format";
import type { BillingClientKind, PaymentMethod, QuoteLicence } from "@/lib/types";
import { contractHref } from "@/features/contrats/meta";
import { readLines } from "../lines-form-data";
import type { DocumentFormState, OperationState } from "./action-state";
import { DOCUMENT_NUMBER_PATTERN, staffDocumentHref } from "./meta";

const NETWORK_ERROR = "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.";
const REF_ID = /^[\w-]{1,64}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const CLIENT_KINDS: BillingClientKind[] = ["eleve", "prospect", "manuel"];
const METHODS: PaymentMethod[] = ["especes", "cheque", "carte", "virement", "klarna"];

function read(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

/** New quote (draft or "à signer") or new invoice; opens the document once created. */
export async function createDocumentAction(prev: DocumentFormState, formData: FormData): Promise<DocumentFormState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const kind = read(formData, "kind");
  if (kind !== "devis" && kind !== "facture") {
    return { status: "error", code: "invalide", message: "Type de document inconnu. Rechargez la page.", attempt };
  }
  const clientKind = read(formData, "clientKind") as BillingClientKind;
  const refId = read(formData, "clientRef");
  const issuedOn = read(formData, "issuedOn");
  const validity = read(formData, "validityDays");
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
  if (kind === "devis" && (!/^\d{1,3}$/.test(validity) || Number(validity) < QUOTE_VALIDITY_MIN_DAYS)) fieldErrors.validityDays = QUOTE_VALIDITY_ERROR;
  if (Object.keys(fieldErrors).length > 0) {
    return { status: "error", code: "champs", message: "Vérifiez les champs signalés.", fieldErrors, attempt };
  }

  let number: string;
  try {
    const result = await createBillingDocument({
      kind,
      client: {
        kind: clientKind,
        refId: clientKind === "manuel" ? null : refId,
        name: read(formData, "clientName"),
        address: read(formData, "clientAddress"),
        email: read(formData, "clientEmail") || null,
        phone: read(formData, "clientPhone") || null,
        birthDate: read(formData, "clientBirthDate") || null,
        licence: (read(formData, "clientLicence") || null) as QuoteLicence | null,
      },
      issuedOn,
      title: read(formData, "title"),
      lines,
      validityDays: kind === "devis" ? Number(validity) : null,
      note: read(formData, "note") || null,
      draft: kind === "devis" && read(formData, "intent") === "brouillon",
      // « Préparer le devis »: the API links the quote to the student's signed evaluation.
      fromEvaluation: kind === "devis" && read(formData, "source") === "evaluation",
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

const OPERATIONS = ["envoyer", "finaliser", "signer", "refuser", "facturer", "payer", "remettre", "annuler", "contrat"] as const;
type Op = (typeof OPERATIONS)[number];

/**
 * Send, sign, refuse, make the contract (opens it), convert into an invoice (opens it), record a payment, take a cheque to the bank, cancel by a credit note
 * (opens the credit note: from the list, the cancelled invoice leaves the default view).
 */
export async function documentOperationAction(prev: OperationState, formData: FormData): Promise<OperationState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const number = read(formData, "number");
  const op = read(formData, "op") as Op;
  if (!DOCUMENT_NUMBER_PATTERN.test(number) || !OPERATIONS.includes(op)) {
    return { status: "error", op, code: "invalide", message: "Action impossible sur ce document. Rechargez la page.", attempt };
  }

  if (op === "contrat") return createContractFrom(number, attempt);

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
  } else {
    operation = { op };
  }

  let created: string | null = null;
  try {
    const result = await applyBillingOperation(number, operation);
    if (!result.ok) {
      const fieldErrors = result.fieldErrors as OperationState["fieldErrors"];
      return { status: "error", op, code: result.code === "invalide" ? "champs" : result.code, message: result.error, fieldErrors, attempt };
    }
    const doc = result.data.document;
    // A new document was issued (the invoice of a quote, the credit note of a cancelled
    // invoice): open it, like a created quote or invoice.
    if (op === "facturer" || op === "annuler") {
      created = doc.number;
    } else {
      refresh();
      const kind = number.startsWith("D") ? "devis" : "facture";
      const messages: Record<Exclude<Op, "facturer" | "annuler" | "contrat">, string> = {
        envoyer:
          doc.status === "a_signer"
            ? `Devis ${number} déposé pour signature : l'élève le signe en ligne depuis son espace (pour un mineur, son représentant légal depuis l'espace parent).`
            : kind === "devis"
              ? `Devis ${number} renvoyé : l'élève le retrouve dans son espace.`
              : `Facture ${number} envoyée : ${doc.client.name} la retrouve dans son espace.`,
        finaliser: `Devis ${number} finalisé : il est prêt à être signé.`,
        signer: `Devis ${number} marqué comme signé. Vous pouvez maintenant le transformer en facture.`,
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
  redirect(`${staffDocumentHref(created)}?cree=1`);
}

/** « Créer un contrat »: opens the contract made from the quote (the same one if it already exists). */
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
