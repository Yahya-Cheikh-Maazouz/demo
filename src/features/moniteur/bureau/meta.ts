// Labels, tones and small formatting rules of the « Vue Bureau ». Pure: safe on client and server.
// Every status carries a word and an icon: the colour is never the only signal.

import {
  Award,
  Ban,
  CalendarClock,
  CircleCheck,
  CircleX,
  GraduationCap,
  Hourglass,
  PenLine,
  Route,
  TabletSmartphone,
  Target,
  type LucideIcon,
} from "lucide-react";
import type { Tone } from "@/components/ui/tone";
import { dayKey, formatDayOfMonth, formatHours, formatMonthYear, formatRelativeDay, formatTime } from "@/lib/format";
import { addDays } from "@/lib/paris-time";
import type {
  FieldHours,
  FieldSource,
  OfficeLessonStatus,
  OfficeWeekFilter,
  PedagogicalAlertKind,
  SecretariatRequestKind,
  SecretariatRequestStatus,
  StudentBalanceLight,
  TabletSyncStatus,
  Vehicle,
} from "@/lib/types";

type Meta = { label: string; tone: Tone; icon: LucideIcon };

/** Status of a lesson in the Bureau week (M5). */
export const OFFICE_STATUS_META: Record<OfficeLessonStatus, Meta> = {
  a_confirmer: { label: "Demande à confirmer", tone: "brand", icon: Hourglass },
  a_preparer: { label: "À préparer", tone: "warning", icon: PenLine },
  prete: { label: "Prête pour la tablette", tone: "info", icon: TabletSmartphone },
  a_cloturer: { label: "À clôturer sur la tablette", tone: "warning", icon: PenLine },
  cloturee: { label: "Clôturée (signée)", tone: "success", icon: CircleCheck },
  annulee: { label: "Annulée", tone: "neutral", icon: Ban },
  // Taken out of the planning by an unavailability rule (vehicle, instructor, agency) until the office re-plans it.
  a_replanifier: { label: "À replanifier par le secrétariat", tone: "warning", icon: CalendarClock },
};

export const WEEK_FILTERS: Array<{ filter: OfficeWeekFilter; label: string }> = [
  { filter: "toutes", label: "Toutes" },
  { filter: "a_preparer", label: "À préparer" },
  { filter: "cloturees", label: "Clôturées" },
];

export const ALERT_ICONS: Record<PedagogicalAlertKind, LucideIcon> = {
  examen_proche: GraduationCap,
  affi_proche: Award,
  affi_a_signer: Award,
  rdv_prealable: CalendarClock,
  rdv_pedagogique: Route,
  a_consolider: Target,
};

/** The instructor's view of a balance: a light and a word, never hours nor euros (M2). */
export const BALANCE_TONES: Record<StudentBalanceLight["color"], Tone> = { vert: "success", orange: "warning", rouge: "danger" };

export const SOURCE_LABELS: Record<FieldSource, string> = { tablette: "Tablette terrain", bureau: "Bureau" };

export const REQUEST_KIND_LABELS: Record<SecretariatRequestKind, string> = {
  creneau_eleve: "Proposer un créneau élève",
  indisponibilite: "Déclarer une indisponibilité",
};

export const REQUEST_STATUS_META: Record<SecretariatRequestStatus, Meta> = {
  en_attente: { label: "En attente", tone: "warning", icon: Hourglass },
  validee: { label: "Validée par le bureau", tone: "success", icon: CircleCheck },
  refusee: { label: "Refusée", tone: "danger", icon: CircleX },
};

/** Noon UTC of a Paris day: an ISO string the date formatters read as that day. */
export const dayIso = (key: string) => `${key}T12:00:00Z`;

/** « Semaine du 23 au 28 novembre 2026 » (Monday to Saturday). */
export function weekTitle(monday: string): string {
  const saturday = addDays(monday, 5);
  const from = dayIso(monday);
  const to = dayIso(saturday);
  const sameMonth = monday.slice(0, 7) === saturday.slice(0, 7);
  const end = `${formatDayOfMonth(to)} ${formatMonthYear(to).toLowerCase()}`;
  if (sameMonth) return `Semaine du ${formatDayOfMonth(from)} au ${end}`;
  const sameYear = monday.slice(0, 4) === saturday.slice(0, 4);
  const start = sameYear ? `${formatDayOfMonth(from)} ${formatMonthYear(from).toLowerCase().replace(/\s\d{4}$/, "")}` : `${formatDayOfMonth(from)} ${formatMonthYear(from).toLowerCase()}`;
  return `Semaine du ${start} au ${end}`;
}

/** « 19 h / 28 h », « 19 h / — » when the evaluated hours are unknown (M3). */
export function hoursRatio(hours: FieldHours): string {
  return `${formatHours(hours.done)} / ${hours.evaluated === null ? "—" : formatHours(hours.evaluated)}`;
}

/** Share of the evaluated hours already done (0–100), or null without evaluated hours. */
export function hoursShare(hours: FieldHours): number | null {
  if (hours.evaluated === null || hours.evaluated <= 0) return null;
  return Math.min(100, Math.round((hours.done / hours.evaluated) * 100));
}

/** « Clio V · boîte manuelle · GH-482-PL ». */
export function vehicleLabel(vehicle: Vehicle): string {
  return `${vehicle.label} · boîte ${vehicle.gearbox === "automatique" ? "automatique" : "manuelle"} · ${vehicle.plate}`;
}

/** « aujourd'hui à 08:12 », « hier à 18:40 », « le jeudi 19 novembre à 08:12 ». */
export function atTimeLabel(iso: string, nowIso: string): string {
  const day = formatRelativeDay(iso, nowIso);
  const word = day === "Aujourd'hui" || day === "Hier" || day === "Demain" ? day.toLowerCase() : `le ${day.toLowerCase()}`;
  return `${word} à ${formatTime(iso)}`;
}

/** « 1 action », « 3 actions ». */
export const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

/**
 * What the server knows of the instructor's tablet (M4): « Tablette : synchronisée aujourd'hui à
 * 08:12 », the operations it still had to send and the conflicts the office has to settle.
 */
export function tabletStatusView(tablet: TabletSyncStatus, nowIso: string): { tone: Tone; title: string; details: string[] } {
  if (!tablet.lastSyncAt) {
    return {
      tone: "neutral",
      title: "Tablette : pas encore synchronisée",
      details: ["Ouvrez la vue Terrain sur votre tablette avec du réseau : votre semaine s'y enregistre pour le hors-ligne."],
    };
  }
  const details: string[] = [];
  if (tablet.device) details.push(tablet.device);
  if (tablet.reportedPending > 0) {
    const at = tablet.reportedAt ? ` (${atTimeLabel(tablet.reportedAt, nowIso)})` : "";
    details.push(`${plural(tablet.reportedPending, "action restait", "actions restaient")} à envoyer depuis la tablette${at}`);
  }
  if (tablet.openConflicts > 0) {
    details.push(`${plural(tablet.openConflicts, "conflit de synchronisation", "conflits de synchronisation")} à arbitrer par le secrétariat`);
  }
  const syncedDay = dayKey(tablet.lastSyncAt);
  const today = dayKey(nowIso);
  const stale = syncedDay < addDays(today, -1);
  const warn = stale || tablet.reportedPending > 0 || tablet.openConflicts > 0;
  return { tone: warn ? "warning" : "success", title: `Tablette : synchronisée ${atTimeLabel(tablet.lastSyncAt, nowIso)}`, details };
}

