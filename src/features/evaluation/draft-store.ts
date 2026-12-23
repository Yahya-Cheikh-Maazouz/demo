// Draft of the starting evaluation (answers, current step, furthest step reached) in this browser.
// The API keeps the saved one; sessionStorage only holds what it has not saved yet, so that a reload
// without a connection loses nothing. Removed as soon as the evaluation is locked. Never localStorage.
// When the storage is unavailable (private mode, blocked site data), the draft lives in memory for
// the time of the visit. No draft at all means the student is still on the introduction.
//
// Read it with useSyncExternalStore(subscribeDraft, () => readDraft(key), () => null): the server
// and the hydration render see no local draft, then the client renders the stored one.

import type { EvaluationDraft, EvaluationLevel, EvaluationLevelId, EvaluationStep } from "@/lib/types";

const memory = new Map<string, string | null>();
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

export function subscribeDraft(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The raw stored draft (a string, so the snapshot is stable between renders), or null. */
export function readDraft(key: string): string | null {
  if (memory.has(key)) return memory.get(key) ?? null;
  let value: string | null = null;
  try {
    value = window.sessionStorage.getItem(key);
  } catch {
    value = null;
  }
  memory.set(key, value);
  return value;
}

export function writeDraft(key: string, draft: EvaluationDraft): void {
  const raw = JSON.stringify(draft);
  memory.set(key, raw);
  try {
    window.sessionStorage.setItem(key, raw);
  } catch {
    // Storage full or blocked: the in-memory copy still serves this visit.
  }
  notify();
}

/** `raw` is saved by the API: kept in memory for this visit only. Ignored when the draft changed since. */
export function settleDraft(key: string, raw: string): void {
  if ((memory.get(key) ?? raw) !== raw) return;
  memory.set(key, raw);
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Nothing was stored.
  }
  notify();
}

/** Removes the draft; true when there was one. */
export function clearDraft(key: string): boolean {
  const existed = readDraft(key) !== null;
  memory.set(key, null);
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Nothing to do: the in-memory copy is already gone.
  }
  if (existed) notify();
  return existed;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const wholeNumber = (value: unknown, fallback: number) => (typeof value === "number" && Number.isInteger(value) ? value : fallback);

/** True when every criterion of the step has an answer. */
export function isStepComplete(step: EvaluationStep, answers: Record<string, EvaluationLevelId>): boolean {
  return step.criteria.every((c) => Object.hasOwn(answers, c.id));
}

/**
 * Parses a stored draft against the current questionnaire: answers to unknown criteria or with
 * unknown levels are dropped (the school may have changed its grid), the steps are kept in range
 * and never beyond the first step left incomplete (a step is passed only once complete). Null
 * when there is no usable draft.
 */
export function parseDraft(raw: string | null, steps: EvaluationStep[], levels: EvaluationLevel[]): EvaluationDraft | null {
  if (raw === null || steps.length === 0) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(data)) return null;

  const levelIds = new Set<string>(levels.map((l) => l.id));
  const answers: Record<string, EvaluationLevelId> = {};
  if (isRecord(data.answers)) {
    for (const criterion of steps.flatMap((s) => s.criteria)) {
      const value = Object.hasOwn(data.answers, criterion.id) ? data.answers[criterion.id] : undefined;
      if (typeof value === "string" && levelIds.has(value)) answers[criterion.id] = value as EvaluationLevelId;
    }
  }

  const last = steps.length - 1;
  const firstIncomplete = steps.findIndex((s) => !isStepComplete(s, answers));
  const ceiling = firstIncomplete === -1 ? last : firstIncomplete;
  const reached = Math.min(Math.max(wholeNumber(data.reached, 0), 0), ceiling);
  const step = Math.min(Math.max(wholeNumber(data.step, 0), 0), reached);
  return { step, reached, answers };
}
