// Draft of the starting evaluation (answers, current step, memory lists already shown), kept in
// sessionStorage so a reload does not lose it: it ends with the tab and is removed as soon as the
// evaluation is locked. Never localStorage. When the storage is unavailable (private mode, blocked
// site data), the draft lives in memory for the time of the visit.
//
// Read it with useSyncExternalStore(subscribeDraft, () => readDraft(key), () => null): the server
// and the hydration render see no draft, then the client renders the stored one.

import type { EvaluationQuestion } from "@/lib/types";

export type EvaluationDraft = {
  /** No draft at all means the student is still on the introduction. */
  step: "question" | "review";
  /** Index of the current question (0-based). */
  index: number;
  /** Question id → option id. */
  answers: Record<string, string>;
  /** Memory questions whose list was already shown: it is never shown again. */
  seen: string[];
};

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

/**
 * Parses a stored draft against the current questionnaire: answers to unknown questions or with
 * unknown options are dropped (the school may have changed its questionnaire), the index is kept
 * in range. Null when there is no usable draft.
 */
export function parseDraft(raw: string | null, questions: EvaluationQuestion[]): EvaluationDraft | null {
  if (raw === null || questions.length === 0) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(data)) return null;

  const answers: Record<string, string> = {};
  if (isRecord(data.answers)) {
    for (const question of questions) {
      const value = Object.hasOwn(data.answers, question.id) ? data.answers[question.id] : undefined;
      if (typeof value === "string" && question.options.some((o) => o.id === value)) answers[question.id] = value;
    }
  }
  const memoryIds = new Set(questions.filter((q) => q.kind === "memoire").map((q) => q.id));
  const seen = Array.isArray(data.seen) ? data.seen.filter((id): id is string => typeof id === "string" && memoryIds.has(id)) : [];
  const index =
    typeof data.index === "number" && Number.isInteger(data.index) ? Math.min(Math.max(data.index, 0), questions.length - 1) : 0;
  const step = data.step === "review" ? "review" : "question";
  return { step, index, answers, seen };
}
