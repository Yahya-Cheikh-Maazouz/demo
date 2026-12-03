"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { saveMeetingPlaces, saveRolePermissions } from "@/lib/api/gestion";
import { CONFIGURABLE_PLANNING_PERMISSIONS } from "@/lib/permissions";
import type { MeetingPlaceInput, Permission } from "@/lib/types";
import type { MeetingPlacesState, RolePermissionsState } from "./permissions-state";

const NETWORK_ERROR = "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez.";
const ID = /^[\w:.-]{1,160}$/;

function read(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

/**
 * D03: a right withdrawn while the page was open. The API refused the action (`interdit`): re-render
 * the page so it reads the rights again and hides the sections that no longer apply; the caller
 * keeps the explanation in its state.
 */
function refreshIfRefused(code: string | undefined): void {
  if (code === "interdit") refresh();
}

/** The ticked boxes of one role column: every `name` value that is a planning right. */
function rights(formData: FormData, name: string): Permission[] | null {
  const values = formData.getAll(name).filter((v): v is string => typeof v === "string");
  const keys = CONFIGURABLE_PLANNING_PERMISSIONS as readonly string[];
  if (values.some((v) => !keys.includes(v))) return null;
  return [...new Set(values)] as Permission[];
}

/**
 * « Enregistrer » the planning rights matrix. Fields: one checkbox per granted right, named
 * `gerant` and `assistante`, valued with the permission key (e.g. name="assistante"
 * value="planning.supprimer"). Unticked rights are removed from the role. Needs "equipe.gerer".
 */
export async function saveRolePermissionsAction(prev: RolePermissionsState, formData: FormData): Promise<RolePermissionsState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const gerant = rights(formData, "gerant");
  const assistante = rights(formData, "assistante");
  if (!gerant || !assistante) {
    return { status: "error", code: "invalide", message: "Le formulaire contient un droit inconnu. Rechargez la page.", fieldErrors: { form: "Droit inconnu." }, attempt };
  }
  try {
    const result = await saveRolePermissions({ gerant, assistante });
    if (!result.ok) {
      refreshIfRefused(result.code);
      return { status: "error", code: result.code, message: result.error, fieldErrors: result.fieldErrors, attempt };
    }
    refresh();
    return { status: "success", message: result.data.message, matrix: result.data.matrix, attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}

function parsePlaces(raw: string): MeetingPlaceInput[] | null {
  if (!raw || raw.length > 20000) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return null;
    const places: MeetingPlaceInput[] = [];
    for (const item of value) {
      if (typeof item !== "object" || item === null) return null;
      const place = item as Record<string, unknown>;
      if (typeof place.label !== "string") return null;
      if (place.id !== undefined && (typeof place.id !== "string" || !ID.test(place.id))) return null;
      places.push({
        ...(typeof place.id === "string" ? { id: place.id } : {}),
        label: place.label,
        address: typeof place.address === "string" && place.address.trim() ? place.address : null,
        office: typeof place.office === "string" && place.office ? place.office : null,
      });
    }
    return places;
  } catch {
    return null;
  }
}

/**
 * « Enregistrer » the meeting places (Réglages → Lieux de rendez-vous). Field `places`: JSON of
 * MeetingPlaceInput[] (the whole list; no `id`: new; a missing one is removed). The agencies are
 * always offered and are not part of the list. Needs "regles.gerer".
 */
export async function saveMeetingPlacesAction(prev: MeetingPlacesState, formData: FormData): Promise<MeetingPlacesState> {
  const attempt = (prev.attempt ?? 0) + 1;
  const places = parsePlaces(read(formData, "places"));
  if (!places) return { status: "error", code: "invalide", message: "La liste des lieux n'a pas pu être lue. Rechargez la page.", attempt };
  try {
    const result = await saveMeetingPlaces(places);
    if (!result.ok) {
      refreshIfRefused(result.code);
      return { status: "error", code: result.code, message: result.error, fieldErrors: result.fieldErrors, attempt };
    }
    refresh();
    return { status: "success", message: result.data.message, places: result.data.places, attempt };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", code: "reseau", message: NETWORK_ERROR, attempt };
  }
}
