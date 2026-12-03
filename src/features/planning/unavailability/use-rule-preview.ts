"use client";

import { useEffect, useState } from "react";
import type { UnavailabilityRuleInput } from "@/lib/types";
import { previewUnavailabilityAction } from "./actions";
import type { UnavailabilityPreviewState } from "./unavailability-state";

/** Delay between the last change and the preview request. */
const DEBOUNCE_MS = 350;

type Answer = { key: string; result: UnavailabilityPreviewState };

/**
 * « Récapitulatif » of the unavailability form: asks previewUnavailabilityAction (a read, nothing
 * is written) for the summary sentence and the lessons the rule would displace, 350 ms after the
 * last change. Keeps the last answer while the next one runs so the box does not flicker. A null
 * input (form incomplete, or dialog closed) asks nothing.
 */
export function useRulePreview(input: UnavailabilityRuleInput | null) {
  const key = input ? JSON.stringify(input) : null;
  const [answer, setAnswer] = useState<Answer | null>(null);

  useEffect(() => {
    if (!key) return;
    const request = JSON.parse(key) as UnavailabilityRuleInput;
    let cancelled = false;
    const timer = setTimeout(async () => {
      let result: UnavailabilityPreviewState;
      try {
        result = await previewUnavailabilityAction(request);
      } catch {
        result = { status: "error", code: "reseau", message: "Le récapitulatif n'a pas pu être calculé. Vérifiez votre connexion." };
      }
      if (!cancelled) setAnswer({ key, result });
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key]);

  return {
    /** The last answer (possibly for a previous version of the form while `current` is false). */
    result: key ? (answer?.result ?? null) : null,
    /** The answer matches the form as it is now. */
    current: key !== null && answer?.key === key,
  };
}
