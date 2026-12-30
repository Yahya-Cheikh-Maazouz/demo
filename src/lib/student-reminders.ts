// Reminder rules of a school (« Automatisations → Régler les relances ») and their calendar.
// Pure: shared by the server (queue) and the browser (live preview). Nothing here sends anything.

import { formatCurrency, formatHours } from "@/lib/format";
import { parisTime, parisWeekday } from "@/lib/paris-time";

/** Highest priority first: the first due reason of a student is the one proposed today. */
export const reminderReasons = [
  "impaye", "echeance", "epuise", "heures", "pieces", "neph", "contrat", "avenant", "evaluation", "devis", "inactivite",
] as const;
export type ReminderReason = (typeof reminderReasons)[number];

export const reminderLabels: Record<ReminderReason, string> = {
  impaye: "Impayé",
  echeance: "Échéance à venir",
  epuise: "Forfait épuisé",
  heures: "Forfait bientôt épuisé",
  pieces: "Dossier incomplet",
  neph: "NEPH manquant",
  contrat: "Contrat à signer",
  avenant: "Avenant à signer",
  evaluation: "Évaluation à finaliser",
  devis: "Devis sans réponse",
  inactivite: "Élève inactif",
};

export const reminderTones: Record<ReminderReason, "danger" | "warning" | "info" | "neutral"> = {
  impaye: "danger", echeance: "info", epuise: "danger", heures: "warning", pieces: "warning", neph: "danger",
  contrat: "warning", avenant: "warning", evaluation: "info", devis: "info", inactivite: "neutral",
};

/** One message (and one calendar) per group: everything missing in a file goes in the same e-mail. */
export const reminderGroups = ["impaye", "echeance", "epuise", "heures", "dossier", "evaluation", "devis", "inactivite"] as const;
export type ReminderGroup = (typeof reminderGroups)[number];
export function reminderGroupOf(reason: ReminderReason): ReminderGroup {
  return reason === "pieces" || reason === "neph" || reason === "contrat" || reason === "avenant" ? "dossier" : reason;
}

export const reminderRhythms = ["une_fois", "doux", "normal", "rapide"] as const;
export type ReminderRhythm = (typeof reminderRhythms)[number];
export const RHYTHMS: Record<ReminderRhythm, { label: string; messages: number; gapDays: number; call: boolean }> = {
  une_fois: { label: "Une fois", messages: 1, gapDays: 0, call: false },
  doux: { label: "Doux", messages: 2, gapDays: 15, call: true },
  normal: { label: "Normal", messages: 3, gapDays: 7, call: true },
  rapide: { label: "Rapide", messages: 3, gapDays: 3, call: true },
};

/** No automatic message to the same student sooner than this after a real one, whatever the rhythm. */
export const MIN_GAP_DAYS = 7;

export type ReminderRule = {
  active: boolean;
  rhythm: ReminderRhythm;
  /** Days before (échéance) or after (the others) the event that triggers the rule; unused by "heures" and "epuise". */
  days: number;
};
export type ReminderTemplate = { subject: string; message: string };
export type ReminderRules = {
  version: 2;
  /** Automatique (true) or Manuel. */
  enabled: boolean;
  rules: Record<ReminderReason, ReminderRule>;
  /** "impaye": smallest amount due, in euros. */
  minAmount: number;
  /** "heures": hours left, included. */
  maxHours: number;
  templates: Record<ReminderGroup, ReminderTemplate>;
  /** Allowed days, 1 = Monday … 6 = Saturday (never Sunday), and hours in the school's time zone. */
  sendDays: number[];
  fromHour: number;
  toHour: number;
};

const CLOSING = "Si c’est déjà fait, ne tenez pas compte de ce message.";
const SIGNATURE = "L’équipe {ecole}";
const letter = (...paragraphs: string[]) => ["Bonjour {prenom},", ...paragraphs, SIGNATURE].join("\n\n");

