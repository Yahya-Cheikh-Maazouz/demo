"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import {
  deleteUnavailabilityRule,
  getLessonReplacements,
  replaceLessonResource,
  previewUnavailabilityRule,
  saveUnavailabilityRule,
  setUnavailabilityRuleActive,
} from "@/lib/api/gestion";
import type { ActionResult, ImpactedLesson, UnavailabilityRuleInput } from "@/lib/types";
import type { UnavailabilityActionState, UnavailabilityPreviewState } from "./unavailability-state";

const ID = /^[\w:.-]{1,160}$/;
const NETWORK_ERROR = "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.";

function read(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

/** Light shape check; the API validates every field. */
function isRuleInput(value: unknown): value is UnavailabilityRuleInput {
  if (typeof value !== "object" || value === null) return false;
  const input = value as Partial<UnavailabilityRuleInput>;
  return typeof input.resource === "string" && typeof input.temporality === "string";
}

function parseRule(raw: string): UnavailabilityRuleInput | null {
  if (!raw || raw.length > 8000) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return isRuleInput(value) ? value : null;
  } catch {
    return null;
  }
}

type Failure = Extract<ActionResult<unknown>, { ok: false }> & { impacted?: ImpactedLesson[] };

/** `confirmed`: the ids of the lessons listed to the person, comma-separated (I03). */
function readConfirmation(formData: FormData): { confirm: boolean; confirmedIds?: string[]; defer?: boolean } {
  if (read(formData, "confirm") !== "1") return { confirm: false };
  const ids = read(formData, "confirmed")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => ID.test(id))
    .slice(0, 500);
  return { confirm: true, confirmedIds: ids, defer: read(formData, "resolution") === "later" };
}

/**
 * D03: a right withdrawn while the page was open. The API refused the action (`interdit`): re-render
 * the page so it reads the rights again and hides the controls that no longer apply; the caller keeps
 * the explanation in its state.
 */
function refreshIfRefused(code: string | undefined): void {
  if (code === "interdit") refresh();
}

/**
 * Error state of a refused mutation (refreshes the page when the refusal is a missing right).
 * `confirmed`: the request was a confirmation; asked again, the list changed meanwhile.
 */
function failure(result: Failure, attempt: number, confirmed = false): UnavailabilityActionState {
  refreshIfRefused(result.code);
  return {
    status: "error",
    code: result.code,
    message: result.error,
    fieldErrors: result.fieldErrors,
    impacted: result.impacted,
    listChanged: confirmed && result.code === "confirmation_requise",
    attempt,
  };
}

/**
 * « Récapitulatif » and the lessons to replan, recomputed while the form changes (read; the page is
 * only refreshed when a right was withdrawn, D03).
 */
export async function previewUnavailabilityAction(input: UnavailabilityRuleInput): Promise<UnavailabilityPreviewState> {
  if (!isRuleInput(input)) return { status: "error", code: "invalide", message: "Complétez le formulaire." };
  try {
    const result = await previewUnavailabilityRule(input);
    if (!result.ok) {
      refreshIfRefused(result.code);
      return { status: "error", code: result.code, message: result.error, fieldErrors: result.fieldErrors };
    }
    return { status: "success", preview: result.data };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR };
  }
}

/**
 * « Enregistrer l'indisponibilité » (useActionState). Fields: `rule` (JSON of
 * UnavailabilityRuleInput; with `id`: update), `confirm` ("1" once the impacted lessons were
 * shown) and `confirmed` (their ids, comma-separated). Without confirm and with impacted lessons:
 * code "confirmation_requise" + `impacted`; a confirmation that did not list a lesson the rule
 * now hits gets it again with the new list (`listChanged`).
 */
export async function saveUnavailabilityAction(prev: UnavailabilityActionState, formData: FormData): Promise<UnavailabilityActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const input = parseRule(read(formData, "rule"));
  if (!input) return { status: "error", code: "invalide", message: "Complétez le formulaire.", attempt };
  if (input.id !== undefined && !ID.test(input.id)) return { status: "error", code: "introuvable", message: "Cette règle n'existe plus.", attempt };
  try {
    const confirmation = readConfirmation(formData);
    const result = await saveUnavailabilityRule(input, confirmation);
    if (!result.ok) return failure(result, attempt, confirmation.confirm);
    refresh();
    return { status: "success", message: result.data.message, rule: result.data.rule, displaced: result.data.displaced, attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

/**
 * « Désactiver » / « Réactiver »: fields `ruleId`, `active` ("1" | "0"), `confirm` ("1") and
 * `confirmed` (the ids listed). A reactivation that hits future lessons asks for confirmation like
 * a creation.
 */
export async function setUnavailabilityActiveAction(prev: UnavailabilityActionState, formData: FormData): Promise<UnavailabilityActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const ruleId = read(formData, "ruleId");
  const active = read(formData, "active");
  if (!ID.test(ruleId) || (active !== "1" && active !== "0")) {
    return { status: "error", code: "invalide", message: "Action impossible sur cette règle.", attempt };
  }
  try {
    const confirmation = readConfirmation(formData);
    const result = await setUnavailabilityRuleActive(ruleId, active === "1", confirmation);
    if (!result.ok) return failure(result, attempt, confirmation.confirm);
    refresh();
    return { status: "success", message: result.data.message, rule: result.data.rule, displaced: result.data.displaced, attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

/** « Supprimer la règle » (after a confirmation): field `ruleId`. Lessons already « À replanifier » stay so. */
export async function deleteUnavailabilityAction(prev: UnavailabilityActionState, formData: FormData): Promise<UnavailabilityActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const ruleId = read(formData, "ruleId");
  if (!ID.test(ruleId)) return { status: "error", code: "introuvable", message: "Cette règle n'existe plus.", attempt };
  try {
    const result = await deleteUnavailabilityRule(ruleId);
    if (!result.ok) return failure(result, attempt);
    refresh();
    return { status: "success", message: result.data.message, attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

export async function lessonReplacementsAction(lessonId: string, input: UnavailabilityRuleInput) {
  if (!ID.test(lessonId) || !isRuleInput(input)) return { ok: false as const, error: "Ce rendez-vous est invalide." };
  try {
    return await getLessonReplacements(lessonId, input);
  } catch (error) {
    unstable_rethrow(error);
    return { ok: false as const, error: NETWORK_ERROR };
  }
}

export async function replaceLessonResourceAction(lessonId: string, input: UnavailabilityRuleInput, optionId: string) {
  if (!ID.test(lessonId) || !isRuleInput(input) || typeof optionId !== "string" || optionId.length > 330) {
    return { ok: false as const, error: "Ce remplacement est invalide." };
  }
  try {
    const result = await replaceLessonResource(lessonId, input, optionId);
    if (result.ok) refresh();
    return result.ok ? { ok: true as const } : { ok: false as const, error: result.error };
  } catch (error) {
    unstable_rethrow(error);
    return { ok: false as const, error: NETWORK_ERROR };
  }
}
