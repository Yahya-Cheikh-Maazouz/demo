"use client";

import { useId, useState } from "react";
import { Building2, CalendarRange, Car, ChevronRight, CircleCheck, CirclePause, History, Lock, ShieldCheck, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import { dayKey } from "@/lib/format";
import type { Planning, UnavailabilityRule } from "@/lib/types";
import { RuleActions } from "./rule-actions";
import { ruleConditions, ruleEnded, ruleMotif, ruleResources, ruleWhen } from "./rule-format";

type UnavailabilityRulesProps = {
  planning: Planning;
  /** "planning.indisponibilites": « Modifier », « Désactiver » / « Réactiver », « Supprimer la règle ». */
  canManage: boolean;
  onEdit: (rule: UnavailabilityRule) => void;
  onDone: (message: string) => void;
};

/**
 * « Règles d'indisponibilité (N) » under the grid (I01 Administration): every rule of the school,
 * active ones first, with its state, resources, motif, dates or repetition and conditions, and —
 * with the right — « Modifier », « Désactiver » / « Réactiver », « Supprimer la règle ».
 */
export function UnavailabilityRules({ planning, canManage, onEdit, onDone }: UnavailabilityRulesProps) {
  const [open, setOpen] = useState(false);
  const regionId = useId();
  const rules = [...planning.unavailabilityRules].sort((a, b) => Number(b.active) - Number(a.active));
  const today = dayKey(planning.now);
  const count = planning.unavailabilityRules.length;

  return (
    <section aria-labelledby={`${regionId}-titre`} className="mt-6">
      <h2 id={`${regionId}-titre`} className="text-base">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={regionId}
          onClick={() => setOpen((value) => !value)}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line-strong bg-surface px-3.5 text-sm font-bold text-ink shadow-card transition-colors hover:bg-subtle"
        >
          <ChevronRight className={cn("size-4 shrink-0 transition-transform", open && "rotate-90")} aria-hidden />
          <Lock className="size-4 shrink-0 text-ink-subtle" aria-hidden />
          Règles d&apos;indisponibilité ({count})
        </button>
      </h2>

      <div id={regionId} hidden={!open} className="mt-3">
        {count === 0 ? (
          <p className="rounded-2xl border border-dashed border-line-strong bg-surface px-4 py-5 text-sm text-ink-muted">
            Aucune règle d&apos;indisponibilité.
            {canManage && " Utilisez « + Indisponibilité » au-dessus du planning pour bloquer un moniteur, un véhicule ou l'agence."}
          </p>
        ) : (
          <>
            {!canManage && (
              <p className="mb-3 text-sm text-ink-muted">
                Vous consultez ces règles. Les modifier demande le droit « Créer, modifier et désactiver une règle d&apos;indisponibilité ».
              </p>
            )}
            <ul className="divide-y divide-line overflow-hidden rounded-3xl border border-line/80 bg-surface shadow-card">
              {rules.map((rule) => (
                <RuleRow key={rule.id} rule={rule} planning={planning} today={today} canManage={canManage} onEdit={onEdit} onDone={onDone} />
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}

function RuleRow({
  rule,
  planning,
  today,
  canManage,
  onEdit,
  onDone,
}: {
  rule: UnavailabilityRule;
  planning: Planning;
  today: string;
  canManage: boolean;
  onEdit: (rule: UnavailabilityRule) => void;
  onDone: (message: string) => void;
}) {
  const conditions = ruleConditions(rule);
  const ResourceIcon = rule.resource === "agence" ? Building2 : rule.resource === "vehicule" ? Car : UserRound;
  return (
    <li className={cn("px-4 py-4 sm:px-5", !rule.active && "bg-subtle/50")}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <p className={cn("font-bold text-ink", !rule.active && "text-ink-muted")}>{ruleMotif(rule)}</p>
          <p className="mt-1 flex items-start gap-1.5 text-sm text-ink-muted">
            <ResourceIcon className="mt-0.5 size-4 shrink-0 text-ink-subtle" aria-hidden />
            <span>{ruleResources(rule, planning)}</span>
          </p>
          <p className="mt-0.5 flex items-start gap-1.5 text-sm text-ink-muted">
            <CalendarRange className="mt-0.5 size-4 shrink-0 text-ink-subtle" aria-hidden />
            <span>{ruleWhen(rule)}</span>
          </p>
          {conditions && (
            <p className="mt-0.5 flex items-start gap-1.5 text-sm text-ink-muted">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-ink-subtle" aria-hidden />
              <span>
                <span className="font-semibold text-ink">Sous conditions :</span> les rendez-vous {conditions} restent autorisés.
              </span>
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {rule.active ? (
            <Badge tone="success" icon={CircleCheck}>
              Active
            </Badge>
          ) : (
            <Badge tone="neutral" icon={CirclePause}>
              Désactivée
            </Badge>
          )}
          {ruleEnded(rule, today) && (
            <Badge tone="neutral" icon={History}>
              Passée
            </Badge>
          )}
        </div>
      </div>
      {canManage && <RuleActions rule={rule} planning={planning} onEdit={onEdit} onDone={onDone} layout="row" />}
    </li>
  );
}
