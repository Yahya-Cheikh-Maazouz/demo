// Dictation on the device: the browser's speech recognition, only when it can work in French
// without sending the voice over the Internet (`processLocally`). Otherwise nothing starts and the
// reason is given. No audio is kept, no text is logged. Pure: the recogniser is passed in.
//
// https://developer.mozilla.org/docs/Web/API/SpeechRecognition/processLocally

export const DICTATION_LANG = "fr-FR";

export type Heard = { segment: number; text: string; final: boolean };

/** One text per segment: a new hypothesis replaces the previous one, a confirmed text never changes nor comes twice. */
export function hear(heard: Heard[], next: Heard): Heard[] {
  if (heard.some((h) => h.segment === next.segment && h.final)) return heard;
  return [...heard.filter((h) => h.segment !== next.segment), next].sort((a, b) => a.segment - b.segment);
}

const textOf = (heard: Heard[], final: boolean) =>
  heard
    .filter((h) => h.final === final)
    .map((h) => h.text.trim())
    .filter(Boolean)
    .join(" ");

/** `added` at `position`, with the spaces it needs; the text around is untouched. */
export function insertAt(text: string, position: number, added: string): string {
  const at = Math.min(Math.max(0, position), text.length);
  const before = text.slice(0, at);
  const after = text.slice(at);
  return `${before}${before && !/\s$/.test(before) ? " " : ""}${added}${after && !/^[\s.,;:!?)]/.test(after) ? " " : ""}${after}`;
}

// The part of the browser's API used here (absent from the DOM types).
type ResultEvent = { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> };
export type Recogniser = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  processLocally: boolean;
  onresult: ((event: ResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type Options = { langs: string[]; processLocally: boolean };
export type RecogniserClass = {
  new (): Recogniser;
  prototype: object;
  available?(options: Options): Promise<string>;
  install?(options: Options): Promise<boolean>;
};

export type DictationState = {
  status: "repos" | "verification" | "a_installer" | "installation" | "ecoute" | "arret" | "relecture";
  confirmed: string;
  provisional: string;
  /** Why it did not start, or why it stopped by itself. */
  notice: string | null;
};
export const DICTATION_IDLE: DictationState = { status: "repos", confirmed: "", provisional: "", notice: null };

const KEYBOARD = "La saisie au clavier reste disponible.";
export const DICTATION_REASONS: Record<string, string> = {
  incompatible: `Ce navigateur ne sait pas dicter sans envoyer la voix sur Internet : rien n'a été démarré. ${KEYBOARD}`,
  unavailable: `La dictée en français sur l'appareil n'est pas disponible ici : rien n'a été démarré. ${KEYBOARD}`,
  downloading: `La dictée en français est en cours de téléchargement sur l'appareil. Réessayez dans quelques minutes. ${KEYBOARD}`,
  "not-allowed": `L'accès au micro est refusé. Autorisez-le dans les réglages du navigateur. ${KEYBOARD}`,
  "audio-capture": `Aucun micro n'est disponible. ${KEYBOARD}`,
  "no-speech": `Aucune voix entendue : le micro est coupé. ${KEYBOARD}`,
  "language-not-supported": `Le français n'est pas pris en charge sur l'appareil. ${KEYBOARD}`,
  interrompue: `La dictée s'est interrompue. ${KEYBOARD}`,
  installation: `Le téléchargement n'a pas abouti. ${KEYBOARD}`,
};
const reasonOf = (error: string) => DICTATION_REASONS[error === "service-not-allowed" ? "not-allowed" : error] ?? DICTATION_REASONS.interrompue;

export type Dictation = {
  /** Checks the device, then listens. Call it from a tap only. */
  start(): Promise<void>;
  /** After « a_installer »: downloads the French model onto the device, then listens. */
  install(): Promise<void>;
  /** « Arrêter »: the microphone closes, what was heard is kept to be read. */
  stop(): void;
  /** « Annuler », another file, a closed panel: the microphone closes, what was heard and what comes late is dropped. */
  cancel(): void;
};

/** One field listens at a time. */
let listening: Dictation | null = null;

export function createDictation(Recogniser: RecogniserClass | undefined, onChange: (state: DictationState) => void): Dictation {
  let state = DICTATION_IDLE;
  let recogniser: Recogniser | null = null;
  // Changes on every start and cancel: an answer from before is ignored.
  let run = 0;
  const set = (next: Partial<DictationState>) => onChange((state = { ...state, ...next }));
  const release = () => {
    if (recogniser) recogniser.onresult = recogniser.onerror = recogniser.onend = null;
    recogniser = null;
    if (listening === dictation) listening = null;
  };
  const refuse = (reason: string) => {
    release();
    set({ ...DICTATION_IDLE, notice: DICTATION_REASONS[reason] });
  };

  function listen() {
    let heard: Heard[] = [];
    let notice: string | null = null;
    const r = (recogniser = new Recogniser!());
    r.lang = DICTATION_LANG;
    r.continuous = true;
    r.interimResults = true;
    r.processLocally = true;
    r.onresult = (event) => {
      if (recogniser !== r) return;
      for (let i = event.resultIndex; i < event.results.length; i++) {
        heard = hear(heard, { segment: i, text: event.results[i][0].transcript, final: event.results[i].isFinal });
      }
      set({ confirmed: textOf(heard, true), provisional: textOf(heard, false) });
    };
    r.onerror = ({ error }) => {
      notice = reasonOf(error);
    };
    r.onend = () => {
      if (recogniser !== r) return;
      const asked = state.status === "arret";
      // An unconfirmed end of sentence is kept too: it is read again before it is inserted.
      const confirmed = [textOf(heard, true), textOf(heard, false)].filter(Boolean).join(" ");
      release();
      const why = notice ?? (asked && confirmed ? null : confirmed ? DICTATION_REASONS.interrompue : DICTATION_REASONS["no-speech"]);
      set({ status: confirmed ? "relecture" : "repos", confirmed, provisional: "", notice: why });
    };
    listening?.stop();
    listening = dictation;
    try {
      r.start();
      set({ status: "ecoute", confirmed: "", provisional: "", notice: null });
    } catch {
      refuse("interrompue");
    }
  }

  const dictation: Dictation = {
    async start() {
      const mine = ++run;
      set({ ...DICTATION_IDLE, status: "verification" });
      // Without both, the browser could only use its remote service.
      if (!Recogniser?.available || !("processLocally" in Recogniser.prototype)) return refuse("incompatible");
      const answer = await Recogniser.available({ langs: [DICTATION_LANG], processLocally: true }).catch(() => "unavailable");
      if (mine !== run) return;
      if (answer === "available") listen();
      else if (answer === "downloadable" && Recogniser.install) set({ status: "a_installer" });
      else refuse(answer === "downloading" ? "downloading" : "unavailable");
    },
    async install() {
      const mine = ++run;
      set({ status: "installation" });
      const done = await Recogniser!.install!({ langs: [DICTATION_LANG], processLocally: true }).catch(() => false);
      if (mine !== run) return;
      // Listening needs a new tap: the download may end long after this one.
      if (done) set({ ...DICTATION_IDLE, notice: "La dictée en français est prête sur l'appareil : touchez « Dicter »." });
      else refuse("installation");
    },
    stop() {
      if (!recogniser || state.status !== "ecoute") return;
      set({ status: "arret" });
      recogniser.stop();
    },
    cancel() {
      run++;
      const r = recogniser;
      release();
      r?.abort();
      if (state !== DICTATION_IDLE) onChange((state = DICTATION_IDLE));
    },
  };
  return dictation;
}
