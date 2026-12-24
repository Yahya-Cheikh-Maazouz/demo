// Keeps the demo data across restarts, in one local file (started by src/instrumentation.ts).
//
// Every store of src/lib/mock hangs on globalThis under an « __ae… » key and is created with `??=`:
// putting the keys back before the first request is enough, and a new store needs no change here.
// Delete the file while the server is stopped to start again from the demo seeds.
// DEMO_STATE_FILE: another path, or empty to keep nothing (tests).
// shortcut: one server process per file (the last one to save wins), a database when there are several.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { deserialize, serialize } from "node:v8";

const FILE = process.env.DEMO_STATE_FILE ?? ".data/demo-state.bin";
const SAVE_EVERY_MS = 2000;

type Saved = { stores: Array<[string, unknown]>; bySchool: Array<[string, Array<[object, unknown]>]> };

const globals = globalThis as unknown as Record<string, unknown>;

/** Written together, so that a school shared by several stores is still the same object once read back. */
function snapshot(): Buffer {
  const saved: Saved = { stores: [], bySchool: [] };
  const schools = [...((globals.__aeTenantStates as Map<string, object> | undefined)?.values() ?? [])];
  for (const key of Object.keys(globals).filter((k) => k.startsWith("__ae"))) {
    const store = globals[key];
    // A WeakMap cannot be listed: its entries are found through the schools, its only keys.
    if (store instanceof WeakMap) saved.bySchool.push([key, schools.filter((s) => store.has(s)).map((s) => [s, store.get(s)])]);
    else saved.stores.push([key, store]);
  }
  return serialize(saved);
}

function restore(): void {
  if (!existsSync(/* turbopackIgnore: true */ FILE)) return;
  try {
    const saved = deserialize(readFileSync(/* turbopackIgnore: true */ FILE)) as Saved;
    for (const [key, store] of saved.stores) globals[key] = store;
    for (const [key, entries] of saved.bySchool) globals[key] = new WeakMap(entries);
  } catch (error) {
    // Kept aside: the next save must not overwrite what could not be read.
    renameSync(FILE, `${FILE}.illisible`);
    console.error("Données de démo illisibles, reprise des données de départ :", error);
  }
}

/** Saves at once, for what is only announced once kept (a file received). False: nothing was written. */
export function saveDemoState(): boolean {
  return (globals.__demoSave as (() => boolean) | undefined)?.() ?? true;
}

export function keepDemoState(): void {
  if (!FILE) return;
  restore();
  let last = snapshot();
  const save = () => {
    try {
      const next = snapshot();
      if (next.equals(last)) return true;
      mkdirSync(dirname(FILE), { recursive: true });
      writeFileSync(`${FILE}.tmp`, next, { mode: 0o600 });
      renameSync(`${FILE}.tmp`, FILE);
      last = next;
      return true;
    } catch (error) {
      console.error("Données de démo non enregistrées :", error);
      return false;
    }
  };
  globals.__demoSave = save;
  setInterval(save, SAVE_EVERY_MS).unref();
  process.on("exit", save);
}
