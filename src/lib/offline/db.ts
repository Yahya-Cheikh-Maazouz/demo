// Native IndexedDB wrapper of the instructor's offline-first engine (no dependency). One database
// per school and instructor ("ae-terrain:<tenant>:<instructorId>"), four stores:
// - "snapshot": key-value ({ key, ... }): "current" (the downloaded window) and "meta";
// - "syncQueue": queued operations (key `id` = operationId, index "seq": sending order);
// - "overlays": local values that are not operations yet (drafts of the lesson sheet), key `key`;
// - "proofs": local proofs of the closings signed on this device, key `lessonId`.
// When IndexedDB is unavailable (some private modes, blocked storage), an in-memory store with the
// same interface is used: the app works, but nothing survives a reload (`persistent: false`). When
// the open only hangs (tablet waking up, another tab blocking), the request is kept alive and the
// database is handed over once it opens (`onLateOpen`): the engine then copies what it kept in
// memory into it. Storage errors are thrown in French (storageError).

import type { FieldScope } from "./types";

export const FIELD_DB_PREFIX = "ae-terrain:";
/** Bump when the stores change, and add a step to `upgrade` (never rewrite the earlier steps). */
export const FIELD_DB_VERSION = 1;

export type FieldStoreName = "snapshot" | "syncQueue" | "overlays" | "proofs";
const STORES: FieldStoreName[] = ["snapshot", "syncQueue", "overlays", "proofs"];
const KEY_PATHS: Record<FieldStoreName, string> = { snapshot: "key", syncQueue: "id", overlays: "key", proofs: "lessonId" };
/** Opening can hang (another tab blocking an upgrade, buggy private modes): memory meanwhile. */
const OPEN_TIMEOUT_MS = 4_000;

const QUOTA_MESSAGE = "Stockage de la tablette plein : synchronisez avec du réseau, puis réessayez.";
const STORAGE_MESSAGE = "La tablette n'a pas pu enregistrer cette saisie dans son stockage. Réessayez ; si cela continue, synchronisez puis rechargez la page.";

/** A storage failure (DOMException « QuotaExceededError »…) in French, ready to display; other errors as they are. */
export function storageError(error: unknown): unknown {
  if (typeof DOMException !== "undefined" && error instanceof DOMException) {
    if (error.name === "QuotaExceededError") return new Error(QUOTA_MESSAGE);
    if (error.name !== "InvalidStateError") return new Error(STORAGE_MESSAGE);
  }
  return error;
}

/** Writes of one transaction: all applied, or none. */
export type FieldBatch = {
  put(store: FieldStoreName, value: unknown): void;
  delete(store: FieldStoreName, key: IDBValidKey): void;
  clear(store: FieldStoreName): void;
};

export interface FieldDb {
  readonly name: string;
  /** False for the in-memory fallback. */
  readonly persistent: boolean;
  get<T>(store: FieldStoreName, key: IDBValidKey): Promise<T | undefined>;
  getAll<T>(store: FieldStoreName): Promise<T[]>;
  put(store: FieldStoreName, value: unknown): Promise<void>;
  delete(store: FieldStoreName, key: IDBValidKey): Promise<void>;
  /** Several writes in one transaction over `stores`. */
  batch(stores: FieldStoreName[], write: (batch: FieldBatch) => void): Promise<void>;
  close(): void;
}

export function fieldDbName(scope: FieldScope): string {
  return `${FIELD_DB_PREFIX}${scope.tenant}:${scope.instructorId}`;
}

function indexedDbAvailable(): boolean {
  try {
    return typeof indexedDB !== "undefined" && indexedDB !== null;
  } catch {
    // Some browsers throw on access when storage is blocked.
    return false;
  }
}

