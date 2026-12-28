// Administrative file of a student (ANTS registration, supporting documents): wording and shapes
// shared by the server and the browser. The data lives in src/lib/mock/student-dossier.ts.

import { isEffectiveContact, type JournalEntry, type ReminderRecipient } from "@/lib/student-reminders";
import type { BillingDocument, DocumentStatus, PieceVersion, RequiredDocument } from "@/lib/types";

/** The quote that counts among a student's documents (oldest first): the last one signed, never hidden by a later draft or copy; else the latest. */
export const currentQuote = <T extends Pick<BillingDocument, "kind" | "status">>(documents: T[]): T | undefined =>
  documents.findLast((d) => d.kind === "devis" && d.status === "signe") ?? documents.findLast((d) => d.kind === "devis");

export const antsStatuses = ["a_constituer", "en_instruction", "incomplet", "valide"] as const;
export type AntsStatus = (typeof antsStatuses)[number];
export const ANTS_STATUS_LABELS: Record<AntsStatus, string> = {
  a_constituer: "À constituer",
  en_instruction: "Déposé sur l’ANTS · En instruction",
  incomplet: "Incomplet · À corriger",
  valide: "Validé · NEPH attribué",
};

export const PIECE_STATUS_LABELS: Record<DocumentStatus, string> = {
  manquant: "À fournir",
  en_verification: "À contrôler",
  valide: "Validée",
  refuse: "À corriger",
};

// ---------------------------------------------------------------------------
// Documents of the licence file

export type PiecePriority = "critique" | "haute" | "conditionnelle";
export const PRIORITY_LABELS: Record<PiecePriority, string> = { critique: "Critique", haute: "Haute", conditionnelle: "Conditionnelle" };

/** What the office declares about the student. Undefined: nobody answered yet. */
export type StudentSituation = { lodged?: boolean; notFirstLicence?: boolean; health?: boolean };
export const situationKeys = ["lodged", "notFirstLicence", "health"] as const satisfies ReadonlyArray<keyof StudentSituation>;

/** The nine documents of the file, in the order of the screen. `short`: inside a message. */
export const antsPieces = [
  { id: "doc-identite", label: "Pièce d’identité de l’élève", short: "pièce d’identité", hint: "CNI ou passeport en cours de validité", description: "Carte d’identité ou passeport en cours de validité, recto et verso.", priority: "critique", sensitive: true },
  { id: "doc-ephoto", label: "Photo-signature (e-photo)", short: "photo-signature (e-photo)", hint: "Code ANTS daté de moins de 6 mois", description: "Ticket e-photo de moins de 6 mois, délivré par un photographe ou une cabine agréés ANTS.", priority: "critique", sensitive: false },
  { id: "doc-domicile", label: "Justificatif de domicile", short: "justificatif de domicile", hint: "Moins de 6 mois (facture, avis d’imposition)", description: "Facture ou avis d’imposition de moins de 6 mois.", priority: "haute", sensitive: false },
  { id: "doc-hebergement", label: "Attestation d’hébergement", short: "attestation d’hébergement", hint: "Si hébergé chez un tiers (ou élève mineur)", description: "Attestation signée par la personne qui vous héberge.", priority: "conditionnelle", sensitive: false },
  { id: "doc-representant", label: "Pièce d’identité du représentant légal", short: "pièce d’identité du représentant légal", hint: "Parent signataire si l’élève est mineur", description: "Carte d’identité ou passeport du parent ou du représentant légal qui signe.", priority: "conditionnelle", sensitive: true },
  { id: "doc-assr", label: "ASSR2 (ou ASR)", short: "ASSR2 (ou ASR)", hint: "Moins de 21 ans (1er permis)", description: "Attestation scolaire de sécurité routière, ou attestation de sécurité routière.", priority: "haute", sensitive: false },
  { id: "doc-recensement", label: "Attestation de recensement", short: "attestation de recensement", hint: "Obligatoire de 16 à 18 ans", description: "Attestation délivrée par la mairie, de 16 à 18 ans.", priority: "conditionnelle", sensitive: false },
  { id: "doc-jdc", label: "Certificat individuel JDC", short: "certificat individuel JDC", hint: "Obligatoire de 18 à 25 ans", description: "Certificat de participation à la Journée défense et citoyenneté.", priority: "haute", sensitive: false },
  { id: "doc-medical", label: "Avis médical (Cerfa)", short: "avis médical (Cerfa)", hint: "Uniquement si situation déclarée", description: "Avis d’un médecin agréé, sur le formulaire Cerfa.", priority: "conditionnelle", sensitive: true },
] as const satisfies ReadonlyArray<{ id: string; label: string; short: string; hint: string; description: string; priority: PiecePriority; sensitive: boolean }>;
export type AntsPieceId = (typeof antsPieces)[number]["id"];

