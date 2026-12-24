import type { Availability } from "@/lib/types";

/** `recorded`: another session changed the week meanwhile, here is the one recorded now. */
export type SaveResult = { ok: true } | { ok: false; message: string; recorded?: Availability[] };

export type SaveStatus = { kind: "idle" | "saving" | "saved" } | { kind: "error"; message: string; recorded?: Availability[] };

/**
 * Saves the week as the student changes it, one request at a time: a change made during a request
 * goes in the next one, so an older answer can never cover a newer week. After a failure the last
 * week is kept, and goes again on `flush` (« Réessayer ») or with the next change.
 */
export function createWeekSaver(
  recorded: Availability[],
  send: (week: Availability[], replaces: Availability[]) => Promise<SaveResult>,
  onStatus: (status: SaveStatus) => void,
) {
  let base = recorded;
  let wanted: Availability[] | null = null;
  let running = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function flush() {
    clearTimeout(timer);
    if (running || !wanted) return;
    running = true;
    onStatus({ kind: "saving" });
    while (wanted) {
      const week: Availability[] = wanted;
      const result = await send(week, base).catch(
        (): SaveResult => ({ ok: false, message: "La connexion a été interrompue. Vérifiez votre réseau puis réessayez." }),
      );
      if (!result.ok) {
        running = false;
        onStatus({ kind: "error", message: result.message, recorded: result.recorded });
        return;
      }
      base = week;
      if (wanted === week) wanted = null;
    }
    running = false;
    onStatus({ kind: "saved" });
  }

  return {
    flush,
    /** `delay`: waits for the next key press before sending (arrow keys). */
    save(week: Availability[], delay = 0) {
      wanted = week;
      clearTimeout(timer);
      if (delay) timer = setTimeout(flush, delay);
      else void flush();
    },
    /** After another session's change: takes its week, or keeps this one and replaces it. */
    settle(current: Availability[], keepMine: boolean) {
      base = current;
      if (keepMine) return void flush();
      wanted = null;
      onStatus({ kind: "idle" });
    },
  };
}
