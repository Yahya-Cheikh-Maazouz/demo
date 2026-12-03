"use client";

import { useId, type Ref } from "react";
import { Check, ChevronDown, CircleAlert, FolderOpen, ReceiptText, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { ADMIN_TOPIC_LABELS, MOTIF_LABELS } from "@/lib/planning-motifs";
import type { AdminTopic, LessonType } from "@/lib/types";
import { CATEGORY_STYLE, type MotifStyle } from "../motif-meta";

/** « Formation et examens », in the order of the spec (P5). */
const TRAINING_CARDS: Array<{ motif: LessonType; subtitle: string }> = [
  { motif: "conduite", subtitle: "Sur route ou sur piste" },
  { motif: "evaluation", subtitle: "Départ ou bilan d'étape" },
  { motif: "code", subtitle: "En salle ou entraînement" },
  { motif: "examen", subtitle: "Épreuve pratique ou théorique" },
  { motif: "examen_blanc", subtitle: "Mise en situation" },
  { motif: "rdv_pedagogique", subtitle: "Suivi de la formation" },
];

/** « Accueil et gestion »: both are the motif Administration, with their `adminTopic` (F-5). */
const DESK_CARDS: Array<{ topic: AdminTopic; subtitle: string; icon: LucideIcon }> = [
  { topic: "reglement", subtitle: "Paiement ou suivi administratif", icon: ReceiptText },
  { topic: "accueil", subtitle: "Contrat, ANTS ou documents", icon: FolderOpen },
];

/** Chip text of a chosen motif (Administration says which desk topic). */
export function motifChipLabel(motif: LessonType, adminTopic: AdminTopic): string {
  return motif === "administration" ? ADMIN_TOPIC_LABELS[adminTopic] : MOTIF_LABELS[motif];
}

type MotifPickerProps = {
  motifs: LessonType[];
  adminTopic: AdminTopic;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onToggleMotif: (motif: LessonType) => void;
  onToggleDesk: (topic: AdminTopic) => void;
  toggleRef: Ref<HTMLButtonElement>;
  error?: string;
};

function Card({
  selected,
  style,
  icon: Icon,
  title,
  subtitle,
  onClick,
}: {
  selected: boolean;
  /** Colours of the motif family, shared with the grid's cards and the legend. */
  style: MotifStyle;
  icon: LucideIcon;
  title: string;
  subtitle: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "flex min-h-14 w-full items-start gap-3 rounded-xl border border-l-4 px-3 py-2.5 text-left transition-colors",
        selected ? style.card : "border-line bg-surface hover:border-line-strong hover:bg-subtle",
      )}
    >
      <Icon className={cn("mt-0.5 size-5 shrink-0", style.text)} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-sm leading-tight font-semibold text-ink">{title}</span>
        <span className="mt-0.5 block text-xs text-ink-muted">{subtitle}</span>
      </span>
      {selected && <Check className="mt-0.5 size-4 shrink-0 text-ink" strokeWidth={2.5} aria-hidden />}
    </button>
  );
}

/**
 * Motif disclosure of the booking form (R01, V05): it starts empty (« Formation et examens »,
 * « Choisir un ou plusieurs motifs »); a click on a card toggles the motif and folds the list; the
 * chosen motifs show as chips on the toggle, principal first. Reopen to add or remove one. Several
 * motifs are allowed (Conduite + Code de la route keeps the driving resources).
 */
export function MotifPicker({ motifs, adminTopic, open, onOpenChange, onToggleMotif, onToggleDesk, toggleRef, error }: MotifPickerProps) {
  const id = useId();
  const panelId = `${id}-motifs`;
  const errorId = `${id}-error`;
  const deskId = `${id}-desk`;
  const chosen = motifs.map((motif) => motifChipLabel(motif, adminTopic));

  return (
    <div className="space-y-2">
      <button
        ref={toggleRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-describedby={error ? errorId : undefined}
        // A button cannot carry aria-invalid: the error is its description, and useFocusAfterError
        // brings the focus here (« Choisissez au moins un motif »).
        data-invalid={error ? true : undefined}
        onClick={() => onOpenChange(!open)}
        className={cn(
          "flex w-full items-center gap-3 rounded-xl border bg-surface px-3.5 py-2.5 text-left transition-colors hover:bg-subtle",
          error ? "border-danger" : open ? "border-brand" : "border-line-strong",
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-ink">
            Formation et examens
            <span className="sr-only"> : {chosen.length > 0 ? chosen.join(", ") : "aucun motif choisi"}</span>
          </span>
          <span className="mt-1.5 flex flex-wrap gap-1.5" aria-hidden>
            {chosen.length === 0 ? (
              <span className="text-sm text-ink-subtle">Choisir un ou plusieurs motifs</span>
            ) : (
              motifs.map((motif, index) => (
                <span
                  key={motif}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold text-ink",
                    index === 0 ? "border-line-strong bg-subtle" : "border-line bg-surface",
                  )}
                >
                  <span className={cn("size-2 shrink-0 rounded-full", CATEGORY_STYLE[motif].swatch)} />
                  {chosen[index]}
                </span>
              ))
            )}
          </span>
        </span>
        <ChevronDown className={cn("size-5 shrink-0 text-ink-subtle transition-transform", open && "rotate-180")} aria-hidden />
      </button>

      {error && (
        <p id={errorId} className="flex items-start gap-1.5 text-sm font-medium text-danger">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      )}

      <div id={panelId} hidden={!open} className="space-y-3 rounded-2xl border border-line bg-canvas p-3">
        <div role="group" aria-label="Formation et examens" className="grid gap-2 sm:grid-cols-2">
          {TRAINING_CARDS.map(({ motif, subtitle }) => (
            <Card
              key={motif}
              selected={motifs.includes(motif)}
              style={CATEGORY_STYLE[motif]}
              icon={CATEGORY_STYLE[motif].icon}
              title={MOTIF_LABELS[motif]}
              subtitle={subtitle}
              onClick={() => onToggleMotif(motif)}
            />
          ))}
        </div>
        <div role="group" aria-labelledby={deskId} className="space-y-2">
          <p id={deskId} className="eyebrow">
            Accueil et gestion
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {DESK_CARDS.map(({ topic, subtitle, icon }) => (
              <Card
                key={topic}
                selected={motifs.includes("administration") && adminTopic === topic}
                style={CATEGORY_STYLE.administration}
                icon={icon}
                title={ADMIN_TOPIC_LABELS[topic]}
                subtitle={subtitle}
                onClick={() => onToggleDesk(topic)}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
