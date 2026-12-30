// Staff API of the administrative file (« Élèves », « Dossier »): NEPH, ANTS status, e-photo code,
// supporting documents, search and export. Today it reads the in-memory mock (student-dossier.ts);
// tomorrow each function becomes an HTTP call to the backend.
//
// The full NEPH only leaves through revealNeph() (and the text summary), with "eleves.gerer".
// Identity documents need "documents.valider".

import { parseStudentQuery, selectStudents, trainingLabelOf } from "@/features/eleves/student-filters";
import { toCsv } from "@/lib/csv";
import { formatCurrency, formatDate, formatHours, formatTime, maskNeph } from "@/lib/format";
import { readStudentDirectory } from "@/lib/mock/student-directory";
import * as dossier from "@/lib/mock/student-dossier";
import { readPhoto } from "@/lib/mock/student-files";
import type { PaperEvaluationInput } from "@/lib/paper-evaluation";
import { can } from "@/lib/permissions";
import type { AntsStatus, ConditionalPieceId, StudentDossier, StudentSituation } from "@/lib/student-dossier";
import { studentBadges } from "@/lib/student-status";
import type { ActionResult, DocumentStatus } from "@/lib/types";
import { context, forbidden, ID, INVALID, readContext, write } from "./staff";

// ---------------------------------------------------------------------------
// Reads

export async function getStudentDossier(studentId: string): Promise<StudentDossier | null> {
  const { user, tenant, now } = await readContext("eleves.voir");
  return dossier.readDossier(tenant, studentId, now, user);
}

export async function getStudentPhoto(studentId: string): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  const { tenant, now } = await readContext("eleves.voir");
  return readPhoto(tenant, studentId, now);
}

export async function revealNeph(studentId: string): Promise<ActionResult<{ neph: string }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "eleves.gerer")) return forbidden("eleves.gerer");
  if (!ID.test(studentId)) return INVALID;
  const neph = dossier.readFullNeph(tenant, studentId, now);
  return neph ? { ok: true, data: { neph } } : { ok: false, code: "absent", error: "NEPH à renseigner." };
}

export type StudentSuggestion = { id: string; name: string; prospect: boolean };

/** Suggestions of the top bar: a name and nothing else. A number only matches with 3 digits or more. */
export async function searchStudents(q: string): Promise<StudentSuggestion[]> {
  const { user, tenant, now } = await context();
  if (!can(user, "eleves.voir") || typeof q !== "string" || q.trim().length < 2) return [];
  const { rows } = readStudentDirectory(tenant, now, false);
  return selectStudents(rows, { ...parseStudentQuery({}), q: q.slice(0, 80) }, can(user, "eleves.gerer"))
    .slice(0, 6)
    .map((row) => ({ id: row.id, name: `${row.firstName} ${row.lastName}`, prospect: row.prospect }));
}

/** The list as filtered on screen, or the ticked students. NEPH masked, amounts with their right. */
export async function exportStudents(params: Record<string, string>): Promise<{ fileName: string; content: string }> {
  const { user, tenant, now } = await readContext("eleves.voir");
  const { rows, showFinances } = readStudentDirectory(tenant, now, can(user, "finances.voir"));
  const ids = params.ids ? params.ids.split(",") : null;
  const { sort, direction, ...filters } = parseStudentQuery(params);
  const selected = ids
    ? selectStudents(rows, { ...parseStudentQuery({}), sort, direction }, false).filter((row) => ids.includes(row.id))
    : selectStudents(rows, { ...filters, sort, direction }, can(user, "eleves.gerer"));
  const header = [
    "Nom", "Prénom", "Dossier", "Formation", "Statut", "Heures effectuées", "Heures du forfait", "Prochaine leçon", "Moniteur référent",
    ...(showFinances ? ["Solde dû"] : []), "Financement", "NEPH", "Relances et blocages",
  ];
  return {
    fileName: "eleves-auto-ecole.csv",
    content: toCsv([
      header,
      ...selected.map((row) => [
        row.lastName, row.firstName, row.fileReference ?? "Prospect", trainingLabelOf(row), studentBadges(row, now.toISOString()).map((b) => b.label).join(" · "),
        formatHours(row.completedHours), row.packageHours === null ? (row.prospect ? "À renseigner" : "À déterminer") : formatHours(row.packageHours),
        row.nextLesson ? `${formatDate(row.nextLesson)} ${formatTime(row.nextLesson)}` : "Aucune",
        row.referent ? `${row.referent.firstName} ${row.referent.lastName}` : "Non affecté",
        ...(showFinances ? [formatCurrency(row.amountDue ?? 0)] : []), row.financer, row.neph ? maskNeph(row.neph) : "À renseigner",
        row.followUp.motives.map((m) => m.label).concat(row.blockers).join(" · "),
      ]),
    ]),
  };
}