export function defaultReminderRules(): ReminderRules {
  const rule = (days: number, rhythm: ReminderRhythm, active = true): ReminderRule => ({ active, rhythm, days });
  return {
    version: 2,
    enabled: false,
    rules: {
      impaye: rule(1, "normal"),
      echeance: rule(3, "une_fois"),
      epuise: rule(0, "doux"),
      heures: rule(0, "une_fois"),
      pieces: rule(2, "normal"),
      neph: rule(5, "normal"),
      contrat: rule(2, "normal"),
      avenant: rule(2, "normal"),
      evaluation: rule(2, "doux", false),
      devis: rule(3, "normal", false),
      inactivite: rule(15, "normal", false),
    },
    minAmount: 50,
    maxHours: 3,
    templates: {
      impaye: {
        subject: "Votre paiement",
        message: letter(
          "Sauf erreur de notre part, un montant de {montant} reste à régler sur votre dossier (échéance dépassée).",
          "Si vous avez déjà effectué ce paiement, ne tenez pas compte de ce message. En cas de difficulté, contactez-nous pour trouver une solution.",
        ),
      },
      echeance: {
        subject: "Votre prochaine échéance",
        message: letter("Votre prochaine échéance de {montant} arrive le {date}.", `Vous pouvez la régler depuis votre espace élève ou à l’auto-école. ${CLOSING}`),
      },
      epuise: {
        subject: "Votre forfait est terminé",
        message: letter("Vous avez utilisé toutes les heures de votre forfait. Pour continuer vos leçons, contactez-nous : nous verrons ensemble ce qu’il vous faut."),
      },
      heures: {
        subject: "Votre forfait d’heures se termine bientôt",
        message: letter("Il vous reste {heures} de conduite sur votre forfait.", `Pensez à ajouter des heures pour ne pas interrompre votre formation. ${CLOSING}`),
      },
      dossier: {
        subject: "Votre dossier est à compléter",
        message: letter(
          "Pour avancer sur votre dossier, il nous manque encore : {elements}.",
          `Vous pouvez vous en occuper dans votre espace élève ou passer à l’auto-école. ${CLOSING}`,
        ),
      },
      evaluation: { subject: "Évaluation à finaliser", message: "L’évaluation de départ de {prenom} attend d’être finalisée par le bureau." },
      devis: {
        subject: "Votre devis",
        message: letter("Votre devis {elements} attend votre réponse.", `Vous pouvez le consulter et le signer dans votre espace élève. ${CLOSING}`),
      },
      inactivite: {
        subject: "Reprenons votre formation",
        message: letter("Vous n’avez pas suivi de leçon depuis quelque temps.", `Contactez-nous ou réservez dans votre espace élève pour reprendre la conduite. ${CLOSING}`),
      },
    },
    sendDays: [1, 2, 3, 4, 5, 6],
    fromHour: 9,
    toHour: 19,
  };
}

type LegacyRules = { enabled?: boolean; inactivityDays?: number } & Partial<Record<ReminderReason, { automatic?: boolean; days?: number; channel?: string }>>;

/**
 * Rules as saved, whatever the version that saved them. The first version held one « automatique »
 * switch and one delay per reason; its choices are kept. Untouched demo settings (everything
 * automatic every 7 days) carry no choice: they become the initial values.
 */
export function normalizeReminderRules(saved: object | undefined): ReminderRules {
  const defaults = defaultReminderRules();
  if (!saved) return defaults;
  if ((saved as ReminderRules).version === 2) return saved as ReminderRules;
  const old = saved as LegacyRules;
  const known = reminderReasons.filter((reason) => old[reason]);
  defaults.enabled = old.enabled === true;
  if (known.every((r) => old[r]!.automatic && old[r]!.days === 7 && old[r]!.channel === "E-mail") && old.inactivityDays === 28) return defaults;
  for (const reason of known) {
    const { automatic, days = 7 } = old[reason]!;
    defaults.rules[reason].active = automatic === true;
    if (reason !== "echeance") defaults.rules[reason].rhythm = days <= 3 ? "rapide" : days <= 7 ? "normal" : "doux";
  }
  if (old.inactivityDays) defaults.rules.inactivite.days = old.inactivityDays;
  return defaults;
}

