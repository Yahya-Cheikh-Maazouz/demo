"use server";

// Server Actions of the avenant screen (C10): propose / save a draft avenant, send it to
// signature, bring it back to draft, abandon it. The face-to-face signatures and the remote
// requests reuse the contract's actions with the avenant's id (../actions.ts). Every call goes
// through @/lib/api/contrats, which checks the rights and the subscription again.

import { refresh } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import {
  cancelContractAmendment,
  createContractAmendment,
  revertContractAmendment,
  saveContractAmendment,
  submitContractAmendment,
} from "@/lib/api/contrats";
import { parseEuros, parseQuantity } from "@/lib/billing-amounts";
import { CONTRACT_PAYMENT_METHODS, CONTRACT_SPLITS, FOLLOW_UPS } from "@/lib/contract-rules";
import type {
  ContractAmendmentInput,
  ContractAmendmentKind,
  ContractFollowUp,
  ContractLineInput,
  ContractPaymentMethod,
  ContractSplit,
  LineUnit,
} from "@/lib/types";
import type { ContractActionState } from "../action-state";
import { CONTRACT_ID_PATTERN } from "../meta";
import { amendmentHref } from "./meta";

const NETWORK_ERROR = "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.";
const KINDS: ContractAmendmentKind[] = ["ajout_heures", "echeancier", "lignes_libres"];

function read(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

const asText = (value: unknown) => (typeof value === "string" ? value : typeof value === "number" ? String(value) : "");

type Ids = { id: string; amendmentId: string | null };

function idsOf(formData: FormData): Ids | null {
  const id = read(formData, "contractId");
  const amendmentId = read(formData, "amendmentId") || null;
  if (!CONTRACT_ID_PATTERN.test(id) || (amendmentId !== null && !CONTRACT_ID_PATTERN.test(amendmentId))) return null;
  return { id, amendmentId };
}

const LOST = { status: "error" as const, code: "introuvable", message: "Avenant introuvable. Rechargez la page." };

type Payload = {
  kind?: unknown;
  reason?: unknown;
  hours?: unknown;
  lines?: unknown;
  payment?: { split?: unknown; method?: unknown; followUp?: unknown };
};

/** The form's JSON, read field by field: what cannot be read becomes a field error. */
function inputOf(raw: string): { input: ContractAmendmentInput } | { fieldErrors: Record<string, string> } {
  let payload: Payload;
  try {
    payload = JSON.parse(raw || "{}") as Payload;
  } catch {
    return { fieldErrors: { kind: "Formulaire illisible. Rechargez la page." } };
  }
  const fieldErrors: Record<string, string> = {};
  const kind = asText(payload.kind) as ContractAmendmentKind;
  if (!KINDS.includes(kind)) fieldErrors.kind = "Choisissez le type d'avenant.";
  const input: ContractAmendmentInput = { kind, reason: asText(payload.reason).trim() };
  if (kind === "ajout_heures") {
    const hours = parseQuantity(asText(payload.hours));
    if (hours === null || hours <= 0) fieldErrors.hours = "Nombre d'heures, par exemple 5 ou 2,5.";
    else input.hours = hours;
  }
  if (kind === "lignes_libres") {
    const raw = Array.isArray(payload.lines) ? (payload.lines as Array<Record<string, unknown>>).slice(0, 20) : [];
    input.lines = raw.map((line, i): ContractLineInput => {
      const quantity = parseQuantity(asText(line.quantity));
      const unitPriceHt = parseEuros(asText(line.unitPriceHt));
      if (quantity === null || quantity <= 0) fieldErrors[`lines.${i}.quantity`] = "Quantité positive, par exemple 1 ou 2.";
      if (unitPriceHt === null || unitPriceHt < 0) fieldErrors[`lines.${i}.unitPriceHt`] = "Prix HT en euros, par exemple 45,00.";
      return {
        label: asText(line.label).trim(),
        quantity: quantity ?? 0,
        unit: asText(line.unit) as LineUnit,
        unitPriceHt: unitPriceHt ?? 0,
        vatRate: Number(asText(line.vatRate)),
        driving: line.driving === true,
      };
    });
    if (raw.length === 0) fieldErrors.lines = "Ajoutez au moins une prestation.";
  }
  const split = Number(asText(payload.payment?.split)) as ContractSplit;
  const method = asText(payload.payment?.method) as ContractPaymentMethod;
  const followUp = asText(payload.payment?.followUp) as ContractFollowUp;
  if (!CONTRACT_SPLITS.includes(split)) fieldErrors["payment.split"] = "Choisissez le fractionnement : comptant, 2×, 3× ou 4×.";
  if (!CONTRACT_PAYMENT_METHODS.includes(method)) fieldErrors["payment.method"] = "Choisissez le moyen de paiement.";
  if (!FOLLOW_UPS.includes(followUp)) fieldErrors["payment.followUp"] = "Choisissez la règle de suivi.";
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };
  // No instalments: the API computes the schedule (at the signature, then J+30, J+60, J+90).
  input.payment = { split, method, followUp };
  return { input };
}

