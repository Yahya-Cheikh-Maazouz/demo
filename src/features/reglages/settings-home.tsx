import Link from "next/link";
import { ArrowRight, Building2, CalendarDays, CircleAlert, CircleCheck, FileCheck2, ListChecks, MapPin, ShieldCheck, Tags, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { getFormulaCatalogue, getSchoolCompliance, getSchoolIdentity, getStaffUser } from "@/lib/api/gestion";
import { can } from "@/lib/permissions";

type SettingsSectionKey = "reservations" | "lieux" | "identite" | "conformite" | "tarifs" | "formules" | "droits";
type Entry = {
  key: SettingsSectionKey;
  title: string;
  description: string;
  icon: LucideIcon;
  status?: { text: string; tone: "success" | "warning" | "neutral"; icon?: LucideIcon };
};
type Group = { key: string; title: string; entries: Entry[] };

/** Short settings index. Each row opens the complete editor for one subject. */
export async function SettingsHome() {
  const user = await getStaffUser();
  const canRules = can(user, "regles.gerer");
  const canIdentity = can(user, "identite.gerer");
  const canTariffs = can(user, "tarifs.gerer");
  const [identity, compliance, catalogue] = await Promise.all([
    canIdentity ? getSchoolIdentity() : null,
    canIdentity ? getSchoolCompliance() : null,
    canTariffs ? getFormulaCatalogue() : null,
  ]);

  const groups: Group[] = [
    { key: "fonctionnement", title: "Fonctionnement", entries: [] },
    { key: "documents", title: "Documents", entries: [] },
    { key: "tarification", title: "Tarification", entries: [] },
    { key: "equipe", title: "Équipe", entries: [] },
  ];
  const byKey = Object.fromEntries(groups.map((group) => [group.key, group])) as Record<string, Group>;

  if (canRules) {
    byKey.fonctionnement.entries.push(
      { key: "reservations", title: "Réservations et annulations", description: "Délais, disponibilité et règles de réservation.", icon: CalendarDays },
      { key: "lieux", title: "Lieux de rendez-vous", description: "Agences, points de départ et lieux enregistrés.", icon: MapPin },
    );
  }
  if (identity) {
    groups[1].entries.push({
      key: "identite",
      title: "Identité de l’auto-école",
      description: "Coordonnées, identité juridique, logo et certifications.",
      icon: Building2,
      status: identity.complete
        ? { text: "Complète", tone: "success", icon: CircleCheck }
        : { text: "À compléter", tone: "warning", icon: CircleAlert },
    });
  }
  if (compliance) {
    const missing = compliance.missing.length;
    groups[1].entries.push({
      key: "conformite",
      title: "Conformité des contrats",
      description: "Agrément, assurance, garantie et médiateur.",
      icon: FileCheck2,
      status: missing === 0
        ? { text: "Complète", tone: "success", icon: CircleCheck }
        : { text: `${missing} à vérifier`, tone: "warning", icon: CircleAlert },
    });
  }
  if (canTariffs) {
    groups[2].entries.push(
      { key: "tarifs", title: "Tarifs hors forfait et contrat", description: "Prix unitaires et durée des nouveaux contrats.", icon: Tags },
    );
  }
  if (catalogue) {
    const active = catalogue.formulas.filter((formula) => formula.active).length;
    groups[2].entries.push({
      key: "formules",
      title: "Catalogue des formules",
      description: "Forfaits et prestations proposés sur les devis et contrats.",
      icon: ListChecks,
      status: { text: `${active} active${active > 1 ? "s" : ""}`, tone: "neutral" },
    });
  }
  if (can(user, "equipe.gerer")) {
    groups[3].entries.push({
      key: "droits",
      title: "Rôles et permissions",
      description: "Droits du gérant et de l’assistante dans l’application.",
      icon: ShieldCheck,
    });
  }

  const visibleGroups = groups.filter((group) => group.entries.length > 0);
  if (visibleGroups.length === 0) return null;

  return (
    <div data-settings-density className="grid items-start gap-x-6 gap-y-5 md:grid-cols-2">
      {visibleGroups.map((group) => (
        <section key={group.key} aria-labelledby={`settings-${group.key}`}>
          <h2 id={`settings-${group.key}`} className="mb-2 text-base font-bold text-ink">{group.title}</h2>
          <ul className="divide-y divide-line border-y border-line">
            {group.entries.map(({ key, title, description, icon: Icon, status }) => (
              <li key={key}>
                <Link
                  href={`/gestion/reglages?section=${key}`}
                  className="group flex min-h-14 items-center gap-2.5 py-2 transition-colors focus-visible:rounded-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/20"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-subtle text-brand">
                    <Icon className="size-4" strokeWidth={2.1} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm leading-5 font-semibold text-ink group-hover:text-brand">{title}</span>
                    <span className="mt-0.5 block text-xs leading-5 text-ink-muted">{description}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    {status && <Badge tone={status.tone} icon={status.icon}>{status.text}</Badge>}
                    <ArrowRight className="size-4 text-ink-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-brand" aria-hidden />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
