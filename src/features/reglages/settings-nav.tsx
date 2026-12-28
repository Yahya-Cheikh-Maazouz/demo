import Link from "next/link";
import { Building2, CalendarCheck, CircleAlert, CircleCheck, FileCheck2, ImageIcon, Mail, MapPin, ReceiptText, ShieldCheck, type LucideIcon } from "lucide-react";
import { getFormulaCatalogue, getMeetingPlaces, getSchoolCompliance, getSchoolIdentity, getStaffUser } from "@/lib/api/gestion";
import { getReminderRules } from "@/lib/api/relances";
import { cn } from "@/lib/cn";
import { can } from "@/lib/permissions";
import { SECTION_LABELS, SECTION_PERMISSIONS, SETTINGS_SECTIONS, type SettingsSection } from "./settings-sections";

const ICONS: Record<SettingsSection, LucideIcon> = {
  reservations: CalendarCheck, identite: Building2, messagerie: Mail, conformite: FileCheck2, facturation: ReceiptText, image: ImageIcon, lieux: MapPin, droits: ShieldCheck,
};

/** « Dans cette page »: every section the person may open, and whether something is left to fill in. */
export async function SettingsNav({ active }: { active: SettingsSection }) {
  const user = await getStaffUser();
  const sections = SETTINGS_SECTIONS.filter((section) => can(user, SECTION_PERMISSIONS[section]));
  const has = (section: SettingsSection) => sections.includes(section);
  const [identity, compliance, catalogue, mail, places] = await Promise.all([
    has("identite") ? getSchoolIdentity() : null,
    has("conformite") ? getSchoolCompliance() : null,
    has("facturation") ? getFormulaCatalogue() : null,
    has("messagerie") ? getReminderRules() : null,
    has("lieux") ? getMeetingPlaces() : null,
  ]);
  // What is missing, null when complete. The booking rules and the rights always have a value.
  const missing: Record<SettingsSection, string | null> = {
    reservations: null,
    identite: identity && !identity.complete ? "À compléter" : null,
    messagerie: mail && !mail.directSend && !mail.mailAddress ? "Adresse à renseigner" : null,
    conformite: compliance?.missing.length ? `${compliance.missing.length} à compléter` : null,
    facturation: catalogue && !catalogue.formulas.some((formula) => formula.active) ? "Aucune formule active" : null,
    image: identity && !identity.logoUrl ? "Logo à ajouter" : null,
    lieux: places?.length === 0 ? "Aucun lieu" : null,
    droits: null,
  };

  return (
    <nav aria-labelledby="reglages-sommaire" className="rounded-2xl border border-line bg-surface p-2.5 shadow-card lg:sticky lg:top-[calc(var(--staff-bar-height)+0.75rem)]">
      <h2 id="reglages-sommaire" className="px-2 pt-0.5 pb-2 text-xs! font-bold tracking-[0.06em] text-ink-muted uppercase">Dans cette page</h2>
      <ul className="grid gap-1 max-lg:grid-cols-2">
        {sections.map((section) => {
          const { title, subtitle } = SECTION_LABELS[section];
          const Icon = ICONS[section];
          const current = section === active;
          return (
            <li key={section} className={cn(section === "lieux" && "lg:mt-1 lg:border-t lg:border-line lg:pt-2")}>
              <Link
                href={`/gestion/reglages?section=${section}`}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "flex min-h-(--button-height) items-center gap-2.5 rounded-xl px-2 py-1.5 transition-colors focus-visible:ring-3 focus-visible:ring-brand/30 focus-visible:outline-none",
                  current ? "bg-[#e3f4ee]" : "hover:bg-subtle",
                )}
              >
                <span className={cn("flex size-8 shrink-0 max-sm:size-7 items-center justify-center rounded-lg", current ? "bg-brand text-on-brand" : "bg-brand-soft text-brand")}><Icon className="size-4" aria-hidden /></span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-sm leading-5 font-semibold", current ? "text-brand-strong" : "text-ink")}>{title}</span>
                  <span className={cn("block text-xs leading-4 max-sm:hidden", missing[section] ? "text-warning" : "text-ink-muted")}>{missing[section] ?? subtitle}</span>
                </span>
                {missing[section]
                  ? <CircleAlert className="size-4 shrink-0 text-warning" role="img" aria-label={missing[section]} />
                  : <CircleCheck className="size-4 shrink-0 text-success" role="img" aria-label="Complet" />}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