/** Versioned schema: one step per version, applied from the database's current version. */
function upgrade(db: IDBDatabase, oldVersion: number) {
  if (oldVersion < 1) {
    db.createObjectStore("snapshot", { keyPath: KEY_PATHS.snapshot });
    const queue = db.createObjectStore("syncQueue", { keyPath: KEY_PATHS.syncQueue });
    queue.createIndex("seq", "seq");
    db.createObjectStore("overlays", { keyPath: KEY_PATHS.overlays });
    db.createObjectStore("proofs", { keyPath: KEY_PATHS.proofs });
  }
  // if (oldVersion < 2) { … } — next versions go here.
}

function promised<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
  });
}

class IndexedFieldDb implements FieldDb {
  readonly persistent = true;
  readonly name: string;
  private readonly db: IDBDatabase;
  constructor(name: string, db: IDBDatabase) {
    this.name = name;
    this.db = db;
    // Another tab upgrades or deletes this database (logout): let it, this tab reopens on demand.
    db.onversionchange = () => db.close();
  }

  async get<T>(store: FieldStoreName, key: IDBValidKey): Promise<T | undefined> {
    return (await promised(this.db.transaction(store, "readonly").objectStore(store).get(key))) as T | undefined;
  }

  async getAll<T>(store: FieldStoreName): Promise<T[]> {
    return (await promised(this.db.transaction(store, "readonly").objectStore(store).getAll())) as T[];
  }

  put(store: FieldStoreName, value: unknown): Promise<void> {
    return this.batch([store], (b) => b.put(store, value));
  }

  delete(store: FieldStoreName, key: IDBValidKey): Promise<void> {
    return this.batch([store], (b) => b.delete(store, key));
  }

  batch(stores: FieldStoreName[], write: (batch: FieldBatch) => void): Promise<void> {
    const tx = this.db.transaction(stores, "readwrite");
    const finished = done(tx);
    try {
      write({
        put: (store, value) => void tx.objectStore(store).put(value),
        delete: (store, key) => void tx.objectStore(store).delete(key),
        clear: (store) => void tx.objectStore(store).clear(),
      });
    } catch (error) {
      tx.abort();
      void finished.catch(() => undefined);
      return Promise.reject(error);
    }
    return finished;
  }

  close() {
    this.db.close();
  }
}

/** Same interface, in memory: values are cloned in and out like IndexedDB does. */
class MemoryFieldDb implements FieldDb {
  readonly persistent = false;
  private readonly stores = new Map<FieldStoreName, Map<IDBValidKey, unknown>>(STORES.map((s) => [s, new Map()]));
  readonly name: string;
  constructor(name: string) {
    this.name = name;
  }

  private keyOf(store: FieldStoreName, value: unknown): IDBValidKey {
    const key = (value as Record<string, unknown>)[KEY_PATHS[store]];
    if (typeof key !== "string" && typeof key !== "number") throw new Error(`Missing key "${KEY_PATHS[store]}" for store ${store}`);
    return key;
  }

  async get<T>(store: FieldStoreName, key: IDBValidKey): Promise<T | undefined> {
    const value = this.stores.get(store)!.get(key);
    return value === undefined ? undefined : (structuredClone(value) as T);
  }

  async getAll<T>(store: FieldStoreName): Promise<T[]> {
    return [...this.stores.get(store)!.values()].map((v) => structuredClone(v) as T);
  }

  put(store: FieldStoreName, value: unknown): Promise<void> {
    return this.batch([store], (b) => b.put(store, value));
  }

  delete(store: FieldStoreName, key: IDBValidKey): Promise<void> {
    return this.batch([store], (b) => b.delete(store, key));
  }

  async batch(_stores: FieldStoreName[], write: (batch: FieldBatch) => void): Promise<void> {
    const ops: Array<() => void> = [];
    write({
      put: (store, value) => {
        const copy = structuredClone(value);
        const key = this.keyOf(store, copy);
        ops.push(() => this.stores.get(store)!.set(key, copy));
      },
      delete: (store, key) => ops.push(() => this.stores.get(store)!.delete(key)),
      clear: (store) => ops.push(() => this.stores.get(store)!.clear()),
    });
    for (const op of ops) op();
  }

  close() {}
}

