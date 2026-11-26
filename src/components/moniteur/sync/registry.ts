// The tab's single sync engine (one signed-in instructor per tab), shared by the provider, the
// hooks, the badge and the logout. Client only: engines are only created in effects.

import { FieldSyncEngine, fieldDbName, initialSyncState, type FieldScope, type FieldTransport, type SyncState } from "@/lib/offline";

let active: FieldSyncEngine | null = null;
/** The instructor has no access to the planning: no engine, the badge is hidden. */
let disabled = false;
const listeners = new Set<() => void>();
let waiters: Array<(engine: FieldSyncEngine) => void> = [];

function notify() {
  for (const listener of listeners) listener();
}

/** The engine of this school + instructor, created once (the same one across remounts). */
export function activateFieldSync(scope: FieldScope, transport: FieldTransport): FieldSyncEngine {
  disabled = false;
  // A destroyed engine (logout here or in another tab, then the same instructor signed in again) is replaced.
  if (active && active.dbName === fieldDbName(scope) && !active.isDestroyed) return active;
  active?.stop();
  const engine = new FieldSyncEngine({ scope, transport, onChange: notify });
  active = engine;
  for (const resolve of waiters) resolve(engine);
  waiters = [];
  notify();
  return engine;
}

/**
 * The Bureau view (/moniteur/bureau, PC) works online through plain Server Actions: the engine
 * stays stopped there (no snapshot download, which the server would record as the tablet's sync)
 * and the badge is hidden. The local data stays for the Terrain view.
 */
let paused = false;

export function setFieldSyncPaused(value: boolean) {
  if (paused === value) return;
  paused = value;
  notify();
}

export function isFieldSyncPaused(): boolean {
  return paused;
}

export function setFieldSyncDisabled() {
  active?.stop();
  active = null;
  disabled = true;
  notify();
}

export function getActiveFieldSync(): FieldSyncEngine | null {
  return active;
}

export function isFieldSyncDisabled(): boolean {
  return disabled;
}

export function subscribeFieldSync(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The engine, once the provider started it (the session is read in a Suspense boundary). */
export function whenFieldSync(timeoutMs = 10_000): Promise<FieldSyncEngine> {
  if (active) return Promise.resolve(active);
  if (disabled) return Promise.reject(new Error("La synchronisation n'est pas disponible pour ce compte."));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      waiters = waiters.filter((w) => w !== onEngine);
      reject(new Error("La copie locale de votre planning n'est pas encore prête : réessayez dans un instant."));
    }, timeoutMs);
    const onEngine = (engine: FieldSyncEngine) => {
      clearTimeout(timer);
      resolve(engine);
    };
    waiters.push(onEngine);
  });
}

/**
 * Logout: deletes the signed-in instructor's local database (snapshot, queue, drafts, proofs). The
 * caller warns first when operations are unsent (await getActiveFieldSync()?.unsentCount()).
 */
export async function forgetActiveFieldSync(): Promise<void> {
  const engine = active;
  if (!engine) return;
  await engine.destroy();
  if (active === engine) active = null;
  notify();
}

/** State of the hooks before an engine exists (server render, session still loading). */
export const INERT_SYNC_STATE: SyncState = initialSyncState(true, "");
