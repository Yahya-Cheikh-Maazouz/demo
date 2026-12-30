"use client";

// The frozen version of a closed lesson in words, and « Vérifier l'empreinte ». Shared by the tablet
// (checked on the device) and the student file (checked by the server).

import { useState } from "react";
import { CircleAlert, CircleCheck, CircleHelp, ShieldCheck } from "lucide-react";
import { CompactButton } from "@/features/relances/ui";
import { SEAL_VERDICTS, readSeal, type SealVerdict } from "@/lib/closing-seal";
import { cn } from "@/lib/cn";
import { formatDate, formatTime } from "@/lib/format";

/** Paris time, with the UTC instant that was kept. */
function Instant({ iso }: { iso: string }) {
  return (
    <time dateTime={iso}>
      {formatDate(iso)} à {formatTime(iso)} <span className="text-xs tabular-nums opacity-75">(UTC : {iso})</span>
    </time>
  );
}

export function SealDetails({ sealed, className }: { sealed?: string; className?: string }) {
  const seal = readSeal(sealed);
  if (!seal) return <p className={className}>Ancienne séance : aucune autorisation d&apos;enseigner n&apos;y est rattachée.</p>;
  return (
    <ul className={cn("space-y-0.5", className)}>
      <li>
        Assurée par {seal.instructor.name}, autorisation d&apos;enseigner {seal.authorization.number || "non renseignée"}
        {seal.plannedInstructor && `, en remplacement de ${seal.plannedInstructor.name}`}
      </li>
      {seal.agreements.map((a) => (
        <li key={a.role}>
          {a.role === "moniteur" ? "Moniteur" : a.role === "eleve" ? "Élève" : "Représentant légal"} : {a.name}, signé le <Instant iso={a.at} />
        </li>
      ))}
      <li>
        Clôturée le <Instant iso={seal.closedAt} />
      </li>
    </ul>
  );
}

const VERDICT_STYLES = {
  concordante: { icon: CircleCheck, className: "bg-success-soft text-success", hint: "Le contenu affiché est celui qui a été signé." },
  modifiee: { icon: CircleAlert, className: "bg-danger-soft text-danger", hint: "Le contenu actuel n'est plus celui qui a été signé. L'empreinte d'origine est conservée." },
  indisponible: { icon: CircleHelp, className: "bg-subtle text-ink-muted", hint: "Cette séance n'a pas de version figée à vérifier ici." },
} as const;

export function VerifySeal({ verify, className }: { verify: () => Promise<SealVerdict>; className?: string }) {
  const [state, setState] = useState<SealVerdict | "calcul" | null>(null);
  const verdict = state === "calcul" ? null : state;
  const style = verdict && VERDICT_STYLES[verdict];
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <CompactButton
        disabled={state === "calcul"}
        onClick={() => {
          setState("calcul");
          verify().then(setState, () => setState("indisponible"));
        }}
      >
        <ShieldCheck className="size-4" aria-hidden />
        {state === "calcul" ? "Vérification…" : "Vérifier l'empreinte"}
      </CompactButton>
      <span role="status">
        {verdict && style && (
          <span className={cn("inline-flex items-start gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium", style.className)}>
            <style.icon className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              <strong>{SEAL_VERDICTS[verdict]}.</strong> {style.hint}
            </span>
          </span>
        )}
      </span>
    </div>
  );
}