/**
 * « Enregistrer le brouillon » / « Passer à la signature » (intent=signer): proposes the avenant
 * (then opens it, ?avenant=) or saves its draft; with intent=signer it is then sent to signature.
 */
export async function saveAmendmentAction(prev: ContractActionState, formData: FormData): Promise<ContractActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const ids = idsOf(formData);
  if (!ids) return { ...LOST, attempt };
  const parsed = inputOf(read(formData, "payload"));
  if ("fieldErrors" in parsed) {
    return { status: "error", code: "invalide", message: "Vérifiez les champs signalés.", fieldErrors: parsed.fieldErrors, attempt };
  }
  const toSignature = read(formData, "intent") === "signer";
  let amendmentId = ids.amendmentId;
  try {
    if (amendmentId) {
      const saved = await saveContractAmendment(ids.id, amendmentId, parsed.input);
      if (!saved.ok) return { status: "error", code: saved.code, message: saved.error, fieldErrors: saved.fieldErrors, attempt };
    } else {
      const created = await createContractAmendment(ids.id, parsed.input);
      if (!created.ok) return { status: "error", code: created.code, message: created.error, fieldErrors: created.fieldErrors, attempt };
      amendmentId = created.data.amendmentId;
    }
    if (toSignature) {
      const submitted = await submitContractAmendment(ids.id, amendmentId);
      if (!submitted.ok) {
        if (!ids.amendmentId) redirect(amendmentHref(ids.id, amendmentId));
        return { status: "error", code: submitted.code, message: `Brouillon enregistré, mais pas encore à signer : ${submitted.error}`, attempt };
      }
    }
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
  if (!ids.amendmentId) redirect(amendmentHref(ids.id, amendmentId));
  refresh();
  return { status: "success", message: toSignature ? "Avenant figé : les signatures sont ouvertes." : "Brouillon de l'avenant enregistré.", attempt };
}

async function run(
  prev: ContractActionState,
  formData: FormData,
  call: (id: string, amendmentId: string) => Promise<{ ok: true } | { ok: false; code: string; error: string; fieldErrors?: Record<string, string> }>,
  success: string,
): Promise<ContractActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const ids = idsOf(formData);
  if (!ids || !ids.amendmentId) return { ...LOST, attempt };
  try {
    const result = await call(ids.id, ids.amendmentId);
    if (!result.ok) return { status: "error", code: result.code, message: result.error, fieldErrors: result.fieldErrors, attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
  refresh();
  return { status: "success", message: success, attempt };
}

/** « Passer à la signature »: the avenant is frozen, its signers are the contract's. */
export async function submitAmendmentAction(prev: ContractActionState, formData: FormData): Promise<ContractActionState> {
  return run(prev, formData, (id, amendmentId) => submitContractAmendment(id, amendmentId), "Avenant figé : les signatures sont ouvertes.");
}

/** « Revenir au brouillon »: the signatures already given are cleared. */
export async function revertAmendmentAction(prev: ContractActionState, formData: FormData): Promise<ContractActionState> {
  return run(prev, formData, (id, amendmentId) => revertContractAmendment(id, amendmentId), "L'avenant est revenu au brouillon.");
}

/** « Abandonner l'avenant » (draft or to sign), with a reason kept in the contract's journal. */
export async function cancelAmendmentAction(prev: ContractActionState, formData: FormData): Promise<ContractActionState> {
  const reason = read(formData, "reason");
  if (reason.length < 3) {
    return { status: "error", code: "invalide", message: "Indiquez le motif.", fieldErrors: { reason: "Indiquez le motif (3 caractères au moins)." }, attempt: (prev.attempt ?? 0) + 1 };
  }
  return run(prev, formData, (id, amendmentId) => cancelContractAmendment(id, amendmentId, reason), "Avenant abandonné : il reste au journal du contrat.");
}
