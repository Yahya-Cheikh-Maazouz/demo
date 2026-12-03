"use client";

import type { ReactNode } from "react";
import { CircleCheck, CirclePause, Info } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { formatDate, formatDateLong, formatTime } from "@/lib/format";
import { UNAVAILABILITY_MOTIF_LABELS, UNAVAILABILITY_TEMPORALITY_LABELS } from "@/lib/planning-motifs";
import type { Planning, PlanningUnavailability, UnavailabilityRule } from "@/lib/types";
import { RuleActions } from "./rule-actions";
import { instructorName, officeLabel, ruleConditions, ruleResources, ruleWhen } from "./rule-format";

type UnavailabilityRuleDialogProps = {
  open: boolean;
  onClose: () => void;
  /** The grey block that was clicked (one day of a rule, or an instructor's own leave). */
  occurrence: PlanningUnavailability | null;
  planning: Planning;
  /** "planning.indisponibilites". */
  canManage: boolean;
  onEdit: (rule: UnavailabilityRule) => void;
  onDone: (message: string) => void;
};

/**
 * Opened by a click on an unavailability block (F-8, I02): the rule behind it — motif, resources,
 * state, this occurrence, temporality, dates, hours, conditions, who changed it — and, with the
 * right, « Modifier », « Désactiver » / « Réactiver », « Supprimer la règle ». A leave declared
 * from the instructor space has no rule: it is shown read-only.
 */
export function UnavailabilityRuleDialog({ open, onClose, occurrence, planning, canManage, onEdit, onDone }: UnavailabilityRuleDialogProps) {
  const rule = occurrence?.ruleId ? (planning.unavailabilityRules.find((r) => r.id === occurrence.ruleId) ?? null) : null;
  const title = rule ? occurrenceTitle(rule) : (occurrence?.motifLabel ?? "Indisponibilité");
  const resources = rule ? ruleResources(rule, planning) : occurrence ? occurrenceResources(occurrence, planning) : "";
  const closeButton = (
    <Button variant="secondary" onClick={onClose}>
      Fermer
    </Button>
  );

  return (
    <Dialog open={open && occurrence !== null} onClose={onClose} title={title} description={resources} className="sm:max-w-xl!">
      {occurrence && (
        <>
          <dl className="divide-y divide-line rounded-2xl border border-line text-sm">
            {rule && (
              <Row label="État">
                {rule.active ? (
                  <Badge tone="success" icon={CircleCheck}>
                    Active
                  </Badge>
                ) : (
                  <Badge tone="neutral" icon={CirclePause}>
                    Désactivée
                  </Badge>
                )}
              </Row>
            )}
            <Row label="Ce créneau">
              {formatDateLong(occurrence.start)} · {occurrence.allDay ? "toute la journée" : `${formatTime(occurrence.start)}–${formatTime(occurrence.end)}`}
            </Row>
            {rule && (
              <>
                <Row label="Temporalité">{UNAVAILABILITY_TEMPORALITY_LABELS[rule.temporality]}</Row>
                <Row label="Dates et horaires">{ruleWhen(rule)}</Row>
                {rule.detail && <Row label="Précision du motif">{rule.detail}</Row>}
                <Row label="Conditions">
                  {ruleConditions(rule) ? (
                    <>
                      <span className="font-semibold">Sous conditions</span> : les rendez-vous {ruleConditions(rule)} restent autorisés.
                    </>
                  ) : (
                    "Aucune : la règle bloque tous les rendez-vous de ces ressources."
                  )}
                </Row>
                <Row label="Historique">
                  Créée par {rule.createdBy || "l'auto-école"}
                  {rule.createdAt && ` le ${formatDate(rule.createdAt)}`}
                  {rule.updatedAt && rule.updatedAt !== rule.createdAt && (
                    <>
                      <br />
                      Modifiée par {rule.updatedBy} le {formatDate(rule.updatedAt)}
                    </>
                  )}
                </Row>
              </>
            )}
            {!rule && occurrence.detail && <Row label="Précision">{occurrence.detail}</Row>}
          </dl>

          {!rule && (
            <p className="mt-4 flex items-start gap-2 text-sm text-ink-muted">
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
              {occurrence.ruleId
                ? "Cette règle n'existe plus : rechargez le planning."
                : "Absence déclarée depuis l'espace moniteur : elle se gère depuis cet espace, pas depuis les règles du planning."}
            </p>
          )}

          {rule && canManage ? (
            <RuleActions rule={rule} planning={planning} onEdit={onEdit} onDone={onDone} layout="dialog" closeButton={closeButton} />
          ) : (
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{closeButton}</div>
          )}
        </>
      )}
    </Dialog>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-0.5 px-3.5 py-2.5 sm:grid-cols-[9.5rem_1fr] sm:gap-3">
      <dt className="font-semibold text-ink-muted">{label}</dt>
      <dd className="text-ink">{children}</dd>
    </div>
  );
}

/** Title: the rule's motif (its detail has its own line). */
function occurrenceTitle(rule: UnavailabilityRule): string {
  return UNAVAILABILITY_MOTIF_LABELS[rule.motif];
}

/** Resources of a block without a rule (an instructor's own leave). */
function occurrenceResources(occurrence: PlanningUnavailability, planning: Pick<Planning, "instructors" | "vehicles">): string {
  const instructor = occurrence.instructorId ? planning.instructors.find((i) => i.id === occurrence.instructorId) : undefined;
  const vehicle = occurrence.vehicleId ? planning.vehicles.find((v) => v.id === occurrence.vehicleId) : undefined;
  const parts = [instructor ? instructorName(instructor) : null, vehicle?.label ?? null, occurrence.office ? officeLabel(occurrence.office) : null];
  return parts.filter(Boolean).join(" et ");
}