/** « Exiger »: extra documents the office asks for by hand, on top of the nine. */
export const conditionalPieces = [
  { id: "doc-accord", label: "Accord du représentant légal", short: "accord du représentant légal", hint: "Élève mineur", description: "Accord écrit du représentant légal.", priority: "conditionnelle", sensitive: false },
  { id: "doc-hebergeant", label: "Pièce d’identité de l’hébergeant", short: "pièce d’identité de l’hébergeant", hint: "Avec l’attestation d’hébergement", description: "Carte d’identité ou passeport de la personne qui vous héberge.", priority: "conditionnelle", sensitive: true },
] as const satisfies ReadonlyArray<{ id: string; label: string; short: string; hint: string; description: string; priority: PiecePriority; sensitive: boolean }>;
export type ConditionalPieceId = (typeof conditionalPieces)[number]["id"];

export const allPieces = [...antsPieces, ...conditionalPieces];
export const pieceOf = (id: string) => allPieces.find((p) => p.id === id);

/** The medical document is never named outside « Dossier »: messages, blockers and exports stay neutral. */
export const publicPieceLabel = (d: { id: string; label: string }) => (d.id === "doc-medical" ? "Pièce complémentaire" : d.label);
export const publicPieceShort = (id: string) => (id === "doc-medical" ? "pièce complémentaire vue avec l’agence" : (pieceOf(id)?.short ?? id));

/** What a message is about: the documents, and where to deposit them (null: no space to do it). */
export type ClaimContent = { list: string; link: string | null };
export const claimListOf = (pieceIds: string[]) => pieceIds.map(publicPieceShort).join(", ");

/** The message proposed for a request. `first`: nothing was asked for or received yet. */
export function claimMessage(to: { firstName: string; schoolName: string; first: boolean }, { list, link }: ClaimContent, count: number): string {
  const opening = to.first
    ? `Bonjour ${to.firstName}, bienvenue chez ${to.schoolName} ! Pour lancer l’inscription de votre Permis B,`
    : `Bonjour ${to.firstName}, pour compléter votre dossier de Permis B chez ${to.schoolName},`;
  // No full stop after the address: some phones would take it as part of the link.
  return `${opening} merci de nous transmettre ${count > 1 ? "vos pièces obligatoires" : "la pièce suivante"} (${list})${link ? ` en cliquant ici : ${link}` : "."}\nÀ bientôt !`;
}

/** A message edited by hand keeps its wording: only the list and the link follow the screen. */
export function adaptClaimMessage(text: string, before: ClaimContent, after: ClaimContent): string {
  let next = before.list === after.list ? text : text.replace(before.list, () => after.list);
  if (before.link === after.link) return next;
  if (before.link) next = after.link ? next.replaceAll(before.link, () => after.link!) : next.replace(` en cliquant ici : ${before.link}`, ".").replace(`\nDépôt des pièces : ${before.link}`, "").replaceAll(before.link, "");
  else next = `${next}\nDépôt des pièces : ${after.link}`;
  return next;
}

export type PieceNeed = { need: "requis" | "non_requis" | "a_determiner"; reason: string };

