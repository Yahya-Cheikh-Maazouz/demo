// Mock of the file storage of a student's administrative file: every version received for a document,
// a contract or an amendment. New bytes are grouped by school, deposit month, student and category;
// the student's record keeps their metadata. Rights are checked by src/lib/api/student-files.ts.

import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { CONTRACT_STATUS_LABELS } from "@/lib/contract-rules";
import { dayKey } from "@/lib/format";
import { FILE_ORIGINS, PAPER_EVALUATION_KEY, PAPER_EVALUATION_LABEL, PIECE_STATUS_LABELS, publicPieceLabel } from "@/lib/student-dossier";
import type { ActionResult, PieceVersion, RequiredDocument } from "@/lib/types";
import { studentPaperOf } from "./contracts";
import { saveDemoState } from "./persist";
import { fullName, logAudit, nextId, tenantState, type StudentRecord } from "./store";

const STATE = process.env.DEMO_STATE_FILE ?? ".data/demo-state.bin";
/** Empty: nothing is kept on disk (tests), the bytes stay in memory. */
const DIR = STATE && join(dirname(STATE), "pieces");
const memory = new Map<string, Uint8Array>();
export const VERSION_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function storagePath(tenantSlug: string, at: string, studentId: string, category: string, id: string): string {
  const safe = (value: string) => value.replace(/[^a-z0-9_-]/gi, "_").slice(0, 80) || "inconnu";
  // Legacy demo entries may have no deposit timestamp or file bytes; their old flat path still gets checked.
  const deposited = Number.isFinite(Date.parse(at)) ? dayKey(at) : "0000-00-00";
  return join(safe(tenantSlug), deposited.slice(0, 4), deposited.slice(5, 7), "eleves", safe(studentId), safe(category), id);
}

function categoryOf(key: string, paperLabel?: string): string {
  if (key.startsWith("doc-")) return "justificatifs";
  if (key === PAPER_EVALUATION_KEY) return "evaluations";
  if (paperLabel?.startsWith("Avenant ")) return "avenants";
  if (paperLabel?.startsWith("Contrat ")) return "contrats";
  return "autres-documents";
}

function storeBytes(id: string, bytes: Uint8Array, relativePath?: string): void {
  if (!DIR) return void memory.set(id, bytes);
  const path = join(/* turbopackIgnore: true */ DIR, relativePath ?? id);
  mkdirSync(/* turbopackIgnore: true */ dirname(path), { recursive: true, mode: 0o700 });
  writeFileSync(/* turbopackIgnore: true */ `${path}.tmp`, bytes, { mode: 0o600 });
  renameSync(/* turbopackIgnore: true */ `${path}.tmp`, path);
}

function dropBytes(id: string, relativePath?: string): void {
  if (DIR) {
    if (relativePath) rmSync(join(/* turbopackIgnore: true */ DIR, relativePath), { force: true });
    rmSync(join(/* turbopackIgnore: true */ DIR, id), { force: true });
  }
  else memory.delete(id);
}

