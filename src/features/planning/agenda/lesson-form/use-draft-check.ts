"use client";

import { useEffect, useState } from "react";
import type { LessonDraft } from "@/lib/types";
import { checkLessonDraftAction } from "../actions";
import type { LessonDraftCheckState } from "../agenda-state";

/** Delay between the last change and the availability check. */
const DEBOUNCE_MS = 300;

type Answer = { key: string; result: LessonDraftCheckState };

/**
 * Live availability check of the booking form (R04–R05): calls checkLessonDraftAction (a read,
 * nothing is written) 300 ms after the last change, and keeps the last answer while the next one
 * runs, so the feedback does not flicker. `nonce` forces a new check (after a server refusal).
 * A null draft (form incomplete or dialog closed) checks nothing.
 */
export function useDraftCheck(draft: LessonDraft | null, lessonId: string | undefined, nonce: number) {
  const key = draft ? JSON.stringify({ draft, lessonId: lessonId ?? null, nonce }) : null;
  const [answer, setAnswer] = useState<Answer | null>(null);

  useEffect(() => {
    if (!key) return;
    // Parsed back from the key: the effect depends on the content, not on a new object each render.
    const request = JSON.parse(key) as { draft: LessonDraft; lessonId: string | null };
    let cancelled = false;
    const timer = setTimeout(async () => {
      let result: LessonDraftCheckState;
      try {
        result = await checkLessonDraftAction(request.draft, request.lessonId ?? undefined);
      } catch {
        result = { status: "error", code: "reseau", message: "La vérification des disponibilités n'a pas abouti. Vérifiez votre connexion." };
      }
      if (!cancelled) setAnswer({ key, result });
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key]);

  return {
    /** The last answer (possibly for a previous version of the draft). */
    result: key ? (answer?.result ?? null) : null,
    /** A newer check is pending (the result shown is for a previous draft). */
    checking: key !== null && answer?.key !== key,
  };
}
