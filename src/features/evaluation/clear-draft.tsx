"use client";

import { useEffect } from "react";
import { clearDraft } from "./draft-store";

/**
 * Rendered with the locked result: removes the questionnaire draft from this browser. When there
 * was one, the student has just submitted: the focus goes to the result's title (the questionnaire
 * it replaces is gone).
 */
export function ClearEvaluationDraft({ storageKey, focusId }: { storageKey: string; focusId: string }) {
  useEffect(() => {
    if (clearDraft(storageKey)) document.getElementById(focusId)?.focus();
  }, [storageKey, focusId]);
  return null;
}