/** The open request itself (no timeout: it may resolve long after the caller stopped waiting). */
function openRequest(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, FIELD_DB_VERSION);
    request.onupgradeneeded = (event) => upgrade(request.result, event.oldVersion);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB open failed"));
  });
}

const TIMED_OUT = Symbol("timeout");

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | typeof TIMED_OUT> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(TIMED_OUT), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/** For reads that give up (page /connexion): a database opened too late is closed at once. */
async function openIndexed(name: string): Promise<IDBDatabase> {
  const opening = openRequest(name);
  const result = await withTimeout(opening, OPEN_TIMEOUT_MS);
  if (result !== TIMED_OUT) return result;
  void opening.then((db) => db.close(), () => undefined);
  throw new Error("IndexedDB open timed out");
}

export type OpenFieldDbOptions = {
  /**
   * The open hung past the timeout (memory was returned meanwhile) and finally succeeded: the real
   * database, for the caller to move what it kept in memory into it. Not called when it fails.
   */
  onLateOpen?: (db: FieldDb) => void;
};

/** The instructor's local database, or the in-memory fallback when IndexedDB cannot be used (yet). */
export async function openFieldDb(scope: FieldScope, options: OpenFieldDbOptions = {}): Promise<FieldDb> {
  const name = fieldDbName(scope);
  if (!indexedDbAvailable()) return new MemoryFieldDb(name);
  try {
    const opening = openRequest(name);
    const result = await withTimeout(opening, OPEN_TIMEOUT_MS);
    if (result !== TIMED_OUT) return new IndexedFieldDb(name, result);
    // Still opening: memory for now, the real database as soon as it opens.
    void opening.then(
      (db) => (options.onLateOpen ? options.onLateOpen(new IndexedFieldDb(name, db)) : db.close()),
      () => undefined,
    );
    return new MemoryFieldDb(name);
  } catch {
    return new MemoryFieldDb(name);
  }
}

/** Deletes one database (logout). Resolves even when it does not exist or cannot be deleted. */
export function deleteFieldDb(name: string): Promise<void> {
  if (!indexedDbAvailable()) return Promise.resolve();
  return new Promise((resolve) => {
    try {
      const request = indexedDB.deleteDatabase(name);
      request.onsuccess = () => resolve();
      request.onerror = () => resolve();
      // Another tab still holds it open: it closes on "versionchange" and the deletion goes on.
      request.onblocked = () => undefined;
    } catch {
      resolve();
    }
  });
}

/** Names of the terrain databases on this device (empty when the browser cannot list them). */
export async function listFieldDbNames(): Promise<string[]> {
  if (!indexedDbAvailable() || typeof indexedDB.databases !== "function") return [];
  try {
    const all = await indexedDB.databases();
    return all.flatMap((db) => (db.name?.startsWith(FIELD_DB_PREFIX) ? [db.name] : []));
  } catch {
    return [];
  }
}

/**
 * The session is gone (page /connexion): the read data of every terrain database of the device is
 * deleted (snapshot, drafts), but operations not sent yet and their proofs are kept, so the
 * instructor who signs in again sends them. A database with nothing left to send is deleted.
 */
export async function forgetFieldSnapshots(): Promise<void> {
  for (const name of await listFieldDbNames()) {
    let db: IndexedFieldDb;
    try {
      db = new IndexedFieldDb(name, await openIndexed(name));
    } catch {
      // Not openable now (busy, slow): left for the next visit. Deleting it could lose signed closings.
      continue;
    }
    try {
      const queue = await db.getAll<{ state?: string }>("syncQueue");
      const unsent = queue.some((op) => op.state === "pending" || op.state === "needs_confirmation");
      if (!unsent) {
        // Read, and nothing left to send: the whole database goes.
        db.close();
        await deleteFieldDb(name);
        continue;
      }
    } catch {
      // The queue could not be read: never delete it blind. The read data goes below.
    }
    try {
      await db.batch(["snapshot", "overlays"], (b) => {
        b.delete("snapshot", "current");
        b.clear("overlays");
      });
    } catch {
      // Left as is for the next visit.
    }
    db.close();
  }
}