/** Errors by field: "minAmount", "maxHours", "rules.<reason>", "templates.<group>", "sendDays", "hours". */
export function reminderRulesErrors(input: ReminderRules): Record<string, string> {
  const errors: Record<string, string> = {};
  const whole = (value: unknown, min: number, max: number) => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
  if (typeof input.minAmount !== "number" || !(input.minAmount >= 1 && input.minAmount <= 10_000)) errors.minAmount = "Indiquez un montant entre 1 et 10 000 €.";
  if (typeof input.maxHours !== "number" || !(input.maxHours > 0 && input.maxHours <= 20) || !Number.isInteger(input.maxHours * 2)) {
    errors.maxHours = "Indiquez une durée entre 0,5 et 20 h, par demi-heure.";
  }
  for (const reason of reminderReasons) {
    const rule = input.rules?.[reason];
    if (!rule || typeof rule.active !== "boolean" || !reminderRhythms.includes(rule.rhythm)) errors[`rules.${reason}`] = "Choisissez un rythme.";
    else if (!whole(rule.days, reason === "epuise" || reason === "heures" ? 0 : 1, 180)) errors[`rules.${reason}`] = "Indiquez un nombre de jours entre 1 et 180.";
  }
  for (const group of reminderGroups) {
    const template = input.templates?.[group];
    if (!template?.subject?.trim() || template.subject.length > 120) errors[`templates.${group}`] = "L’objet doit contenir de 1 à 120 caractères.";
    else if (!template.message?.trim() || template.message.length > 2000) errors[`templates.${group}`] = "Le message doit contenir de 1 à 2 000 caractères.";
  }
  if (!Array.isArray(input.sendDays) || input.sendDays.length === 0 || !input.sendDays.every((day) => whole(day, 1, 6))) {
    errors.sendDays = "Choisissez au moins un jour, du lundi au samedi.";
  }
  if (!whole(input.fromHour, 0, 23) || !whole(input.toHour, 1, 24) || input.fromHour >= input.toHour) {
    errors.hours = "L’heure de fin doit suivre l’heure de début.";
  }
  return errors;
}

// ---------------------------------------------------------------------------
// Messages

export type ReminderVariables = Partial<Record<"prenom" | "montant" | "date" | "heures" | "elements" | "ecole", string>>;

/** « Exemple de message »: a made-up student. */
export const EXAMPLE_VARIABLES: ReminderVariables = {
  prenom: "Emma", montant: formatCurrency(340, { round: true }), date: "15 janvier", heures: formatHours(2), elements: "pièce d’identité, justificatif de domicile",
};

export function renderReminder(template: ReminderTemplate, variables: ReminderVariables): ReminderTemplate {
  const fill = (text: string) => text.replace(/\{(\w+)\}/g, (raw, name: keyof ReminderVariables) => variables[name] ?? raw);
  return { subject: fill(template.subject), message: fill(template.message) };
}

// ---------------------------------------------------------------------------
// Calendar

type SendWindow = Pick<ReminderRules, "sendDays" | "fromHour" | "toHour">;

/** `at` when it is inside the allowed days and hours, else the start of the next allowed slot. */
export function nextAllowedSlot(window: SendWindow, at: Date): Date {
  for (let offset = 0; offset < 8; offset++) {
    if (!window.sendDays.includes(parisWeekday(at, offset))) continue;
    const start = parisTime(at, offset, window.fromHour);
    if (offset > 0 || at < start) return start;
    if (at < parisTime(at, 0, window.toHour)) return at;
  }
  return at;
}

/** « Demain »: the first allowed slot of a later day. */
export function nextDaySlot(window: SendWindow, at: Date): Date {
  return nextAllowedSlot(window, parisTime(at, 1, 0));
}

export type ReminderStep = { kind: "email" | "appel"; rank: number; afterDays: number };

/** Theoretical sequence, `afterDays` counted from the previous step (from the trigger for the first one). */
export function reminderSequence(rhythm: ReminderRhythm): ReminderStep[] {
  const { messages, gapDays, call } = RHYTHMS[rhythm];
  const steps: ReminderStep[] = Array.from({ length: messages }, (_, i) => ({ kind: "email", rank: i + 1, afterDays: i === 0 ? 0 : gapDays }));
  if (call) steps.push({ kind: "appel", rank: messages + 1, afterDays: gapDays });
  return steps;
}

export function stepLabel(step: Pick<ReminderStep, "kind" | "rank">, rhythm: ReminderRhythm): string {
  if (step.kind === "appel") return "Appel du bureau";
  if (rhythm === "une_fois") return "Email";
  return step.rank === 1 ? "1er email" : `${step.rank}e email`;
}