function readBytes(id: string, relativePath?: string): Uint8Array | null {
  if (!VERSION_ID.test(id)) return null;
  if (!DIR) return memory.get(id) ?? null;
  for (const path of [relativePath ? join(/* turbopackIgnore: true */ DIR, relativePath) : null, join(/* turbopackIgnore: true */ DIR, id)]) {
    if (!path) continue;
    try {
      return readFileSync(path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  return null;
}

const kindOfName = (name: string): PieceVersion["kind"] => (/\.jpe?g$/i.test(name) ? "jpg" : /\.png$/i.test(name) ? "png" : "pdf");

/** To read only: a document that no longer applies takes no new file, but keeps its own. */
const anyDocumentOf = (s: StudentRecord, key: string) => [...s.requiredDocuments, ...(s.formerPieces ?? [])].find((d) => d.id === key);

/** Every version of a document, oldest first. A deposit older than the storage only has its name: it is listed too. */
export function versionsOf(s: StudentRecord, key: string): PieceVersion[] {
  const doc = anyDocumentOf(s, key);
  if (doc?.fileName && !doc.fileId) {
    doc.fileId = `depot-${key}`;
    ((s.files ??= {})[key] ??= []).push({ id: doc.fileId, fileName: doc.fileName, kind: kindOfName(doc.fileName), size: 0, at: doc.uploadedAt ?? "", by: fullName(s.profile), origin: "eleve" });
  }
  return s.files?.[key] ?? [];
}

export type FileInput = {
  /** Chosen by the browser: the same one for a retry, which is then not stored twice. */
  version: string;
  /** The version on screen (null: none), so that a deposit made meanwhile is not replaced unseen. Undefined: not checked. */
  replaces?: string | null;
  fileName: string;
  kind: PieceVersion["kind"];
  bytes: Uint8Array;
};

type Failure = { ok: false; code: string; error: string };
const refused = (code: string, error: string): Failure => ({ ok: false, code, error });

function whyLocked(s: StudentRecord, key: string, doc: RequiredDocument | undefined, paper: ReturnType<typeof studentPaperOf>): Failure | null {
  if (s.profile.archived) return refused("archive", "Ce dossier est archivé : il se consulte, il ne change plus.");
  if (doc) return doc.status === "valide" ? refused("deja_valide", "Cette pièce est validée. Passez-la « À corriger » pour recevoir une nouvelle version.") : null;
  // Replaced whenever needed: the earlier versions stay in the file.
  if (key === PAPER_EVALUATION_KEY) return null;
  if (!paper) return refused("introuvable", "Document introuvable dans ce dossier.");
  if (paper.status === "a_signer") return null;
  return refused("verrouille", paper.status === "signe_verrouille"
    ? "Ce document est signé et verrouillé. Toute modification passe par un avenant."
    : `Ce document est au statut « ${CONTRACT_STATUS_LABELS[paper.status]} » : un exemplaire signé se joint une fois le document à signer.`);
}

/** Stores one file for one document. The success is only returned once the file and its record are on disk. */
export function writeFile(tenantSlug: string, by: Pick<PieceVersion, "by" | "origin">, studentId: string, key: string, input: FileInput, now: Date): ActionResult<{ version: PieceVersion }> {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return refused("introuvable", "Élève introuvable.");
  if (!VERSION_ID.test(input.version)) return refused("invalide", "Envoi illisible. Rechargez la page.");
  const doc = s.requiredDocuments.find((d) => d.id === key);
  const paper = doc ? null : studentPaperOf(t, studentId, key);
  const known = versionsOf(s, key);
  const same = known.find((v) => v.id === input.version);
  if (same) return { ok: true, data: { version: same } };
  const locked = whyLocked(s, key, doc, paper);
  if (locked) return locked;
  const current = doc ? (doc.fileId ?? null) : (known.at(-1)?.id ?? null);
  if (input.replaces !== undefined && input.replaces !== current) return refused("modifie", "Un autre fichier est arrivé entre-temps pour ce document. Vérifiez-le, puis recommencez si besoin.");

  const version: PieceVersion = { id: input.version, fileName: input.fileName, kind: input.kind, size: input.bytes.length, at: now.toISOString(), ...by };
  const destination = storagePath(tenantSlug, version.at, studentId, categoryOf(key, paper?.label), version.id);
  const before = { doc: doc && { ...doc }, ants: s.ants, journal: s.journal };
  try {
    storeBytes(version.id, input.bytes, destination);
  } catch (error) {
    console.error("Fichier non enregistré :", error);
    return refused("stockage", "Le fichier n'a pas pu être enregistré. Rien n'a changé : réessayez.");
  }
  (s.files ??= {})[key] = [...known, version];
  if (doc) {
    Object.assign(doc, { status: "en_verification", fileId: version.id, fileName: version.fileName, uploadedAt: version.at, rejectionReason: undefined, checkedAt: undefined, checkedBy: undefined });
    // As for any document no longer checked: the validation of the whole file falls.
    if (s.ants?.validated) s.ants = { ...s.ants, validated: undefined };
  }
  const label = `${doc ? publicPieceLabel(doc) : (paper?.label ?? PAPER_EVALUATION_LABEL)} · ${known.length > 0 ? "nouvelle version déposée" : "fichier déposé"}`;
  const result = doc ? PIECE_STATUS_LABELS.en_verification : "Exemplaire joint";
  s.journal = [{ id: nextId(t, "journal"), date: version.at, category: "Dossier", label, channel: by.origin === "bureau" ? "Bureau" : FILE_ORIGINS[by.origin], author: by.by, result, message: version.fileName }, ...(s.journal ?? [])];
  if (!saveDemoState()) {
    s.files[key] = known;
    if (doc) Object.assign(doc, { fileId: undefined, fileName: undefined, uploadedAt: undefined }, before.doc);
    s.ants = before.ants;
    s.journal = before.journal;
    dropBytes(version.id, destination);
    return refused("stockage", "Le fichier n'a pas pu être enregistré. Rien n'a changé : réessayez.");
  }
  logAudit(t, by.by, "eleves", `${fullName(s.profile)} · ${label} · ${version.fileName}`, now);
  return { ok: true, data: { version } };
}

/** A version of a document of this student; the one in force when none is named. Null: nothing to give. */
export function readFile(tenantSlug: string, studentId: string, key: string, versionId: string | null, now: Date): { label: string; version: PieceVersion; bytes: Uint8Array | null } | null {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return null;
  const doc = anyDocumentOf(s, key);
  const report = key === PAPER_EVALUATION_KEY;
  const label = doc?.label ?? (report ? PAPER_EVALUATION_LABEL : studentPaperOf(t, studentId, key)?.label);
  const versions = versionsOf(s, key);
  const version = versions.find((v) => v.id === (versionId ?? (report ? versions.at(-1)?.id : doc?.fileId)));
  if (!label || !version) return null;
  const bytes = readBytes(version.id, storagePath(tenantSlug, version.at, studentId, categoryOf(key, label), version.id));
  // Only the deposits of the demo data may lack their content; anything else is a loss to report.
  if (!bytes && version.size > 0) throw new Error(`Contenu absent pour la version ${version.id}`);
  return { label, version, bytes };
}

/** Keeps a profile photo already checked. A new photo has a new id, so a new address. */
export function storePhoto(bytes: Uint8Array, contentType: string): NonNullable<StudentRecord["photo"]> {
  const id = crypto.randomUUID();
  storeBytes(id, bytes);
  return { id, contentType };
}

export function replacePhoto(s: StudentRecord, photo: StudentRecord["photo"]): void {
  if (s.photo) dropBytes(s.photo.id);
  s.photo = photo;
}

export function readPhoto(tenantSlug: string, studentId: string, now: Date): { bytes: Uint8Array; contentType: string } | null {
  const photo = tenantState(tenantSlug, now).students.get(studentId)?.photo;
  const bytes = photo && readBytes(photo.id);
  return bytes ? { bytes, contentType: photo.contentType } : null;
}

/** Identity documents: the label tells the API which right to ask for. */
export function isSensitiveFile(tenantSlug: string, studentId: string, key: string, now: Date): boolean {
  const s = tenantState(tenantSlug, now).students.get(studentId);
  return (s && anyDocumentOf(s, key)?.sensitive) ?? false;
}
