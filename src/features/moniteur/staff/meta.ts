// Staff side of the instructors' « Bureau » and tablet (client feedback of 23 Nov 2026, M8, M12,
// M14): labels of the instructors' requests to the secretariat and of the tablets' sync conflicts,
// as the gestion home « À traiter » shows them. Pure: safe on the client and the server. Every
// status carries a word and an icon, never only a colour.

import {
  Building2,
  CalendarClock,
  CalendarOff,
  CalendarPlus,
  CircleCheck,
  CircleX,
  Hourglass,
  Scale,
  TabletSmartphone,
  UserCheck,
  type LucideIcon,
} from "lucide-react";
import type { Tone } from "@/components/ui/tone";
import { agendaHref } from "@/features/planning/agenda/agenda-range";
import { dayKey, formatDateLong, formatTimeRange } from "@/lib/format";
import { PLANNING_PERMISSIONS } from "@/lib/permissions";
import type {
  FieldConflictCode,
  FieldOperationType,
  Permission,
  SecretariatRequestKind,
  SecretariatRequestStatus,
  SyncConflict,
  SyncConflictDecision,
} from "@/lib/types";

type Meta = { label: string; tone: Tone; icon: LucideIcon };

/** « Valider ou refuser cette demande demande le droit « Créer un rendez-vous simple ou une série ». » */
export function missingRightText(action: string, permission: Permission): string {
  const label = PLANNING_PERMISSIONS.find((p) => p.key === permission)?.label ?? "de gérer le planning";
  return `${action} demande le droit « ${label} ».`;
}

export const REQUEST_KIND_META: Record<SecretariatRequestKind, { label: string; icon: LucideIcon }> = {
  creneau_eleve: { label: "Créneau proposé pour un élève", icon: CalendarPlus },
  indisponibilite: { label: "Indisponibilité du moniteur", icon: CalendarOff },
};

/** The secretariat's reading of a request (the instructor reads « Validée par le bureau »). */
export const REQUEST_STATUS_META: Record<SecretariatRequestStatus, Meta> = {
  en_attente: { label: "En attente", tone: "warning", icon: Hourglass },
  validee: { label: "Validée", tone: "success", icon: CircleCheck },
  refusee: { label: "Refusée", tone: "danger", icon: CircleX },
};

export const CONFLICT_CODE_META: Record<FieldConflictCode, Meta & { hint: string }> = {
  CONFLICT_REVIEW: {
    label: "À arbitrer",
    tone: "warning",
    icon: Scale,
    hint: "Le bureau avait déjà traité cette leçon : rien n'a été écrasé. Choisissez la version à garder.",
  },
  SCHEDULE_UPDATED_BY_OFFICE: {
    label: "Leçon modifiée par le bureau",
    tone: "info",
    icon: CalendarClock,
    hint: "La leçon a été déplacée ou annulée au bureau après la dernière synchronisation de la tablette. C'est au moniteur de confirmer ou de retirer sa saisie depuis la tablette : rien n'est appliqué d'ici là.",
  },
};

/** What the tablet sent, in words (« Clôture et double signature »). */
export const OPERATION_LABELS: Record<FieldOperationType, string> = {
  LESSON_CHECKIN: "Début de séance",
  REMC_SKILL_UPDATE: "Niveaux du livret REMC",
  SCHEMA_SAVE: "Schéma pédagogique",
  LESSON_COMPLETE_AND_SIGN: "Clôture et double signature",
  LESSON_CANCEL_FIELD: "Annulation signalée sur le terrain",
  OBSERVATION_SAVE: "Observation de séance",
  MOCK_EXAM_SAVE: "Examen blanc",
  EVALUATION_PRACTICAL_VALIDATE: "Validation de l'évaluation de départ",
  SCHEDULE_CONFLICT_WITHDRAW: "Saisie retirée par le moniteur",
};

export const RESOLUTION_META: Record<SyncConflictDecision | "repris_par_moniteur" | "retire_par_moniteur", Meta> = {
  garder_bureau: { label: "Version du bureau conservée", tone: "neutral", icon: Building2 },
  accepter_tablette: { label: "Version de la tablette appliquée", tone: "success", icon: TabletSmartphone },
  repris_par_moniteur: { label: "Confirmé par le moniteur", tone: "info", icon: UserCheck },
  retire_par_moniteur: { label: "Retiré par le moniteur", tone: "neutral", icon: CircleX },
};

/** What accepting the tablet's version changes, by operation (shown before the decision). */
export function acceptConsequence(conflict: Pick<SyncConflict, "operation" | "student">): string {
  const student = conflict.student ? `${conflict.student.firstName} ${conflict.student.lastName}` : "l'élève";
  switch (conflict.operation.type) {
    case "LESSON_COMPLETE_AND_SIGN":
      return `La durée réelle et les signatures de la tablette remplacent la clôture du bureau : les heures consommées et le solde de ${student} sont recalculés.`;
    case "LESSON_CANCEL_FIELD":
      return `La leçon est annulée avec le motif saisi sur le terrain, et la règle d'heures de ce motif s'applique au solde de ${student}.`;
    case "REMC_SKILL_UPDATE":
      return `Les niveaux saisis sur la tablette remplacent ceux du livret de ${student}.`;
    case "LESSON_CHECKIN":
      return "Le début de séance saisi sur la tablette est enregistré.";
    case "EVALUATION_PRACTICAL_VALIDATE":
      return `Les notes du bilan pratique et le volume saisis sur la tablette valident la fiche d'évaluation de ${student} (si elle est encore à valider).`;
    default:
      return "La saisie de la tablette est enregistrée dans le dossier de l'élève.";
  }
}

/** « Jeudi 26 novembre · 14:00 – 18:00 ». */
export function whenLabel(slot: { start: string; end: string }): string {
  return `${formatDateLong(slot.start)} · ${formatTimeRange(slot.start, slot.end)}`;
}

/** The staff planning on the day of `iso`, filtered on one instructor. */
export function planningDayHref(iso: string, instructorId: string): string {
  return agendaHref({ view: "jour", date: dayKey(iso), instructor: instructorId });
}

/** « 1 leçon », « 3 leçons ». */
export const lessonsCount = (count: number) => `${count} ${count > 1 ? "leçons" : "leçon"}`;
