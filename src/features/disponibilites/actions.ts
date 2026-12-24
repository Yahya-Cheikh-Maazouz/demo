"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { getStudentProfile, updateAvailabilities } from "@/lib/api/eleve";
import type { Availability } from "@/lib/types";
import type { SaveResult } from "./week-saver";

/** The arguments come from the browser: only the three texts of each range are kept, checked by the API. */
function readWeek(value: unknown): Availability[] | null {
  if (!Array.isArray(value)) return null;
  const week = value.map((r) => ({ day: r?.day, from: r?.from, to: r?.to }));
  return week.every((r) => [r.day, r.from, r.to].every((x) => typeof x === "string")) ? week : null;
}

/** Saves the signed-in student's whole usual week. `replaces`: the last week this page knows is recorded. */
export async function saveWeekAction(week: Availability[], replaces: Availability[]): Promise<SaveResult> {
  const next = readWeek(week);
  const previous = readWeek(replaces);
  if (!next || !previous) return { ok: false, message: "Ces disponibilités ne sont pas valides." };
  try {
    const result = await updateAvailabilities(next, previous);
    if (!result.ok) {
      const recorded = result.code === "modifie" ? (await getStudentProfile()).availabilities : undefined;
      return { ok: false, message: result.error, recorded };
    }
  } catch (error) {
    unstable_rethrow(error);
    return { ok: false, message: "Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez." };
  }
  refresh();
  return { ok: true };
}
