// Mock of the backend for the administrative file of a student: ANTS status, NEPH, e-photo code,
// supporting documents, validation, availability of the file. Every change leaves one line in the
// student's journal (the only history) and one in the audit log. Pages go through src/lib/api.

import { formatDate, formatTime, maskNeph } from "@/lib/format";
import {
  ANTS_STATUS_LABELS,
  antsStatuses,
  conditionalPieces,
  examBlockersOf,
  PIECE_STATUS_LABELS,
  pieceAppliesAt,
  type AntsStatus,
  type ConditionalPieceId,
  type DossierPiece,
  type StudentDossier,
} from "@/lib/student-dossier";
import type { JournalEntry } from "@/lib/student-reminders";
import type { ActionResult, DocumentStatus, RequiredDocument, User } from "@/lib/types";
import { fileReferenceOf, readStudentContractSummary } from "./contracts";
import { pipelineStatusOf } from "./dashboard";
import { readEvaluationStatus } from "./evaluation";
import { ageAt, fullName, logAudit, nextId, tenantState, type StudentRecord, type TenantState } from "./store";
import { versionsOf } from "./student-files";
import { writeUpdateStudent } from "./students-admin";

const NOT_FOUND = { ok: false as const, code: "introuvable", error: "Élève introuvable." };
const NO_PIECE = { ok: false as const, code: "introuvable", error: "Pièce introuvable." };

/** One line in the student's journal and in the school's audit log. */
export function traceStudent(t: TenantState, s: StudentRecord, actor: string, now: Date, entry: Pick<JournalEntry, "category" | "label" | "result"> & Partial<JournalEntry>) {
  (s.journal ??= []).unshift({ id: nextId(t, "journal"), date: now.toISOString(), channel: "Bureau", author: actor, message: "", ...entry });
  logAudit(t, actor, "eleves", `${fullName(s.profile)} · ${entry.label} · ${entry.result}`, now);
}

function antsStatusOf(s: StudentRecord): AntsStatus {
  if (s.profile.neph) return "valide";
  return s.ants?.status ?? (s.profile.nephStatus === "a_demander" ? "a_constituer" : "en_instruction");
}

const ageOf = (s: StudentRecord, now: Date) => (/^\d{4}-\d{2}-\d{2}/.test(s.profile.birthDate ?? "") ? ageAt(s.profile.birthDate, now) : null);

export function readDossier(tenantSlug: string, studentId: string, now: Date, canSeeIdentity: boolean): StudentDossier | null {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return null;
  const age = ageOf(s, now);
  const evaluated = readEvaluationStatus(tenantSlug, studentId, now) === "validee";
  const driven = t.lessons.some((l) => l.studentId === studentId && l.status === "effectue");
  return {
    studentId,
    fileReference: fileReferenceOf(t, studentId),
    stage: s.profile.archived ? "archive" : s.inactive ? "inactif" : pipelineStatusOf(t, s, t.lessons.filter((l) => l.studentId === studentId), now),
    status: antsStatusOf(s),
    nephMasked: s.profile.neph ? maskNeph(s.profile.neph) : null,
    ephotoCode: s.ants?.ephotoCode ?? null,
    pieces: s.requiredDocuments.map((d): DossierPiece => {
      const files = d.sensitive && !canSeeIdentity ? [] : versionsOf(s, d.id);
      return {
        id: d.id, label: d.label, description: d.description, status: d.status, rejectionReason: d.rejectionReason ?? null,
        file: files.find((v) => v.id === d.fileId) ?? null, formerFiles: files.filter((v) => v.id !== d.fileId).reverse(),
        receivedAt: d.uploadedAt ?? null, checkedAt: d.checkedAt ?? null, checkedBy: d.checkedBy ?? null, sensitive: d.sensitive,
      };
    }),
    conditional: conditionalPieces.map(({ id, label, hint }) => ({
      id, label, hint, applies: age === null ? null : pieceAppliesAt(id, age), required: s.requiredDocuments.some((d) => d.id === id),
    })),
    age,
    validated: s.ants?.validated ?? null,
    driving: evaluated
      ? { allowed: true, reason: "Évaluation initiale validée et archivée" }
      : driven
        ? { allowed: true, reason: "Formation à la conduite déjà commencée" }
        : { allowed: false, reason: "Évaluation initiale à valider" },
    examBlockers: examBlockersOf(s),
  };
}

export function readFullNeph(tenantSlug: string, studentId: string, now: Date): string | null {
  return tenantState(tenantSlug, now).students.get(studentId)?.profile.neph ?? null;
}

