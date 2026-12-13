import { STUDENT_CONTRACT_STATE_LABELS } from "@/lib/contract-rules";
import { dayKey } from "@/lib/format";
import type { StudentDirectoryRow } from "@/lib/types";
import type { ReminderReason } from "./student-reminders";

export type StudentIssue = {
  key: string;
  label: string;
  tone: "danger" | "warning" | "info";
  reminder: ReminderReason | null;
};

function daysSince(date: string | null, now: string) {
  if (!date) return null;
  return Math.max(0, Math.floor((Date.parse(`${dayKey(now)}T00:00:00Z`) - Date.parse(`${dayKey(date)}T00:00:00Z`)) / 86_400_000));
}

/** Derive the list's visible alerts from the same current student record. */
export function studentIssues(row: StudentDirectoryRow, now: string, inactivityDays = 28): StudentIssue[] {
  if (row.archived) return [];
  const issues: StudentIssue[] = [];
  if (row.overdue) issues.push({ key: "impaye", label: "Paiement en retard", tone: "danger", reminder: "impaye" });
  else if (row.nextPaymentDueAt) issues.push({ key: "echeance", label: "Échéance à venir", tone: "info", reminder: "echeance" });
  if (row.lowCredit) issues.push({ key: "heures", label: "Forfait bientôt épuisé", tone: "warning", reminder: "heures" });
  if (row.documents.missing) issues.push({ key: "pieces-manquantes", label: `${row.documents.missing} pièce${row.documents.missing > 1 ? "s" : ""} manquante${row.documents.missing > 1 ? "s" : ""}`, tone: "warning", reminder: "pieces" });
  if (row.documents.refused) issues.push({ key: "pieces-refusees", label: "Pièce à remplacer", tone: "danger", reminder: "pieces" });
  if (row.documents.toReview) issues.push({ key: "pieces-a-controler", label: "Pièce à contrôler", tone: "info", reminder: "pieces" });
  if (!row.neph) issues.push({ key: "neph", label: row.nephStatus === "a_demander" ? "NEPH manquant" : "NEPH en attente", tone: "info", reminder: "neph" });
  if (row.contract.state !== "signe_verrouille") issues.push({ key: "contrat", label: STUDENT_CONTRACT_STATE_LABELS[row.contract.state], tone: "info", reminder: "contrat" });
  if (row.blocked) issues.push({ key: "blocage", label: "Réservation bloquée", tone: "danger", reminder: null });
  const inactiveFor = daysSince(row.lastLessonAt, now);
  if (!row.nextLesson && inactiveFor !== null && inactiveFor >= inactivityDays) {
    issues.push({ key: "inactivite", label: `Sans leçon depuis ${inactivityDays} jours`, tone: "warning", reminder: "inactivite" });
  }
  return issues;
}

/** Return the highest-priority reason for the single quick-follow-up action on the row. */
export function studentReminderReason(row: StudentDirectoryRow, now: string, inactivityDays = 28): ReminderReason | null {
  return studentIssues(row, now, inactivityDays).find((issue) => issue.reminder)?.reminder ?? null;
}

export function studentStatusOf(row: StudentDirectoryRow, now: string, inactivityDays = 28) {
  if (row.archived) return { label: "Archivé", tone: "neutral" as const };
  if (row.blocked) return { label: !row.neph ? "Bloqué · ANTS" : "Bloqué", tone: "danger" as const };
  const inactiveFor = daysSince(row.lastLessonAt, now);
  if (!row.nextLesson && inactiveFor !== null && inactiveFor >= inactivityDays) return { label: "Inactif", tone: "neutral" as const };
  if (studentIssues(row, now, inactivityDays).length > 0) return { label: "En attente", tone: "info" as const };
  return { label: "À jour", tone: "success" as const };
}
