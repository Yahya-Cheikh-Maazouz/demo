"use client";

// « Où le contrat est-il conclu ? », the same choice at steps 4 and 5: saved as soon as it is made.
// A choice waiting for the server, or that did not reach it, stays displayed and blocks the
// signature; `rev` counts the choices so that a late answer never replaces a newer one.

import { useEffect, useRef, useState } from "react";
import { Building2, CircleCheck, Home, Laptop, Loader2, RotateCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CONCLUSION_MODE_LABELS, CONCLUSION_MODES, CONCLUSION_QUESTION, withdrawalApplies } from "@/lib/contract-rules";
import type { ContractConclusionMode, TrainingContract } from "@/lib/types";
import { chooseConclusionModeAction } from "../actions";
import { ChoiceCards } from "./form-bits";

const MODE_ICONS: Record<ContractConclusionMode, typeof Building2> = { locaux: Building2, distance: Laptop, hors_etablissement: Home };

const MODE_HINTS: Record<ContractConclusionMode, string> = {
  locaux: "Signé à l'agence : pas de délai de rétractation.",
  distance: "Signé en ligne, sans rencontre à l'agence : rétractation de 14 jours imprimée au contrat.",
  hors_etablissement: "Signé ailleurs qu'à l'agence (domicile, salon…) : rétractation de 14 jours imprimée au contrat.",
};

type Choice = { mode: ContractConclusionMode; rev: number; error: string | null };

export type Conclusion = {
  mode: ContractConclusionMode | null;
  saving: boolean;
  failed: string | null;
  choose: (mode: ContractConclusionMode) => void;
};

export function useConclusion(contract: Pick<TrainingContract, "id" | "conclusionMode" | "conclusionRev">): Conclusion {
  const [choice, setChoice] = useState<Choice | null>(null);
  const lastRev = useRef(0);
  // The choice made here counts until the server has it, or has a newer one.
  const pending = choice && choice.rev > contract.conclusionRev ? choice : null;

  async function choose(mode: ContractConclusionMode) {
    const rev = Math.max(lastRev.current, contract.conclusionRev) + 1;
    lastRev.current = rev;
    setChoice({ mode, rev, error: null });
    const result = await chooseConclusionModeAction(contract.id, mode, rev).catch(() => ({ ok: false, message: "Le serveur n'a pas répondu : votre choix n'est pas enregistré." }));
    if (!result.ok) setChoice((current) => (current?.rev === rev ? { ...current, error: result.message ?? "Choix non enregistré." } : current));
  }

  return { mode: pending?.mode ?? contract.conclusionMode, saving: pending !== null && pending.error === null, failed: pending?.error ?? null, choose };
}

type ConclusionPickerProps = {
  conclusion: Conclusion;
  editable: boolean;
  /** Reached by a link to this anchor: the choices come into view and take the focus. */
  focusOnAnchor?: string;
  /** The quote was ticked « vente à distance »: only a hint, the choice is made here. */
  suggestRemote?: boolean;
};

export function ConclusionPicker({ conclusion, editable, focusOnAnchor, suggestRemote = false }: ConclusionPickerProps) {
  const { mode, saving, failed, choose } = conclusion;
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!focusOnAnchor || window.location.hash !== `#${focusOnAnchor}`) return;
    ref.current?.scrollIntoView({ block: "center" });
    const radios = ref.current?.querySelectorAll<HTMLInputElement>('input[type="radio"]');
    ([...(radios ?? [])].find((r) => r.checked) ?? radios?.[0])?.focus({ preventScroll: true });
  }, [focusOnAnchor]);

  return (
    <div ref={ref} data-conclusion className="space-y-2">
      <ChoiceCards<ContractConclusionMode>
        name="conclusionMode"
        legend={CONCLUSION_QUESTION}
        description="Ce choix décide de la clause de rétractation. Il ne dépend ni de la ville, ni du canal de signature."
        required
        columns={3}
        disabled={!editable}
        value={mode}
        onChange={choose}
        error={failed ?? undefined}
        options={CONCLUSION_MODES.map((m) => {
          const Icon = MODE_ICONS[m];
          return {
            value: m,
            label: CONCLUSION_MODE_LABELS[m],
            hint: MODE_HINTS[m],
            icon: <Icon className="size-4 text-brand" aria-hidden />,
            badge: withdrawalApplies(m) ? <Badge tone="info">Rétractation 14 j</Badge> : undefined,
          };
        })}
      />
      {suggestRemote && !mode && <p className="text-[13px] font-semibold text-ink-muted">Le devis signale une vente à distance : confirmez ici le mode réel.</p>}
      <div role="status" className="flex min-h-5 items-center gap-1.5 text-[13px] text-ink-muted">
        {saving && (
          <>
            <Loader2 className="size-3.5 animate-spin" aria-hidden /> Enregistrement…
          </>
        )}
        {mode && !saving && !failed && (
          <>
            <CircleCheck className="size-3.5 text-success" aria-hidden /> Choix enregistré
          </>
        )}
        {mode && failed && (
          <Button variant="secondary" onClick={() => choose(mode)} icon={<RotateCw className="size-4" aria-hidden />}>
            Réessayer
          </Button>
        )}
      </div>
    </div>
  );
}
