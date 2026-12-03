import { CircleAlert, CircleCheck, type LucideIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { getFormulaCatalogue, getSchoolCompliance, getSchoolIdentity, getStaffUser } from "@/lib/api/gestion";
import { cn } from "@/lib/cn";
import { can } from "@/lib/permissions";

type Entry = { href: string; label: string; status?: { text: string; tone: "success" | "warning" | "neutral"; icon?: LucideIcon } };

/**
 * « Dans cette page »: a link to each section of the settings the person can open, with what is
 * left to complete (identity, compliance: counts from the API). Render inside <Suspense>.
 */
export async function SettingsSummary() {
  const user = await getStaffUser();
  const canRules = can(user, "regles.gerer");
  const canIdentity = can(user, "identite.gerer");
  const canTariffs = can(user, "tarifs.gerer");
  const [identity, compliance, catalogue] = await Promise.all([
    canIdentity ? getSchoolIdentity() : null,
    canIdentity ? getSchoolCompliance() : null,
    canTariffs ? getFormulaCatalogue() : null,
  ]);

  const done = { text: "Complète", tone: "success", icon: CircleCheck } as const;
  const entries: Entry[] = [];
  if (canRules) entries.push({ href: "#regles", label: "Réservations" }, { href: "#lieux", label: "Lieux de rendez-vous" });
  if (identity) entries.push({ href: "#identite", label: "Identité", status: identity.complete ? done : { text: "À compléter", tone: "warning", icon: CircleAlert } });
  if (compliance) {
    const missing = compliance.missing.length;
    entries.push({ href: "#conformite", label: "Conformité", status: missing === 0 ? done : { text: `${missing} à compléter`, tone: "warning", icon: CircleAlert } });
  }
  if (canTariffs) entries.push({ href: "#tarifs-hors-forfait", label: "Tarifs hors forfait" });
  if (catalogue) {
    const active = catalogue.formulas.filter((f) => f.active).length;
    entries.push({ href: "#formules", label: "Formules", status: { text: `${active} ${active > 1 ? "actives" : "active"}`, tone: "neutral" } });
  }
  if (can(user, "equipe.gerer")) entries.push({ href: "#droits", label: "Rôles et permissions" });
  if (entries.length < 2) return null;

  return (
    <nav aria-label="Dans cette page" className="rounded-2xl border border-line bg-surface p-3 sm:p-4">
      <p className="eyebrow px-1">Dans cette page</p>
      <ul className="mt-2 flex flex-wrap gap-1.5 sm:gap-2">
        {entries.map((entry) => (
          <li key={entry.href}>
            <a
              href={entry.href}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line-strong px-2.5 text-sm font-semibold text-ink transition-colors hover:bg-subtle sm:gap-2 sm:px-3"
            >
              {entry.label}
              {entry.status && (
                <span
                  className={cn(
                    "inline-flex items-center gap-1 text-xs font-semibold",
                    entry.status.tone === "success" ? "text-success" : entry.status.tone === "warning" ? "text-warning" : "text-ink-muted",
                  )}
                >
                  {entry.status.icon && <entry.status.icon className="size-3.5" aria-hidden />}
                  {entry.status.text}
                </span>
              )}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function SettingsSummarySkeleton() {
  return <Skeleton className="h-[15rem] w-full rounded-2xl sm:h-[9.5rem]" />;
}