/**
 * Who has to give what. Null age: the birth date is missing, so whatever depends on it is undecided
 * rather than guessed. The age limits are the client's (24 Dec 2026) and stay to be confirmed.
 */
export function pieceNeed(id: AntsPieceId, age: number | null, { lodged, notFirstLicence, health }: StudentSituation): PieceNeed {
  const when = (applies: boolean, reason: string): PieceNeed => ({ need: applies ? "requis" : "non_requis", reason });
  const byAge = (applies: (years: number) => boolean): PieceNeed => (age === null ? { need: "a_determiner", reason: "Âge à renseigner" } : when(applies(age), `Élève de ${age} ans`));
  switch (id) {
    case "doc-hebergement":
      if (lodged) return when(true, "Élève hébergé chez un tiers");
      if (age === null) return { need: "a_determiner", reason: "Âge à renseigner" };
      if (age >= 18) return when(false, "Élève majeur, non hébergé");
      return lodged === undefined ? { need: "a_determiner", reason: "Élève mineur : hébergement à vérifier" } : when(false, "Élève non hébergé");
    case "doc-representant":
      return byAge((years) => years < 18);
    case "doc-assr":
      return notFirstLicence ? when(false, "Pas un 1er permis") : byAge((years) => years < 21);
    case "doc-recensement":
      return byAge((years) => years >= 16 && years < 18);
    case "doc-jdc":
      return byAge((years) => years >= 18 && years <= 25);
    case "doc-medical":
      return when(health === true, health ? "Situation déclarée" : "Aucune situation déclarée");
    default:
      return when(true, "");
  }
}

/** Whether « Exiger » makes sense: null, the birth date is missing. */
export function extraPieceApplies(id: ConditionalPieceId, age: number | null, situation: StudentSituation): boolean | null {
  if (id === "doc-hebergeant") return situation.lodged === true;
  return age === null ? null : age < 18;
}

// ---------------------------------------------------------------------------
// Requests: read from the student's journal, the only place where they are kept

/** One time a document was asked for. Null date and channel: known to have been asked, without the detail. */
export type PieceClaim = { at: string | null; channel: string | null; grouped: boolean; by: string | null };

/** Every request that really reached someone, oldest first. The same request never counts twice. */
export function claimsOf(journal: JournalEntry[] | undefined, pieceId: string): PieceClaim[] {
  const entries = (journal ?? []).filter((e) => e.request?.pieces.includes(pieceId) && isEffectiveContact(e)).toSorted((a, b) => a.date.localeCompare(b.date));
  const old = entries.find((e) => e.request!.legacy);
  return [
    ...(old ? [{ at: null, channel: null, grouped: true, by: null }] : []),
    ...entries.filter((e) => !e.request!.legacy).map((e) => ({ at: e.date, channel: e.channel, grouped: e.request!.pieces.length > 1, by: e.author })),
  ];
}

const awaited = (d: Pick<RequiredDocument, "status">) => d.status === "manquant" || d.status === "refuse";

/** « J+3 »: when the office wants to be reminded about this document. Null once it arrived. */
export function claimReminderOf(journal: JournalEntry[] | undefined, piece: Pick<RequiredDocument, "id" | "status">): string | null {
  if (!awaited(piece)) return null;
  const last = (journal ?? []).filter((e) => e.request?.pieces.includes(piece.id) && isEffectiveContact(e)).reduce<JournalEntry | null>((a, b) => (a && a.date > b.date ? a : b), null);
  return last?.request?.remindAt ?? null;
}

/** The one task of the office for this student: what is still awaited among what was asked with a reminder. */
export function pieceReminderOf(s: { journal?: JournalEntry[]; requiredDocuments: ReadonlyArray<Pick<RequiredDocument, "id" | "status">> }): { at: string; pieces: string[] } | null {
  const due = s.requiredDocuments.flatMap((d) => { const at = claimReminderOf(s.journal, d); return at ? [{ id: d.id, at }] : []; });
  return due.length > 0 ? { at: due.map((d) => d.at).sort()[0], pieces: due.map((d) => d.id) } : null;
}