export function writeNeph(tenantSlug: string, actor: User, studentId: string, neph: string, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return NOT_FOUND;
  if (!neph.trim()) return { ok: false, code: "invalide", error: "Saisissez les 12 chiffres du NEPH." };
  const before = s.profile.neph;
  const saved = writeUpdateStudent(tenantSlug, actor, studentId, { neph }, now);
  if (!saved.ok) return { ...saved, error: saved.fieldErrors?.neph ?? saved.error };
  if (saved.data.profile.neph !== before) {
    traceStudent(t, s, fullName(actor), now, { category: "Dossier", label: before ? "NEPH corrigé" : "NEPH enregistré", result: ANTS_STATUS_LABELS.valide });
  }
  return { ok: true };
}

export function writeAntsStatus(tenantSlug: string, actor: string, studentId: string, status: AntsStatus, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return NOT_FOUND;
  if (!antsStatuses.includes(status)) return { ok: false, code: "invalide", error: "Statut inconnu." };
  if (status === "valide" && !s.profile.neph) return { ok: false, code: "neph", error: "Saisissez le NEPH : c’est lui qui valide le dossier ANTS." };
  if (status !== "valide" && s.profile.neph) return { ok: false, code: "etat", error: "Le NEPH est attribué : le dossier ANTS est validé." };
  if (status === antsStatusOf(s)) return { ok: true };
  s.ants = { ...s.ants, status };
  s.profile = { ...s.profile, nephStatus: status === "valide" ? "attribue" : status === "a_constituer" ? "a_demander" : "demande_en_cours" };
  traceStudent(t, s, actor, now, { category: "Dossier", label: "Statut ANTS modifié", result: ANTS_STATUS_LABELS[status] });
  return { ok: true };
}

/** The length of the code depends on the photographer or booth: letters and digits, nothing more is assumed. */
export function writeEphotoCode(tenantSlug: string, actor: string, studentId: string, code: string, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return NOT_FOUND;
  const clean = code.replace(/[\s.-]/g, "").toUpperCase();
  if (!/^[A-Z0-9]{4,40}$/.test(clean)) return { ok: false, code: "invalide", error: "Saisissez le code imprimé sur la planche : lettres et chiffres, sans autre signe." };
  if (clean === s.ants?.ephotoCode) return { ok: true };
  s.ants = { ...s.ants, ephotoCode: clean };
  const piece = s.requiredDocuments.find((d) => d.id === "doc-ephoto");
  if (piece && piece.status !== "valide") Object.assign(piece, { status: "en_verification", uploadedAt: now.toISOString(), rejectionReason: undefined });
  traceStudent(t, s, actor, now, { category: "Dossier", label: "Code e-photo enregistré", result: piece ? PIECE_STATUS_LABELS[piece.status] : "Enregistré" });
  return { ok: true };
}

/** `paper`: « Marquer reçue », the copy handed in at the office. No file is created, and one sent before is no longer the one in force. */
export function writePieceStatus(
  tenantSlug: string, actor: string, studentId: string, pieceId: string, status: DocumentStatus, reason: string, now: Date, paper = false,
): ActionResult<{ document: RequiredDocument }> {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  const piece = s?.requiredDocuments.find((d) => d.id === pieceId);
  if (!s || !piece) return NO_PIECE;
  if (!(status in PIECE_STATUS_LABELS)) return { ok: false, code: "invalide", error: "État inconnu." };
  if (status === piece.status) return { ok: true, data: { document: piece } };
  if (status === "valide" && piece.status !== "en_verification") return { ok: false, code: "etat", error: "Marquez d’abord la pièce comme reçue, puis contrôlez-la." };
  if (status === "refuse" && reason.trim().length < 5) return { ok: false, code: "motif", error: "Indiquez ce qui ne va pas : l’élève le verra." };
  // Listed among the versions before its name leaves the document: nothing received is ever lost.
  versionsOf(s, pieceId);
  piece.status = status;
  piece.rejectionReason = status === "refuse" ? reason.trim().slice(0, 300) : undefined;
  if (status === "en_verification") piece.uploadedAt = now.toISOString();
  if (status === "manquant") piece.uploadedAt = undefined;
  if (status === "manquant" || paper) Object.assign(piece, { fileName: undefined, fileId: undefined });
  piece.checkedAt = now.toISOString();
  piece.checkedBy = actor;
  // A document that is no longer valid takes the validation of the whole file away.
  if (status !== "valide" && s.ants?.validated) s.ants = { ...s.ants, validated: undefined };
  traceStudent(t, s, actor, now, { category: "Dossier", label: paper ? `${piece.label} · remise en main propre` : piece.label, result: PIECE_STATUS_LABELS[status], message: piece.rejectionReason ?? "" });
  return { ok: true, data: { document: piece } };
}

