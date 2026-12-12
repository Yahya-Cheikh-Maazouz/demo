"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Banknote, CalendarDays, ClipboardCheck, CreditCard, FileText, GraduationCap, LayoutDashboard, Settings, Users, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { useSidebarCollapsed } from "@/components/sidebar-frame";

/** « Tableau de bord » of the gestion space (its home, section key « accueil »). */
const HOME = "/gestion";

export type StaffSection = "accueil" | "planning" | "cours-code" | "eleves" | "evaluations" | "caisse" | "administratif" | "reglages" | "abonnement";

/**
 * `short`: label of the phone tab bar (the full label stays the accessible name). `section`: path
 * of the whole section when `href` opens one of its pages.
 */
const SECTIONS: Record<StaffSection, { href: string; section?: string; label: string; short?: string; icon: LucideIcon }> = {
  accueil: { href: HOME, label: "Tableau de bord", icon: LayoutDashboard },
  planning: { href: "/gestion/planning", label: "Planning", icon: CalendarDays },
  "cours-code": { href: "/gestion/cours-code", label: "Cours de code", short: "Code", icon: GraduationCap },
  eleves: { href: "/gestion/eleves", label: "Élèves", icon: Users },
  evaluations: { href: "/gestion/evaluations", label: "Évaluations", short: "Évals", icon: ClipboardCheck },
  caisse: { href: "/gestion/caisse", label: "Caisse du jour", short: "Caisse", icon: Banknote },
  administratif: { href: "/gestion/administratif/devis-factures", section: "/gestion/administratif", label: "Administratif", short: "Admin", icon: FileText },
  reglages: { href: "/gestion/reglages", label: "Réglages", icon: Settings },
  abonnement: { href: "/gestion/abonnement", label: "Abonnement", icon: CreditCard },
};

/** Staff navigation, limited to the sections the person has the right to see. */
export function StaffNav({ sections, variant }: { sections: StaffSection[]; variant: "sidebar" | "tabbar" }) {
  const pathname = usePathname();
  const sidebarCollapsed = useSidebarCollapsed();
  const collapsed = variant === "sidebar" && sidebarCollapsed;
  // The phone tab bar is already full: the home stays one tap away through the logo of the top bar,
  // and the evaluations through the dashboard's « Demandes à traiter » and each student file.
  const items = sections
    .filter((key) => variant === "sidebar" || (key !== "accueil" && key !== "evaluations"))
    .map((key) => ({ key, ...SECTIONS[key] }));
  // Every page sits under the home ("/gestion"): it is only active on itself.
  const isActive = (href: string) => pathname === href || (href !== HOME && pathname.startsWith(`${href}/`));

  if (variant === "tabbar") {
    return (
      <ul className="grid" style={{ gridTemplateColumns: `repeat(${Math.max(items.length, 1)}, minmax(0, 1fr))` }}>
        {items.map(({ key, href, section, label, short, icon: Icon }) => {
          const active = isActive(section ?? href);
          return (
            <li key={key}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                aria-label={short ? label : undefined}
                className={cn(
                  "flex min-h-15 flex-col items-center justify-center gap-0.5 pt-2 pb-1.5 font-semibold transition-colors",
                  items.length > 5 ? "text-[10.5px]" : "text-[11px]",
                  active ? "text-brand" : "text-ink-subtle hover:text-ink",
                )}
              >
                <span
                  className={cn(
                    "flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-200",
                    active && "bg-brand-soft",
                  )}
                >
                  <Icon className="size-5" strokeWidth={active ? 2.4 : 2} aria-hidden />
                </span>
                {short ?? label}
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <ul className="space-y-1">
      {items.map(({ key, href, section, label, icon: Icon }) => {
        const active = isActive(section ?? href);
        return (
          <li key={key}>
            <Link
              href={href}
              aria-current={active ? "page" : undefined}
              title={collapsed ? label : undefined}
              className={cn(
                "group-data-[collapsed]/sidebar:justify-center group-data-[collapsed]/sidebar:px-0 relative flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition-colors",
                active
                  ? "bg-surface text-brand shadow-card before:absolute before:inset-y-2.5 before:left-0 before:w-[3px] before:rounded-full before:bg-brand"
                  : "text-ink-muted hover:bg-brand/10 hover:text-ink",
              )}
            >
              <Icon className={cn("size-5 shrink-0", active && "text-brand")} strokeWidth={active ? 2.4 : 2} aria-hidden />
              <span className="truncate group-data-[collapsed]/sidebar:sr-only">{label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
