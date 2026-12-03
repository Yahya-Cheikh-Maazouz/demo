"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import {
  addRdvPermisPlace,
  assignRdvPermisInstructor,
  assignRdvPermisStudent,
  clearRdvPermisBasket,
  removeRdvPermisPlace,
  saveRdvPermisCcEmails,
  setRdvPermisFavourite,
  setRdvPermisNotify,
  testRdvPermisConnector,
  validateRdvPermisPlaces,
} from "@/lib/api/rdvpermis";
import { formatDateLong, formatTime } from "@/lib/format";
import type { ActionResult } from "@/lib/types";
import { NETWORK_ERROR, type RdvPermisActionState } from "./action-state";

// Ids are opaque to the UI: only check they look like ids before calling the API.
const ID = /^[\w-]{1,80}$/;
const SLOT_ID = /^[\w-]{1,120}$/;

function read(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

const invalid = (attempt: number): RdvPermisActionState => ({
  status: "error",
  code: "invalide",
  message: "Cette action est introuvable. Rechargez la page.",
  attempt,
});

function failure(result: Extract<ActionResult<unknown>, { ok: false }>, attempt: number): RdvPermisActionState {
  return { status: "error", code: result.code, message: result.error, fieldErrors: result.fieldErrors, attempt };
}

/** « le mardi 15 décembre à 08:30 » */
const when = (iso: string) => `le ${formatDateLong(iso).toLowerCase()} à ${formatTime(iso)}`;
const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

/**
 * « Réserver »: everything the slots and the basket do. `intent`: "ajouter" (slotId), "retirer"
 * (placeId), "eleve" (placeId, studentId; empty clears), "moniteur" (instructorId; empty clears),
 * "vider", "valider".
 */
export async function reserveAction(prev: RdvPermisActionState, formData: FormData): Promise<RdvPermisActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const intent = read(formData, "intent");
  try {
    switch (intent) {
      case "ajouter": {
        const slotId = read(formData, "slotId");
        if (!SLOT_ID.test(slotId)) return invalid(attempt);
        const result = await addRdvPermisPlace(slotId);
        if (!result.ok) return failure(result, attempt);
        refresh();
        const { place, count } = result.data;
        return { status: "success", message: `Place ajoutée ${when(place.start)}, ${place.centre.name} (${count} sur 12).`, attempt };
      }
      case "retirer": {
        const placeId = read(formData, "placeId");
        if (!ID.test(placeId)) return invalid(attempt);
        const result = await removeRdvPermisPlace(placeId);
        if (!result.ok) return failure(result, attempt);
        refresh();
        return { status: "success", message: `Place du ${formatDateLong(result.data.place.start).toLowerCase()} à ${formatTime(result.data.place.start)} retirée du panier.`, attempt };
      }
      case "eleve": {
        const placeId = read(formData, "placeId");
        const studentId = read(formData, "studentId");
        if (!ID.test(placeId) || (studentId !== "" && !ID.test(studentId))) return invalid(attempt);
        const result = await assignRdvPermisStudent(placeId, studentId || null);
        if (!result.ok) return failure(result, attempt);
        refresh();
        const name = result.data.studentName;
        return { status: "success", message: name ? `Place attribuée à ${name}.` : "Élève retiré de la place.", attempt };
      }
      case "moniteur": {
        const instructorId = read(formData, "instructorId");
        if (instructorId !== "" && !ID.test(instructorId)) return invalid(attempt);
        const result = await assignRdvPermisInstructor(instructorId || null);
        if (!result.ok) return failure(result, attempt);
        refresh();
        const name = result.data.instructorName;
        return { status: "success", message: name ? `Les candidats seront accompagnés par ${name}.` : "Moniteur retiré du panier.", attempt };
      }
      case "vider": {
        const result = await clearRdvPermisBasket();
        if (!result.ok) return failure(result, attempt);
        refresh();
        const { removed } = result.data;
        return { status: "success", message: removed > 0 ? `Panier vidé : ${plural(removed, "place")} ${removed > 1 ? "retirées" : "retirée"}.` : "Le panier était déjà vide.", attempt };
      }
      case "valider": {
        const result = await validateRdvPermisPlaces();
        if (!result.ok) return failure(result, attempt);
        refresh();
        const { validated, failed, results } = result.data;
        const done = validated > 0 ? `${plural(validated, "place")} ${validated > 1 ? "validées" : "validée"} : brouillon d'examen et RDV « Examen » sur le planning pour chaque élève.` : "";
        const left = failed > 0 ? ` ${plural(failed, "place")} ${failed > 1 ? "restent" : "reste"} dans le panier : voir le motif ci-dessous.` : "";
        return {
          status: validated > 0 ? "success" : "error",
          code: validated > 0 ? undefined : "refus",
          message: (done + left).trim() || "Aucune place n'a pu être validée.",
          results,
          attempt,
        };
      }
      default:
        return invalid(attempt);
    }
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

/**
 * Preferences of « Réserver ». `intent`: "favori" (centreId, favourite "1" | "0"), "avertir"
 * (notify "1" | "0"), "copies" (emails).
 */
export async function preferencesAction(prev: RdvPermisActionState, formData: FormData): Promise<RdvPermisActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const intent = read(formData, "intent");
  try {
    if (intent === "favori") {
      const centreId = read(formData, "centreId");
      const favourite = read(formData, "favourite") === "1";
      if (!ID.test(centreId)) return invalid(attempt);
      const result = await setRdvPermisFavourite(centreId, favourite);
      if (!result.ok) return failure(result, attempt);
      refresh();
      const name = result.data.centre.name;
      return { status: "success", message: favourite ? `${name} ajouté aux favoris.` : `${name} retiré des favoris.`, attempt };
    }
    if (intent === "avertir") {
      const notify = read(formData, "notify") === "1";
      const result = await setRdvPermisNotify(notify);
      if (!result.ok) return failure(result, attempt);
      refresh();
      return {
        status: "success",
        message: notify ? "Alerte activée pour vos centres favoris (aucune alerte n'est envoyée en démonstration)." : "Alerte désactivée.",
        attempt,
      };
    }
    if (intent === "copies") {
      const result = await saveRdvPermisCcEmails(read(formData, "emails"));
      if (!result.ok) return failure(result, attempt);
      refresh();
      const n = result.data.emails.length;
      return { status: "success", message: n > 0 ? `${plural(n, "adresse")} en copie enregistrée${n > 1 ? "s" : ""}.` : "Plus aucune adresse en copie.", attempt };
    }
    return invalid(attempt);
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

/** « Tester le connecteur »: demo answer, nothing is transmitted. */
export async function testConnectorAction(prev: RdvPermisActionState): Promise<RdvPermisActionState> {
  const attempt = (prev.attempt ?? 0) + 1;
  try {
    const result = await testRdvPermisConnector();
    if (!result.ok) return failure(result, attempt);
    refresh();
    return {
      status: "success",
      message: `Connecteur de démonstration joignable (test à ${formatTime(result.data.testedAt)}). L'accès éditeur RdvPermis reste en attente : aucune donnée n'a été transmise.`,
      attempt,
    };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}
