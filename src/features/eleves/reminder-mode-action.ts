"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { defaultReminderRules } from "@/lib/student-reminders";
import { getRules, updateRules } from "@/lib/api/gestion";
import type { ReminderModeActionState } from "./reminder-mode-state";

export async function setReminderModeAction(
  _previous: ReminderModeActionState,
  formData: FormData,
): Promise<ReminderModeActionState> {
  const value = formData.get("enabled");
  if (value !== "true" && value !== "false") {
    return { status: "error", message: "Le mode de relance demandé est invalide." };
  }

  const enabled = value === "true";
  try {
    const current = await getRules();
    const result = await updateRules({
      ...current,
      reminders: {
        ...(current.reminders ?? defaultReminderRules()),
        enabled,
      },
    });
    if (!result.ok) return { status: "error", message: result.error };
    refresh();
    return {
      status: "success",
      message: enabled
        ? "Mode automatique activé."
        : "Mode manuel activé.",
    };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", message: "Le réglage n’a pas pu être enregistré. Réessayez." };
  }
}
