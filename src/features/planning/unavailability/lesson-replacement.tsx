"use client";

import { useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { inputStyles } from "@/components/ui/field";
import type { LessonReplacementOption, UnavailabilityRuleInput } from "@/lib/types";
import { lessonReplacementsAction, replaceLessonResourceAction } from "./actions";

export function LessonReplacement({ lessonId, rule, onReplaced }: {
  lessonId: string;
  rule: UnavailabilityRuleInput;
  onReplaced: () => void;
}) {
  const id = useId();
  const [options, setOptions] = useState<LessonReplacementOption[] | null>(null);
  const [selected, setSelected] = useState("");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const vehicle = rule.resource === "vehicule";
  if (!vehicle && rule.resource !== "moniteur" && rule.resource !== "moniteur_vehicule") return null;

  function load() {
    startTransition(async () => {
      setMessage("");
      const result = await lessonReplacementsAction(lessonId, rule);
      if (!result.ok) { setMessage(result.error); return; }
      setOptions(result.data);
      setSelected(result.data[0]?.id ?? "");
      if (!result.data.length) setMessage("Aucun remplacement disponible et compatible sur ce créneau.");
    });
  }

  return (
    <div className="mt-3 space-y-2">
      <Button variant="secondary" className="h-auto! whitespace-normal! text-left" disabled={pending} onClick={load}>
        {pending ? "Vérification…" : `Garder l’horaire et changer de ${vehicle ? "véhicule" : "moniteur"}`}
      </Button>
      {options && options.length > 0 && (
        <div className="space-y-2">
          <label htmlFor={id} className="block text-xs font-semibold text-ink-muted">
            {vehicle ? "Véhicules libres et compatibles" : "Moniteurs disponibles et habilités · véhicule compatible"}
          </label>
          <select id={id} className={inputStyles} value={selected} disabled={pending} onChange={(event) => setSelected(event.target.value)}>
            {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
          <Button className="h-auto! whitespace-normal! text-left" disabled={pending || !selected} onClick={() => startTransition(async () => {
            setMessage("");
            const result = await replaceLessonResourceAction(lessonId, rule, selected);
            if (!result.ok) { setMessage(result.error); setOptions(null); return; }
            onReplaced();
          })}>
            Valider le remplacement pour cette séance
          </Button>
          <p className="text-xs text-ink-muted">L’horaire et le moniteur attitré de l’élève restent inchangés.</p>
        </div>
      )}
      {message && <p role="status" className="text-sm text-ink-muted">{message}</p>}
    </div>
  );
}