export type NextStep = ReminderStep & {
  /** When the rhythm alone would do it. */
  theoreticalAt: Date;
  /** When it may really be done: 7 days after any real message, postponement, allowed days and hours. */
  at: Date;
  /** Why `at` is later than the rhythm, or null. */
  shift: string | null;
};

/**
 * Next step of a scenario, counted from the real transmissions only (never from a draft, a
 * postponement or the opening of the mail software). Null once the sequence is over.
 */
export function nextReminderStep(
  window: SendWindow,
  rhythm: ReminderRhythm,
  progress: { triggerAt: Date; sentAt: Date[]; lastAnySentAt: Date | null; postponedUntil: Date | null; callDone: boolean },
): NextStep | null {
  const step = reminderSequence(rhythm)[progress.sentAt.length];
  if (!step || (step.kind === "appel" && progress.callDone)) return null;
  const previous = progress.sentAt.at(-1);
  const theoreticalAt = previous ? parisTime(previous, step.afterDays, window.fromHour) : progress.triggerAt;
  let at = theoreticalAt;
  let shift: string | null = null;
  // The minimum gap protects the student from messages; a call is a task of the office.
  if (step.kind === "email" && progress.lastAnySentAt) {
    const earliest = parisTime(progress.lastAnySentAt, MIN_GAP_DAYS, window.fromHour);
    if (earliest > at) [at, shift] = [earliest, `${MIN_GAP_DAYS} jours minimum entre deux messages`];
  }
  if (progress.postponedUntil && progress.postponedUntil > at) [at, shift] = [progress.postponedUntil, "Reportée"];
  const slot = nextAllowedSlot(window, at);
  if (slot > at) [at, shift] = [slot, shift ?? "Hors jours et heures d’envoi"];
  return { ...step, theoreticalAt, at, shift };
}

// ---------------------------------------------------------------------------
// Journal

export type ReminderRecipient = {
  role: "eleve" | "representant_legal";
  name: string;
  /** E-mail address, or null for the internal mailbox. */
  address: string | null;
  /** Why this person cannot be reached on this channel. */
  problem: string | null;
  /** A reserved test address (example.invalid…): the message can be prepared, nobody will read it. */
  test?: true;
};
/** Who the message really goes to. */
export const addressesOf = (recipients: ReminderRecipient[]) => recipients.flatMap((r) => (r.problem || !r.address ? [] : [r.address]));

/** « Préparé » and « Ouvert » never prove a transmission; only "transmis" and "partiel" count as a contact. */
export type ReminderDelivery = "a_transmettre" | "ouvert" | "transmis" | "partiel" | "echec";
export const DELIVERY_LABELS: Record<ReminderDelivery, string> = {
  a_transmettre: "Préparé · À transmettre",
  ouvert: "Ouvert dans la messagerie · À confirmer",
  transmis: "Transmis",
  partiel: "Transmis en partie",
  echec: "Échec",
};

/** « J+3 » by default, « J+2 » on request. */
export const reminderDelays = [3, 2] as const;
export type ReminderDelay = (typeof reminderDelays)[number];

/** The documents a message asked for. Kept in the journal only: every counter is read from there. */
export type PieceRequest = {
  pieces: string[];
  /** « SMS », « E-mail »: how it was meant to leave, whatever the entry shows meanwhile. */
  channel: string;
  /** The message outside the application: opened and waiting for an answer, sent, or not. */
  external: "a_confirmer" | "transmis" | "non_transmis";
  /** Also put in the student's space, once the sending is confirmed. */
  published: boolean;
  /** « Me rappeler de relancer à J+3 si incomplet »: a task of the office, never a message. Set by the confirmation. */
  remindAt: string | null;
  /** « J+2 » or « J+3 », as chosen; absent: no reminder asked for (or a request older than the choice). */
  remindIn?: ReminderDelay;
  /** Secret link given with the request: these documents only, without an account. */
  deposit?: { token: string; expiresAt: string; revokedAt: string | null };
  /** Older than this follow-up: counts once, its date and channel are not claimed. */
  legacy?: true;
};