/** The paper report of the starting evaluation, kept with the student's files: joined to a quote or a contract. */
export const PAPER_EVALUATION_KEY = "evaluation-papier";
export const PAPER_EVALUATION_LABEL = "Compte rendu papier de l'évaluation de départ";

/** Address of the file of a document, a contract or an amendment: sent there (POST) and read there (GET). */
export const studentFileHref = (studentId: string, key: string, version?: string) => `/gestion/eleves/${studentId}/pieces/${key}${version ? `?version=${version}` : ""}`;

export type DossierPiece = {
  id: string;
  label: string;
  short: string;
  /** « CNI ou passeport en cours de validité », or why it is not asked for. */
  detail: string;
  priority: PiecePriority;
  need: PieceNeed["need"];
  /** « Exiger »: asked for by hand. */
  extra: boolean;
  status: DocumentStatus;
  rejectionReason: string | null;
  /** The file in force. Null: none (a paper copy leaves none), or an identity document the reader may not open. */
  file: PieceVersion | null;
  /** The versions it replaced, latest first. */
  formerFiles: PieceVersion[];
  receivedAt: string | null;
  checkedAt: string | null;
  checkedBy: string | null;
  sensitive: boolean;
  claims: PieceClaim[];
  remindAt: string | null;
};

/** What the line shows: a document already asked for is awaited, until it arrives or is refused again. */
export type PieceState = "a_reclamer" | "en_attente" | "a_controler" | "validee" | "a_corriger" | "non_requis" | "a_determiner";
export const PIECE_STATE_LABELS: Record<PieceState, string> = {
  a_reclamer: "À réclamer", en_attente: "En attente", a_controler: "À contrôler", validee: "Validée", a_corriger: "À corriger", non_requis: "Non requis", a_determiner: "À déterminer",
};
export function pieceStateOf(p: Pick<DossierPiece, "need" | "status" | "claims" | "checkedAt">): PieceState {
  if (p.need !== "requis") return p.need;
  if (p.status === "valide") return "validee";
  if (p.status === "en_verification") return "a_controler";
  const last = p.claims.at(-1);
  if (p.status === "refuse") return last?.at && (!p.checkedAt || last.at > p.checkedAt) ? "en_attente" : "a_corriger";
  return last ? "en_attente" : "a_reclamer";
}
/** Can be asked for: required, and nothing to check or already checked. */
export const isAwaited = (p: Pick<DossierPiece, "need" | "status">) => p.need === "requis" && awaited(p);

/** A line of « Pédagogie & parcours » or « Contrats & facturation »: the state comes from its own module. */
export type DossierStep = {
  id: "evaluation" | "livret" | "devis" | "contrat" | "acompte";
  label: string;
  detail: string;
  priority: PiecePriority;
  status: string;
  tone: "info" | "neutral" | "warning" | "success" | "danger";
  /** Null: does not count (the livret, or a step that no longer applies). */
  done: boolean | null;
  /** `blocked`: shown but closed, with the reason. */
  actions: Array<{ label: string; href: string } | { label: string; action: "contrat" | "livret" } | { label: string; blocked: string }>;
};

export type DossierCount = { done: number; total: number };
export type DossierCounts = { pieces: DossierCount & { notRequired: number; undecided: number }; training: DossierCount; money: DossierCount; all: DossierCount };

/** « 0 / 8 »: the documents asked for, the evaluation and the commercial steps. A deposit or a request validates nothing. */
export function countDossier(pieces: ReadonlyArray<Pick<DossierPiece, "need" | "status">>, training: ReadonlyArray<Pick<DossierStep, "done">>, money: ReadonlyArray<Pick<DossierStep, "done">>): DossierCounts {
  const required = pieces.filter((p) => p.need === "requis");
  const steps = (list: ReadonlyArray<Pick<DossierStep, "done">>): DossierCount => ({ done: list.filter((x) => x.done).length, total: list.filter((x) => x.done !== null).length });
  const [a, b, c] = [{ done: required.filter((p) => p.status === "valide").length, total: required.length }, steps(training), steps(money)];
  return {
    pieces: { ...a, notRequired: pieces.filter((p) => p.need === "non_requis").length, undecided: pieces.filter((p) => p.need === "a_determiner").length },
    training: b, money: c, all: { done: a.done + b.done + c.done, total: a.total + b.total + c.total },
  };
}

