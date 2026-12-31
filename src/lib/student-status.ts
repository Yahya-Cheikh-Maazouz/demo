// What the « Élèves » list says about a row: its two status badges and its reminders and blocks.

import { STUDENT_CONTRACT_STATE_LABELS } from "@/lib/contract-rules";
import { isEffectiveContact, reminderTones } from "@/lib/student-reminders";
import type { StudentDirectoryRow } from "@/lib/types";

export type RowBadge = { label: string; tone: "success" | "warning" | "danger" | "info" | "neutral" };

/** A sent reminder counts as « en cours » this long after its transmission. */
const FOLLOW_UP_DAYS = 7;

export const isActiveStudent = (row: StudentDirectoryRow) => !row.archived && !row.inactive && !row.prospect;
const incomplete = (row: StudentDirectoryRow) => row.prospect || (!row.markedActive && (!row.neph || row.documents.missing + row.documents.refused > 0));

/** One badge per reason or block; « Dossier à jour » when there is none. */
export function studentIssues(row: StudentDirectoryRow): RowBadge[] {
  if (row.archived) return [];
  if (row.prospect) {
    return [
      { label: "NEPH manquant", tone: "danger" },
      { label: "Contrat à créer", tone: "warning" },
      { label: "Dossier incomplet", tone: "warning" },
    ];
  }
  const { motives } = row.followUp;
  const issues: RowBadge[] = motives.map((m) => ({
    // The amount first: at the end, a narrow column would cut it into another one.
    label: m.label.replace(/^Impayé · (.+)$/, "$1 en retard").replace(/^Échéance à venir · (.+)$/, "$1 à venir"), tone: reminderTones[m.reason] === "danger" ? "danger" : "warning",
  }));
  // Below the reminder threshold, a late payment is still a late payment.
  if (row.overdue && !motives.some((m) => m.reason === "impaye")) issues.unshift({ label: "Paiement en retard", tone: "danger" });
  if (row.contract.state === "a_creer" || row.contract.state === "brouillon") issues.push({ label: STUDENT_CONTRACT_STATE_LABELS[row.contract.state], tone: "warning" });
  for (const label of row.blockers) {
    if (!issues.some((i) => i.label === label)) issues.push({ label, tone: "danger" });
  }
  return issues.length > 0 ? issues : [{ label: "Dossier à jour", tone: "success" }];
}

/** « Actif / À jour »: where the file stands, then what is expected. */
export function studentBadges(row: StudentDirectoryRow, now: string): RowBadge[] {
  if (row.archived) return [{ label: "Archivé", tone: "neutral" }];
  const { last, motives } = row.followUp;
  const reminded = last !== null && isEffectiveContact(last) && Date.parse(now) - Date.parse(last.date) < FOLLOW_UP_DAYS * 86_400_000;
  return [
    row.inactive ? { label: "Inactif", tone: "neutral" } : incomplete(row) ? { label: "À compléter", tone: "warning" } : { label: "Actif", tone: "success" },
    row.blockers.length > 0
      ? { label: "Bloqué", tone: "danger" }
      : reminded && motives.length > 0
        ? { label: "Relance en cours", tone: "warning" }
        : studentIssues(row)[0].tone === "success" ? { label: "À jour", tone: "success" } : { label: "Attente", tone: "info" },
  ];
}

/** Nothing is ever proposed for a prospect or an archived file; an inactive student may still owe something. */
export const canBeReminded = (row: StudentDirectoryRow) => !row.archived && !row.prospect && row.followUp.motives.length > 0;