/** « Exiger »: adds the document once. */
export function writeRequirePiece(tenantSlug: string, actor: string, studentId: string, pieceId: ConditionalPieceId, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return NOT_FOUND;
  const piece = conditionalPieces.find((p) => p.id === pieceId);
  if (!piece) return NO_PIECE;
  if (s.requiredDocuments.some((d) => d.id === pieceId)) return { ok: true };
  const age = ageOf(s, now);
  if (age === null) return { ok: false, code: "naissance", error: "Complétez la date de naissance : elle détermine les pièces à demander." };
  if (pieceAppliesAt(pieceId, age) === false) return { ok: false, code: "sans_objet", error: `Cette pièce ne concerne pas cet élève (${piece.hint.toLowerCase()} ; âge actuel : ${age} ans).` };
  if (pieceId === "doc-hebergeant" && !s.requiredDocuments.some((d) => d.id === "doc-hebergement")) {
    return { ok: false, code: "etat", error: "Exigez d’abord l’attestation d’hébergement." };
  }
  s.requiredDocuments.push({ id: piece.id, label: piece.label, description: `${piece.hint}.`, status: "manquant", sensitive: piece.sensitive, requestedAt: now.toISOString() });
  if (s.ants?.validated) s.ants = { ...s.ants, validated: undefined };
  traceStudent(t, s, actor, now, { category: "Dossier", label: piece.label, result: "Exigée" });
  return { ok: true };
}

/** « Valider le dossier »: refused with the list of what is missing. */
export function writeValidateDossier(tenantSlug: string, actor: string, studentId: string, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return NOT_FOUND;
  if (s.ants?.validated) return { ok: false, code: "etat", error: `Dossier déjà validé par ${s.ants.validated.by} le ${formatDate(s.ants.validated.at)}.` };
  const missing = examBlockersOf(s);
  if (readStudentContractSummary(t, studentId, now).state !== "signe_verrouille") missing.push("Contrat de formation à signer");
  if (missing.length > 0) return { ok: false, code: "incomplet", error: `À régler avant la validation : ${missing.join(", ")}.` };
  s.ants = { ...s.ants, validated: { by: actor, at: now.toISOString() } };
  traceStudent(t, s, actor, now, { category: "Dossier", label: "Dossier validé", result: "Complet" });
  return { ok: true };
}

export function writeInactive(tenantSlug: string, actor: string, studentId: string, inactive: boolean, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return NOT_FOUND;
  if (s.profile.archived) return { ok: false, code: "etat", error: "Ce dossier est archivé." };
  if (Boolean(s.inactive) === inactive) return { ok: true };
  s.inactive = inactive ? { by: actor, at: now.toISOString() } : undefined;
  traceStudent(t, s, actor, now, { category: "Dossier", label: inactive ? "Passage en inactif" : "Élève réactivé", result: inactive ? "Inactif" : "Actif" });
  return { ok: true };
}

/** Nothing is deleted: the file and its history stay readable. */
export function writeArchived(tenantSlug: string, actor: string, studentId: string, archived: boolean, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return NOT_FOUND;
  if (s.profile.archived === archived) return { ok: true };
  s.profile = { ...s.profile, archived };
  traceStudent(t, s, actor, now, { category: "Dossier", label: archived ? "Dossier archivé" : "Dossier désarchivé", result: archived ? "Archivé" : "Actif" });
  return { ok: true };
}

/** « Télécharger le récapitulatif »: plain UTF-8 text, from the last saved state. */
export function readDossierSummary(tenantSlug: string, studentId: string, now: Date, canSeeNeph: boolean): { fileName: string; content: string } | null {
  const dossier = readDossier(tenantSlug, studentId, now, false);
  const s = tenantState(tenantSlug, now).students.get(studentId);
  if (!dossier || !s) return null;
  const { profile: p } = s;
  const stamp = (iso: string) => `${formatDate(iso)} à ${formatTime(iso)}`;
  const neph = p.neph ? (canSeeNeph ? p.neph : maskNeph(p.neph)) : "À renseigner";
  const lines = [
    `Dossier ANTS n° ${dossier.fileReference}`,
    `Édité le ${stamp(now.toISOString())}`,
    "",
    `Élève : ${fullName(p)}`,
    `Date de naissance : ${p.birthDate ? formatDate(p.birthDate) : "À renseigner"}`,
    `Formation : ${p.licence}`,
    `NEPH : ${neph}`,
    `Statut ANTS : ${ANTS_STATUS_LABELS[dossier.status]}`,
    `Code e-photo : ${dossier.ephotoCode ? "Enregistré" : "À renseigner"}`,
    "",
    "Pièces",
    ...dossier.pieces.map((d) => `- ${d.label} : ${PIECE_STATUS_LABELS[d.status]}${d.checkedAt ? ` (${stamp(d.checkedAt)}, ${d.checkedBy})` : d.receivedAt ? ` (${stamp(d.receivedAt)})` : ""}`),
    "",
    dossier.examBlockers.length ? `Examen bloqué : ${dossier.examBlockers.join(", ")}` : "Examen : aucun blocage administratif",
  ];
  return { fileName: `dossier-ants-${dossier.fileReference}.txt`, content: `\uFEFF${lines.join("\r\n")}\r\n` };
}
