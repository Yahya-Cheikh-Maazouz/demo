// French labels of the offline-first engine: the queue (« File d'attente »), the last sync time and
// the device name reported to the office (« Tablette : synchronisée aujourd'hui à 08:12 »).

import { dayKey, formatDate, formatHours, formatTime } from "@/lib/format";
import { FIELD_CANCEL_REASONS, mockExamTotal } from "@/lib/pedagogy";
import type { FieldOperation, FieldSnapshot } from "@/lib/types";

const TYPE_LABELS: Record<FieldOperation["type"], string> = {
  LESSON_CHECKIN: "Début de séance",
  REMC_SKILL_UPDATE: "Livret REMC",
  SCHEMA_SAVE: "Schéma",
  LESSON_COMPLETE_AND_SIGN: "Clôture signée",
  LESSON_CANCEL_FIELD: "Annulation terrain",
  OBSERVATION_SAVE: "Observations",
  MOCK_EXAM_SAVE: "Examen blanc",
  EVALUATION_PRACTICAL_VALIDATE: "Évaluation de départ",
  SCHEDULE_CONFLICT_WITHDRAW: "Retrait d'une saisie",
};

export function operationTypeLabel(type: FieldOperation["type"]): string {
  return TYPE_LABELS[type];
}

const decimal = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

/** « Clôture signée · Léa Fontaine · 1,5 h ». `snapshot` gives the names (the payloads carry ids only). */
export function describeOperation(operation: FieldOperation, snapshot: FieldSnapshot | null): string {
  const lessonId = operation.payload.lessonId;
  const lesson = lessonId ? snapshot?.lessons.find((l) => l.id === lessonId) : undefined;
  const studentId = "studentId" in operation.payload ? operation.payload.studentId : lesson?.studentId;
  const student = studentId ? snapshot?.students.find((s) => s.id === studentId) : undefined;
  const who = student ? `${student.firstName} ${student.lastName}` : lesson ? `${lesson.student.firstName} ${lesson.student.lastName}` : null;
  const parts = [TYPE_LABELS[operation.type]];
  switch (operation.type) {
    case "LESSON_COMPLETE_AND_SIGN":
      if (who) parts.push(who);
      parts.push(formatHours(operation.payload.durationHours));
      break;
    case "LESSON_CANCEL_FIELD":
      parts.push(FIELD_CANCEL_REASONS.find((r) => r.id === operation.payload.reason)?.label ?? "Motif inconnu");
      if (who) parts.push(who);
      break;
    case "REMC_SKILL_UPDATE": {
      const n = operation.payload.changes.length;
      parts.push(`${n} niveau${n > 1 ? "x" : ""}`);
      if (who) parts.push(who);
      break;
    }
    case "SCHEMA_SAVE":
      parts[0] = `Schéma « ${operation.payload.title || "sans titre"} »`;
      if (who) parts.push(who);
      break;
    case "MOCK_EXAM_SAVE":
      parts.push(`${decimal.format(mockExamTotal(operation.payload.scores))} / 31`);
      if (who) parts.push(who);
      break;
    case "EVALUATION_PRACTICAL_VALIDATE":
      parts.push(`${formatHours(operation.payload.finalHours)} à fixer`);
      if (who) parts.push(who);
      break;
    default:
      if (who) parts.push(who);
  }
  if (lesson && operation.type !== "LESSON_COMPLETE_AND_SIGN") parts.push(`leçon de ${formatTime(lesson.start)}`);
  return parts.join(" · ");
}

/** « aujourd'hui à 08:12 », « hier à 18:40 », « le 22 novembre 2026 à 18:40 », « jamais ». `clock`: SyncState.clock. */
export function formatLastSync(iso: string | null, clock: string): string {
  if (!iso) return "jamais";
  const diff = Math.round((Date.parse(`${dayKey(clock)}T00:00:00Z`) - Date.parse(`${dayKey(iso)}T00:00:00Z`)) / 86_400_000);
  const day = diff === 0 ? "aujourd'hui" : diff === 1 ? "hier" : `le ${formatDate(iso)}`;
  return `${day} à ${formatTime(iso)}`;
}

/** Device name reported with each sync (shown in the Bureau's header). Never an identifier. */
export function deviceLabel(): string {
  if (typeof navigator === "undefined") return "Navigateur";
  const ua = navigator.userAgent;
  if (/iPad/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1)) return "iPad";
  if (/iPhone|iPod/.test(ua)) return "iPhone";
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? "Téléphone Android" : "Tablette Android";
  return "Ordinateur";
}
