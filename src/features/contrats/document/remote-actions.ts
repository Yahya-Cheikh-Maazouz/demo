"use server";

// Remote signature of a training contract (or of its avenant) or of a quote (hidden field quote=1), from the student space and from the
// parent space (C9): « Recevoir le code par SMS », then the drawing, « Lu et approuvé » and the
// code (mock: 123456). The API checks who signs: the student for themself, the parent only as the
// legal guardian of a child linked to their account; the server gives the time. Each space has
// its own actions: the session decides, never a field of the form.

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { requestContractSignatureCode, requestQuoteSignatureCode, signMyContract, signMyQuote } from "@/lib/api/eleve";
import { requestChildContractSignatureCode, requestChildQuoteSignatureCode, signChildContract, signChildQuote } from "@/lib/api/parent";
import type { ActionResult, ClientBillingDocument, ContractRemoteSignatureInput, FieldSignature } from "@/lib/types";
import type { ContractActionState } from "../action-state";

const NETWORK_ERROR = "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.";
const ID = /^[\w-]{1,80}$/;

function read(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

type Target = { id: string; amendmentId: string | null; childId: string; quote: boolean };

function targetOf(formData: FormData): Target | null {
  const id = read(formData, "contractId");
  const amendmentId = read(formData, "amendmentId") || null;
  const childId = read(formData, "childId");
  if (!ID.test(id) || (amendmentId !== null && !ID.test(amendmentId)) || (childId !== "" && !ID.test(childId))) return null;
  return { id, amendmentId, childId, quote: read(formData, "quote") === "1" };
}

const LOST: ContractActionState = { status: "error", code: "introuvable", message: "Document introuvable. Rechargez la page." };

/** The drawing posted by the pad: { format: "strokes", strokes } (the API checks the points). */
function readDrawing(raw: string): Extract<FieldSignature, { format: "strokes" }> | null {
  try {
    const value = JSON.parse(raw) as { format?: unknown; strokes?: unknown };
    if (value?.format !== "strokes" || !Array.isArray(value.strokes)) return null;
    return { format: "strokes", strokes: value.strokes as Array<Array<[number, number]>> };
  } catch {
    return null;
  }
}

/** The API's refusal, with its field: the code, the drawing or the « Lu et approuvé » box. */
function failure(result: Extract<ActionResult<unknown>, { ok: false }>, attempt: number): ContractActionState {
  const field =
    result.code === "code_requis" || result.code === "code_invalide" || result.code === "code_bloque"
      ? "code"
      : result.code === "signature_invalide"
        ? "signature"
        : result.code === "acquittement"
          ? "acknowledged"
          : null;
  return { status: "error", code: result.code, message: result.error, fieldErrors: field ? { [field]: result.error } : result.fieldErrors, attempt };
}

async function requestCode(
  prev: ContractActionState,
  formData: FormData,
  call: (target: Target) => Promise<ActionResult<{ sentTo: string; sentAt: string }>>,
): Promise<ContractActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const target = targetOf(formData);
  if (!target) return { ...LOST, attempt };
  try {
    const result = await call(target);
    if (!result.ok) return failure(result, attempt);
    refresh();
    return { status: "success", message: `Code envoyé par SMS au ${result.data.sentTo}.`, attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

async function sign(
  prev: ContractActionState,
  formData: FormData,
  call: (target: Target, input: ContractRemoteSignatureInput) => Promise<ActionResult<{ sealed: boolean } | { document: ClientBillingDocument }>>,
): Promise<ContractActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const target = targetOf(formData);
  if (!target) return { ...LOST, attempt };
  const fieldErrors: Record<string, string> = {};
  const drawing = readDrawing(read(formData, "signature"));
  if (!drawing || drawing.strokes.length === 0) fieldErrors.signature = "Tracez votre signature dans le cadre.";
  if (read(formData, "acknowledged") !== "1") fieldErrors.acknowledged = `Cochez « ${target.quote ? "Bon pour accord" : "Lu et approuvé"} » pour confirmer avoir lu le document.`;
  const code = read(formData, "code").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) fieldErrors.code = "Saisissez les 6 chiffres du code reçu par SMS.";
  if (Object.keys(fieldErrors).length > 0) {
    return { status: "error", code: "invalide", message: "Vérifiez les champs signalés.", fieldErrors, attempt };
  }
  try {
    const result = await call(target, {
      signature: drawing!,
      acknowledged: true,
      code,
      device: read(formData, "device").slice(0, 80) || undefined,
      version: read(formData, "version") || undefined,
    });
    if (!result.ok) return failure(result, attempt);
    refresh();
    return {
      status: "success",
      message: !("sealed" in result.data)
        ? result.data.document.status === "signe"
          ? "Devis signé et scellé. Votre auto-école le voit dans son espace."
          : "Signature enregistrée. Le devis sera scellé à la dernière signature."
        : result.data.sealed
          ? "Signature enregistrée : c'était la dernière, le document est signé et verrouillé."
          : "Signature enregistrée et horodatée. Le document sera scellé à la dernière signature.",
      attempt,
    };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

/** Student space: « Recevoir le code par SMS ». */
export async function requestStudentCodeAction(prev: ContractActionState, formData: FormData): Promise<ContractActionState> {
  return requestCode(prev, formData, (t) => (t.quote ? requestQuoteSignatureCode(t.id) : requestContractSignatureCode(t.id, t.amendmentId)));
}

/** Student space: signs their contract (or avenant). */
export async function signAsStudentAction(prev: ContractActionState, formData: FormData): Promise<ContractActionState> {
  return sign(prev, formData, (t, input) => (t.quote ? signMyQuote(t.id, input) : signMyContract(t.id, input, t.amendmentId)));
}

/** Parent space: « Recevoir le code par SMS », as the legal guardian of the child. */
export async function requestGuardianCodeAction(prev: ContractActionState, formData: FormData): Promise<ContractActionState> {
  return requestCode(prev, formData, (t) =>
    t.quote
      ? requestChildQuoteSignatureCode(t.childId, t.id)
      : t.childId
        ? requestChildContractSignatureCode(t.childId, t.id, t.amendmentId)
        : Promise.resolve({ ok: false as const, code: "introuvable", error: "Élève introuvable. Rechargez la page." }),
  );
}

/** Parent space: signs the child's contract (or avenant) as legal guardian. */
export async function signAsGuardianAction(prev: ContractActionState, formData: FormData): Promise<ContractActionState> {
  return sign(prev, formData, (t, input) =>
    t.quote
      ? signChildQuote(t.childId, t.id, input)
      : t.childId
        ? signChildContract(t.childId, t.id, input, t.amendmentId)
        : Promise.resolve({ ok: false as const, code: "introuvable", error: "Élève introuvable. Rechargez la page." }),
  );
}