/** Text file of the last saved state, null when the student is not in this school. */
export async function getDossierSummary(studentId: string): Promise<{ fileName: string; content: string } | null> {
  const { user, tenant, now } = await readContext("eleves.voir");
  return dossier.readDossierSummary(tenant, studentId, now, can(user, "eleves.gerer"));
}

// ---------------------------------------------------------------------------
// Mutations

export async function saveNeph(studentId: string, neph: string): Promise<ActionResult> {
  return write("eleves.gerer", [studentId], ({ tenant, user, now }) => dossier.writeNeph(tenant, user, studentId, neph, now));
}
export async function setAntsStatus(studentId: string, status: AntsStatus): Promise<ActionResult> {
  return write("eleves.gerer", [studentId], ({ tenant, actor, now }) => dossier.writeAntsStatus(tenant, actor, studentId, status, now));
}
export async function saveEphotoCode(studentId: string, code: string): Promise<ActionResult> {
  return write("eleves.gerer", [studentId], ({ tenant, actor, now }) => dossier.writeEphotoCode(tenant, actor, studentId, code, now));
}
export async function setPieceStatus(studentId: string, pieceId: string, status: DocumentStatus, reason = "", paper = false): Promise<ActionResult> {
  return write("documents.valider", [studentId, pieceId], ({ tenant, actor, now }): ActionResult => {
    const result = dossier.writePieceStatus(tenant, actor, studentId, pieceId, status, reason, now, paper);
    return result.ok ? { ok: true } : result;
  });
}
export async function requirePiece(studentId: string, pieceId: ConditionalPieceId): Promise<ActionResult> {
  return write("eleves.gerer", [studentId, pieceId], ({ tenant, actor, now }) => dossier.writeRequirePiece(tenant, actor, studentId, pieceId, now));
}
/** « Situation de l'élève ». The health box needs the right to handle that document. */
export async function setSituation(studentId: string, key: keyof StudentSituation, value: boolean): Promise<ActionResult> {
  return write("eleves.gerer", [studentId], ({ tenant, user, actor, now }) =>
    key === "health" && !can(user, "documents.valider") ? forbidden("documents.valider") : dossier.writeSituation(tenant, actor, studentId, key, value, now));
}
export async function saveBirthDate(studentId: string, birthDate: string): Promise<ActionResult> {
  return write("eleves.gerer", [studentId], ({ tenant, user, now }) => dossier.writeBirthDate(tenant, user, studentId, birthDate, now));
}
export async function savePaperEvaluation(studentId: string, input: PaperEvaluationInput): Promise<ActionResult> {
  return write("eleves.gerer", [studentId], ({ tenant, actor, now }) => dossier.writePaperEvaluation(tenant, actor, studentId, input, now));
}
export async function activateLivret(studentId: string): Promise<ActionResult> {
  return write("eleves.gerer", [studentId], ({ tenant, actor, now }) => dossier.writeActivateLivret(tenant, actor, studentId, now));
}
export async function validateDossier(studentId: string): Promise<ActionResult> {
  return write("documents.valider", [studentId], ({ tenant, actor, now }) => dossier.writeValidateDossier(tenant, actor, studentId, now));
}
export async function setStudentInactive(studentId: string, inactive: boolean): Promise<ActionResult> {
  return write("eleves.gerer", [studentId], ({ tenant, actor, now }) => dossier.writeInactive(tenant, actor, studentId, inactive, now));
}
