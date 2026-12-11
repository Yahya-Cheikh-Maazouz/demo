// Colours and icons of the staff planning's motifs (legend, cards, month chips) and the status pill
// of a card (U01–U02). Labels and needs of the motifs: src/lib/planning-motifs.ts.

import {
  Ban,
  BookOpen,
  BriefcaseBusiness,
  CalendarCheck,
  CalendarClock,
  CarFront,
  CircleMinus,
  Clipboard,
  Clock,
  GraduationCap,
  Hourglass,
  Signature,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { MOTIF_LABELS, motifsOf, staffStatusLabel } from "@/lib/planning-motifs";
import type { Lesson, LessonType, PlanningLesson } from "@/lib/types";
import { FlagCheckered } from "../lesson-meta";
import type { LegendCategory } from "./agenda-range";

/**
 * Tailwind classes of a motif family. Written out in full so Tailwind finds them. `card`: soft
 * background, light border and the left border in the family colour.
 */
export type MotifStyle = {
  label: string;
  icon: LucideIcon;
  /** Legend swatch, accent bars. */
  swatch: string;
  /** Icon and accent text. */
  text: string;
  /** Soft background + borders of a card or chip. */
  card: string;
  /** Pressed legend button. */
  pressed: string;
};

export const CATEGORY_STYLE: Record<LegendCategory, MotifStyle> = {
  evaluation: {
    label: MOTIF_LABELS.evaluation,
    icon: Clipboard,
    swatch: "bg-motif-evaluation",
    text: "text-motif-evaluation",
    card: "bg-motif-evaluation-soft border-motif-evaluation/35 border-l-motif-evaluation",
    pressed: "bg-motif-evaluation-soft border-motif-evaluation ring-motif-evaluation/30",
  },
  conduite: {
    label: MOTIF_LABELS.conduite,
    icon: CarFront,
    swatch: "bg-motif-conduite",
    text: "text-motif-conduite",
    card: "bg-motif-conduite-soft border-motif-conduite/35 border-l-motif-conduite",
    pressed: "bg-motif-conduite-soft border-motif-conduite ring-motif-conduite/30",
  },
  code: {
    label: MOTIF_LABELS.code,
    icon: BookOpen,
    swatch: "bg-motif-code",
    text: "text-motif-code",
    card: "bg-motif-code-soft border-motif-code/45 border-l-motif-code",
    pressed: "bg-motif-code-soft border-motif-code ring-motif-code/30",
  },
  examen: {
    label: MOTIF_LABELS.examen,
    icon: GraduationCap,
    swatch: "bg-motif-examen",
    text: "text-motif-examen",
    card: "bg-motif-examen-soft border-motif-examen/35 border-l-motif-examen",
    pressed: "bg-motif-examen-soft border-motif-examen ring-motif-examen/30",
  },
  examen_blanc: {
    label: MOTIF_LABELS.examen_blanc,
    icon: FlagCheckered,
    swatch: "bg-motif-examen-blanc",
    text: "text-motif-examen-blanc",
    card: "bg-motif-examen-blanc-soft border-motif-examen-blanc/40 border-l-motif-examen-blanc border-dotted",
    pressed: "bg-motif-examen-blanc-soft border-motif-examen-blanc ring-motif-examen-blanc/30",
  },
  rdv_pedagogique: {
    label: MOTIF_LABELS.rdv_pedagogique,
    icon: Users,
    swatch: "bg-motif-rdv-pedagogique",
    text: "text-motif-rdv-pedagogique",
    card: "bg-motif-rdv-pedagogique-soft border-motif-rdv-pedagogique/35 border-l-motif-rdv-pedagogique",
    pressed: "bg-motif-rdv-pedagogique-soft border-motif-rdv-pedagogique ring-motif-rdv-pedagogique/30",
  },
  administration: {
    label: MOTIF_LABELS.administration,
    icon: BriefcaseBusiness,
    swatch: "bg-motif-administration",
    text: "text-motif-administration",
    card: "bg-motif-administration-soft border-motif-administration/35 border-l-motif-administration",
    pressed: "bg-motif-administration-soft border-motif-administration ring-motif-administration/30",
  },
  indisponibilite: {
    label: "Indisponibilité",
    icon: Ban,
    swatch: "bg-motif-indisponibilite",
    text: "text-motif-indisponibilite",
    card: "bg-motif-indisponibilite-soft border-motif-indisponibilite/40 border-l-motif-indisponibilite",
    pressed: "bg-motif-indisponibilite-soft border-motif-indisponibilite ring-motif-indisponibilite/30",
  },
};

/** Light diagonal hatching of the unavailability blocks (I02), from the grey motif token. */
export const HATCH_STYLE = {
  backgroundImage:
    "repeating-linear-gradient(135deg, color-mix(in oklab, var(--color-motif-indisponibilite) 16%, transparent) 0 5px, transparent 5px 11px)",
};

/** The lesson matches the legend filter: the principal motif or any other one (« chaque motif reste consultable »). */
export function lessonMatches(lesson: Pick<Lesson, "type" | "motifs">, category: LegendCategory | null): boolean {
  if (!category) return true;
  if (category === "indisponibilite") return false;
  return motifsOf(lesson).includes(category as LessonType);
}

/** Code alone, without an instructor: « En Salle », dashed card. */
export const isInRoom = (lesson: Pick<Lesson, "instructor">) => lesson.instructor === null;

/**
 * Cancelled lesson: its slot is free again, so it stays on the grid as a struck-through ghost. A
 * no-show (`noShow`, also "annule") is not one: the slot was used, the card stays normal with its
 * red « Absent » status.
 */
export const isCancelled = (lesson: Pick<Lesson, "status" | "noShow">) => lesson.status === "annule" && !lesson.noShow;

/** `short`: the grid card's one-line pill when the full label would not fit (the full one stays in its title and accessible name). */
export type CardStatus = { label: string; short?: string; icon: LucideIcon; className: string };

/**
 * Status pill of a card (U02): « Confirmé » green outline, « Effectué · signé » green with a check,
 * « Absent » red with a cross (« Absent · facturé » once hours were charged), « À replanifier » amber,
 * « À confirmer », « En attente de paiement », « Annulé » grey with a minus.
 * Every pill has its own background, so its text never sits on the motif tint (contrast ≥ 4.5:1).
 */
export function cardStatus(lesson: Pick<PlanningLesson, "displayStatus" | "noShow" | "presence" | "chargedHours" | "reservedBy">): CardStatus {
  const status = lesson.displayStatus;
  const label =
    status === "annule" && lesson.noShow && lesson.chargedHours ? "Absent · facturé"
    : status === "a_confirmer" && lesson.reservedBy?.source === "eleve" ? "Demande de l'élève à confirmer"
    : staffStatusLabel({ status, noShow: lesson.noShow, presence: lesson.presence });
  switch (status) {
    case "confirme":
      return { label, icon: CalendarCheck, className: "border border-success/60 bg-surface text-success" };
    case "effectue":
      return lesson.presence
        ? { label, icon: Signature, className: "bg-surface text-success" }
        : { label, short: "À signer", icon: Clock, className: "bg-warning-soft text-warning" };
    case "annule":
      return lesson.noShow
        ? { label, icon: X, className: "border border-danger/40 bg-danger-soft text-danger" }
        : { label, icon: CircleMinus, className: "bg-subtle text-ink-muted" };
    case "a_replanifier":
      return { label, icon: CalendarClock, className: "border border-warning/50 bg-warning-soft text-warning" };
    case "a_confirmer":
      return { label, short: "À confirmer", icon: Hourglass, className: "border border-dashed border-brand/60 bg-surface text-brand" };
    case "attente_paiement":
      return { label, short: "À payer", icon: Clock, className: "bg-warning-soft text-warning" };
  }
}

/**
 * Card frame by state: motif tint, amber for « À replanifier », dashed for « En Salle ». A cancelled
 * lesson is a ghost: no background (the free slot shows through) and a grey dashed outline.
 */
export function cardFrame(lesson: Pick<Lesson, "type" | "status" | "noShow" | "instructor">): string {
  if (lesson.status === "a_replanifier") return "bg-warning-soft border-warning/50 border-l-warning";
  if (isCancelled(lesson)) return "bg-transparent border-dashed border-line-strong";
  return CATEGORY_STYLE[lesson.type].card;
}
