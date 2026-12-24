// Administrative file of a student (ANTS registration, supporting documents): wording and shapes
// shared by the server and the browser. The data lives in src/lib/mock/student-dossier.ts.

import type { DocumentStatus, PieceVersion, RequiredDocument } from "@/lib/types";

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
  en_verification: "Reçu",
  valide: "Contrôlé",
  refuse: "À remplacer",
};

/** Asked according to the student's situation (« Exiger »); the three others are asked from everybody. */
export const conditionalPieces = [
  { id: "doc-assr", label: "Attestation ASSR 2 ou ASR", hint: "Moins de 21 ans", sensitive: false },
  { id: "doc-jdc", label: "Certificat de JDC", hint: "De 17 à 25 ans, nationalité française", sensitive: false },
  { id: "doc-accord", label: "Accord du représentant légal", hint: "Élève mineur", sensitive: false },
  { id: "doc-hebergement", label: "Attestation d’hébergement", hint: "Élève hébergé par un tiers", sensitive: false },
  { id: "doc-hebergeant", label: "Pièce d’identité de l’hébergeant", hint: "Avec l’attestation d’hébergement", sensitive: true },
  { id: "doc-recensement", label: "Attestation de recensement", hint: "De 16 à 18 ans, avant la JDC", sensitive: false },
] as const;
export type ConditionalPieceId = (typeof conditionalPieces)[number]["id"];

/** Null: the age does not decide (lodging), the office does. */
export function pieceAppliesAt(id: ConditionalPieceId, age: number): boolean | null {
  if (id === "doc-assr") return age < 21;
  if (id === "doc-jdc") return age >= 17 && age <= 25;
  if (id === "doc-accord") return age < 18;
  if (id === "doc-recensement") return age >= 16 && age < 18;
  return null;
}

/** Asked at the enrolment: the documents of everybody, and those the age does not rule out. */
export function askedAtEnrolment(documentId: string, age: number): boolean {
  const piece = conditionalPieces.find((p) => p.id === documentId);
  return !piece || pieceAppliesAt(piece.id, age) !== false;
}

/** Address of the file of a document, a contract or an amendment: sent there (POST) and read there (GET). */
export const studentFileHref = (studentId: string, key: string, version?: string) => `/gestion/eleves/${studentId}/pieces/${key}${version ? `?version=${version}` : ""}`;

export type DossierPiece = {
  id: string;
  label: string;
  description: string;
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
};

export const STAGE_LABELS = {
  archive: "Archivé", inactif: "Inactif", inscrit: "Inscrit", code: "En formation", conduite: "En formation", examen_planifie: "Examen planifié",
} as const;

export type StudentDossier = {
  studentId: string;
  fileReference: string;
  stage: keyof typeof STAGE_LABELS;
  status: AntsStatus;
  /** Masked; the full number comes from revealNeph(). */
  nephMasked: string | null;
  ephotoCode: string | null;
  pieces: DossierPiece[];
  conditional: Array<{ id: ConditionalPieceId; label: string; hint: string; applies: boolean | null; required: boolean }>;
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
    else blockers.push(`${d.label} · ${d.status === "en_verification" ? "à contrôler" : d.status === "refuse" ? "à remplacer" : "à fournir"}`);
  }
  return blockers;
}

export const EXAM_BLOCKED = (blockers: string[]) => ({
  ok: false as const, code: "dossier_bloque", error: `Examen impossible à réserver : ${blockers.join(", ")}.`,
});