/** A request prepared but not confirmed yet: the message is open somewhere, nobody said whether it left. */
export type PendingClaim = { id: string; channel: string; message: string; subject: string; pieces: string[]; recipients: ReminderRecipient[]; published: boolean; by: string; at: string };

/** Largest profile photo. */
export const PHOTO_MAX_BYTES = 600 * 1024;

export type ClaimChannel = "sms" | "email";
export const CLAIM_CHANNEL_LABELS: Record<ClaimChannel, string> = { sms: "SMS", email: "E-mail" };

export const STAGE_LABELS = {
  archive: "Archivé", inactif: "Inactif", inscrit: "Inscrit", code: "En formation", conduite: "En formation", examen_planifie: "Examen planifié",
} as const;

export type StudentDossier = {
  studentId: string;
  fileReference: string;
  stage: keyof typeof STAGE_LABELS;
  /** « À compléter », like in the list: no NEPH yet, or a document missing or refused, unless marked « Actif » at the enrolment. */
  toComplete: boolean;
  /** Address of the profile photo, null without one. */
  photo: string | null;
  status: AntsStatus;
  /** Masked; the full number comes from revealNeph(). */
  nephMasked: string | null;
  ephotoCode: string | null;
  /** The nine documents in the order of the screen, then the extra ones the office asked for. */
  pieces: DossierPiece[];
  training: DossierStep[];
  money: DossierStep[];
  counts: DossierCounts;
  /** Extra documents that may still be asked for. */
  conditional: Array<{ id: ConditionalPieceId; label: string; hint: string; applies: boolean | null }>;
  /** `health` is null for who may not read it. */
  situation: { lodged: boolean | null; notFirstLicence: boolean; health: boolean | null };
  /** « Repris de la fiche élève ». */
  profile: { name: string; firstName: string; birthDate: string | null; birthPlace: string | null; training: string; address: string; contact: string };
  /** The student (or the guardian of a minor) can sign in to their own space. */
  portal: boolean;
  schoolName: string;
  recipients: Record<ClaimChannel, { recipients: ReminderRecipient[]; problem: string | null }>;
  /** Where the student deposits the documents. */
  depositPath: string;
  pending: PendingClaim | null;
  reminder: { at: string; pieces: string[]; due: boolean } | null;
  /** Null when the birth date is missing: it decides several documents. */
  age: number | null;
  validated: { by: string; at: string } | null;
  driving: { allowed: boolean; reason: string };
  /** Why an exam cannot be booked yet; empty: it can. */
  examBlockers: string[];
};

/**
 * What still prevents an exam from being booked (checked again by every booking). A document
 * received but not checked does not stop the student's reminders, but it does stop the exam.
 */
export function examBlockersOf(s: {
  profile: { neph: string | null };
  requiredDocuments: ReadonlyArray<Pick<RequiredDocument, "id" | "label" | "status">>;
  ants?: { ephotoCode?: string };
}): string[] {
  const blockers: string[] = [];
  if (!s.profile.neph) blockers.push("NEPH manquant");
  for (const d of s.requiredDocuments) {
    if (d.status === "valide") continue;
    if (d.id === "doc-ephoto" && !s.ants?.ephotoCode && d.status !== "en_verification") blockers.push("Code e-photo manquant");
    else blockers.push(`${publicPieceLabel(d)} · ${PIECE_STATUS_LABELS[d.status].toLowerCase()}`);
  }
  return blockers;
}

export const EXAM_BLOCKED = (blockers: string[]) => ({
  ok: false as const, code: "dossier_bloque", error: `Examen impossible à réserver : ${blockers.join(", ")}.`,
});
