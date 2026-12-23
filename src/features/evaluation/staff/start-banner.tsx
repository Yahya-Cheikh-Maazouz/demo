import { ArrowRight, Check } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { getStaffUser } from "@/lib/api/gestion";
import { can } from "@/lib/permissions";
import { GRID_DOMAINS, GRID_MAX } from "@/lib/school-grid";

/**
 * « Créer une évaluation » on the dashboard (client's demo video): the shortcut to the students'
 * starting evaluations. Renders nothing without "eleves.voir" and "eleves.gerer". Render inside <Suspense>.
 */
export async function StartEvaluationBanner() {
  const user = await getStaffUser();
  if (!can(user, "eleves.voir") || !can(user, "eleves.gerer")) return null;
  return (
    <section aria-labelledby="bandeau-evaluation" className="flex flex-col gap-3 rounded-2xl border border-brand/30 bg-gradient-to-r from-surface to-brand-soft p-4 lg:flex-row lg:items-center lg:gap-4">
      <span aria-hidden className="hidden size-12 shrink-0 items-center justify-center rounded-xl bg-brand text-on-brand shadow-card sm:flex">
        <Check className="size-5" strokeWidth={2.5} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="eyebrow">Nouveau · Document réglementaire</p>
        <h2 id="bandeau-evaluation" className="mt-1 text-lg leading-tight font-extrabold tracking-[-0.02em] text-ink">
          Fiche d&apos;évaluation de départ
        </h2>
        <p className="mt-0.5 text-sm text-ink-muted">
          Réalisez l&apos;évaluation complète, obtenez le volume d&apos;heures préconisé et conservez le dossier validé.
        </p>
      </div>
      <ul className="flex shrink-0 flex-wrap gap-1.5 text-xs font-semibold text-ink">
        {[`${GRID_DOMAINS.length} domaines`, `${GRID_MAX} points`, "≈ 45 min"].map((label) => (
          <li key={label} className="rounded-lg border border-line bg-surface px-2.5 py-1">
            {label}
          </li>
        ))}
      </ul>
      <ButtonLink href="/gestion/evaluations" className="shrink-0">
        Créer une évaluation
        <ArrowRight className="size-4" aria-hidden />
      </ButtonLink>
    </section>
  );
}
