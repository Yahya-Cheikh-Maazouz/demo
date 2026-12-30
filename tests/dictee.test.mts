// Dictation: the merge of what is heard, and a recogniser that only ever works on the device.
// The recogniser is a stand-in: this does not replace a try with a real microphone.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { DICTATION_REASONS, createDictation, hear, insertAt, type DictationState, type Heard, type Recogniser, type RecogniserClass } from "@/lib/dictation";

const FIRST = "Le contrôle à gauche est acquis.";
const SECOND = "Ne pas oublier le contrôle à droite au deuxième rond-point.";
let made: Fake[];
let answer: string;
let state: DictationState;

class Fake implements Recogniser {
  lang = ""; continuous = false; interimResults = false; log: string[] = [];
  onresult: Recogniser["onresult"] = null; onerror: Recogniser["onerror"] = null; onend: Recogniser["onend"] = null;
  private results: Array<{ isFinal: boolean; 0: { transcript: string } }> = [];
  private local = false;
  constructor() { made.push(this); }
  static async available() { return answer; }
  get processLocally() { return this.local; }
  set processLocally(value: boolean) { this.local = value; }
  start() { this.log.push("start"); }
  stop() { this.log.push("stop"); }
  abort() { this.log.push("abort"); }
  say(segment: number, transcript: string, isFinal: boolean, handler = this.onresult) {
    this.results[segment] = { isFinal, 0: { transcript } };
    handler?.({ resultIndex: segment, results: this.results });
  }
}
const make = (cls: RecogniserClass | undefined = Fake) => createDictation(cls, (next) => { state = next; });

beforeEach(() => { made = []; answer = "available"; state = undefined as never; });

test("C03: two hypotheses and two identical ends give one sentence", () => {
  const events: Heard[] = [
    { segment: 1, text: "Le contrôle", final: false },
    { segment: 1, text: "Le contrôle à gauche", final: false },
    { segment: 1, text: FIRST, final: true },
    { segment: 1, text: FIRST, final: true },
    { segment: 2, text: SECOND, final: true },
  ];
  assert.equal(events.reduce<Heard[]>(hear, []).map((h) => h.text).join(" "), `${FIRST} ${SECOND}`);
});

test("the text goes where the cursor was, the paragraph around is untouched", () => {
  assert.equal(insertAt("Avant. Après.", 6, FIRST), `Avant. ${FIRST} Après.`);
  assert.equal(insertAt("", 0, FIRST), FIRST);
  assert.equal(insertAt("Avant", 5, "suite"), "Avant suite");
  assert.equal(insertAt("Bien.", 4, "joué"), "Bien joué.");
});

test("on the device only, in French, provisional text apart, then read again after « Arrêter »", async () => {
  const dictation = make();
  await dictation.start();
  const [mic] = made;
  assert.deepEqual([mic.lang, mic.processLocally, mic.log], ["fr-FR", true, ["start"]]);
  mic.say(0, FIRST, true);
  mic.say(1, "Ne pas oublier", false);
  assert.deepEqual([state.status, state.confirmed, state.provisional], ["ecoute", FIRST, "Ne pas oublier"]);
  dictation.stop();
  assert.deepEqual(mic.log, ["start", "stop"]);
  mic.say(1, SECOND, true);
  mic.onend!();
  assert.deepEqual([state.status, state.confirmed, state.notice], ["relecture", `${FIRST} ${SECOND}`, null]);
});

test("C04: nothing starts when the voice would leave the device, and each refusal says why", async () => {
  class Remote { static async available() { return "available"; } }
  for (const [cls, given, reason] of [
    [null, "available", "incompatible"],
    [Remote, "available", "incompatible"],
    [Fake, "unavailable", "unavailable"],
    [Fake, "downloading", "downloading"],
  ] as const) {
    answer = given;
    await createDictation((cls ?? undefined) as RecogniserClass | undefined, (next) => { state = next; }).start();
    assert.deepEqual([state.status, state.notice], ["repos", DICTATION_REASONS[reason]]);
  }
  assert.equal(made.length, 0);

  answer = "available";
  for (const error of ["not-allowed", "audio-capture", "no-speech", "language-not-supported"]) {
    await make().start();
    made.at(-1)!.onerror!({ error });
    made.at(-1)!.onend!();
    assert.deepEqual([state.status, state.notice], ["repos", DICTATION_REASONS[error]]);
  }
  // Cut in the middle: what was heard stays to be read.
  await make().start();
  made.at(-1)!.say(0, FIRST, true);
  made.at(-1)!.onerror!({ error: "network" });
  made.at(-1)!.onend!();
  assert.deepEqual([state.status, state.confirmed, state.notice], ["relecture", FIRST, DICTATION_REASONS.interrompue]);
});

test("C05: a cancelled dictation closes the microphone and ignores what comes late", async () => {
  const dictation = make();
  await dictation.start();
  const [mic] = made;
  const late = mic.onresult;
  mic.say(0, FIRST, true);
  dictation.cancel();
  assert.deepEqual(mic.log, ["start", "abort"]);
  assert.equal(mic.onresult, null);
  assert.deepEqual([state.status, state.confirmed], ["repos", ""]);
  // Even a browser that still holds the old handler starts nothing again.
  mic.say(1, SECOND, true, late);
  assert.deepEqual([state.status, state.confirmed], ["repos", ""]);

  // Left while the device was still being checked: it never listens.
  const other = make();
  const pending = other.start();
  other.cancel();
  await pending;
  assert.equal(made.length, 1);
});

test("one field listens at a time", async () => {
  await make().start();
  await make().start();
  assert.deepEqual(made.map((m) => m.log), [["start", "stop"], ["start"]]);
});