export type JournalEntry = {
  id: string;
  request?: PieceRequest;
  date: string;
  category: "Relance" | "Lien de paiement" | "Paiement reçu" | "Contact" | "Dossier" | "Examen" | "Leçon";
  reason?: ReminderReason;
  origin?: "manuelle" | "automatique";
  label: string;
  channel: string;
  author: string;
  result: string;
  message: string;
  comment?: string;
  nextDate?: string;
  /** Set on the reminders written since the « Automatisations » module. */
  delivery?: ReminderDelivery;
  recipients?: Array<ReminderRecipient & { result: string }>;
  /** Seeded or replayed demonstration entry; never represents a real message delivery. */
  simulation?: boolean;
};

/** A real contact: neither a draft, nor a failure, nor a demonstration entry. */
export function isEffectiveContact(entry: JournalEntry): boolean {
  return entry.delivery === "transmis" || entry.delivery === "partiel";
}

/** Written by « Réclamer ». The reminders of « Automatisations » also carry a request, but keep their own wording. */
export const isPieceRequest = (entry: Pick<JournalEntry, "id">) => entry.id.startsWith("demande-");

// ---------------------------------------------------------------------------
// Views (src/lib/api/relances.ts → « Automatisations », student list, student file)

type Tone = (typeof reminderTones)[ReminderReason];

export type ReminderQueueItem = {
  caseId: string;
  studentId: string;
  name: string;
  group: ReminderGroup;
  /** « Impayé · 340 € », « 3 pièces manquantes + NEPH manquant ». */
  summary: string;
  tone: Tone;
  /** « 1er email », « Appel du bureau », or what the office has to decide. */
  action: string;
  /** « Forfait épuisé : reportée à demain ». */
  others: string | null;
  draft: { delivery: ReminderDelivery; by: string; at: string } | null;
};
export type ReminderLaterItem = { key: string; studentId: string; name: string; summary: string; tone: Tone; next: string };
export type ReportedPayment = { caseId: string; studentId: string; name: string; amount: number; reference: string | null; by: string; at: string };
export type ReminderReply = {
  id: string;
  studentId: string;
  name: string;
  from: string;
  at: string;
  channel: "Messagerie interne" | "E-mail";
  subject: string;
  body: string;
  /** The reminder it answers. */
  reminder: string;
  /** Address to answer an e-mail, null for the internal mailbox. */
  address: string | null;
  handled: { at: string; by: string } | null;
};
export type RemindersDay = {
  now: string;
  enabled: boolean;
  /** Next allowed slot when now is outside the days and hours, else null. */
  nextSlotAt: string | null;
  queue: ReminderQueueItem[];
  toHandle: Array<ReminderQueueItem & { kind: "appel" | "decision" }>;
  postponed: number;
  stoppedToday: number;
  payments: ReportedPayment[];
  later: ReminderLaterItem[];
  replies: ReminderReply[];
};

export type ReminderPreparation = {
  caseId: string;
  studentId: string;
  name: string;
  group: ReminderGroup;
  summary: string;
  tone: Tone;
  action: string;
  amount: number | null;
  recipients: ReminderRecipient[];
  /** Nobody can be written to until this is fixed (birth date, address). */
  problem: string | null;
  subject: string;
  body: string;
  draft: { id: string; delivery: ReminderDelivery; by: string; at: string; error: string | null } | null;
  lastContact: { date: string; channel: string } | null;
  /** Why it cannot leave right now (hours, 7-day gap), or null. */
  wait: string | null;
  /** The documents it asks for, by id: they show in a table, as in a request from « Dossier ». */
  pieces: string[];
};

export type ManualReminderDraft = { studentId: string; name: string; recipients: ReminderRecipient[]; problem: string | null; body: string; reasons: ReminderReason[] };

export type ReminderSimulation = Array<{ reason: ReminderReason; students: Array<{ studentId: string; name: string; summary: string; action: string }> }>;

/** The student's follow-up as the list and the file show it. */
export type StudentFollowUp = {
  motives: Array<{ reason: ReminderReason; label: string }>;
  paused: boolean;
  last: JournalEntry | null;
  /** « 1er email · demain »: the next automatic step, null when nothing is planned. */
  next: string | null;
};
