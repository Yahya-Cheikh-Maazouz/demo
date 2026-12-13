"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Banknote,
  CalendarDays,
  ClipboardCheck,
  CreditCard,
  FileText,
  FileSignature,
  GraduationCap,
  LayoutDashboard,
  Settings,
  Users,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { useSidebarCollapsed } from "@/components/sidebar-frame";

/** « Tableau de bord » of the gestion space (its home, section key « accueil »). */
const HOME = "/gestion";

export type StaffSection =
  | "accueil"
  | "planning"
  | "cours-code"
  | "eleves"
  | "evaluations"
  | "caisse"
  | "administratif"
  | "contrats"
  | "reglages"
  | "abonnement";

type NavigationItem = {
  href: string;
  label: string;
  short?: string;
  icon: LucideIcon;
  querySection?: string;
  activePrefix?: string;
};

const SECTIONS: Record<StaffSection, NavigationItem> = {
  accueil: { href: HOME, label: "Tableau de bord", icon: LayoutDashboard },
  planning: { href: "/gestion/planning", label: "Planning", icon: CalendarDays },
  "cours-code": { href: "/gestion/cours-code", label: "Cours de code", short: "Code", icon: GraduationCap },
  eleves: { href: "/gestion/eleves", label: "Élèves", icon: Users },
  evaluations: { href: "/gestion/evaluations", label: "Évaluations", short: "Évals", icon: ClipboardCheck },
  caisse: { href: "/gestion/caisse", label: "Caisse du jour", short: "Caisse", icon: Banknote },
  administratif: {
    href: "/gestion/administratif/devis-factures",
    label: "Devis & factures",
    short: "Admin",
    icon: FileText,
    activePrefix: "/gestion/administratif/devis-factures",
  },
  contrats: { href: "/gestion/administratif/contrats", label: "Contrats", icon: FileSignature },
  reglages: { href: "/gestion/reglages", label: "Réglages", icon: Settings },
  abonnement: { href: "/gestion/abonnement", label: "Abonnement", icon: CreditCard },
};

const SIDEBAR_GROUPS: Array<{ label: string; items: StaffSection[] }> = [
  { label: "Activité & terrain", items: ["accueil", "planning", "cours-code", "eleves", "evaluations"] },
  { label: "Administratif & finances", items: ["caisse", "administratif", "contrats", "abonnement"] },
];

const TABBAR_SECTIONS: StaffSection[] = ["planning", "cours-code", "eleves", "caisse", "administratif", "reglages", "abonnement"];

function SidebarLink({ item, active, collapsed }: { item: NavigationItem; active: boolean; collapsed: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      title={collapsed ? item.label : undefined}
      className={cn(
        "relative flex h-10 items-center gap-3 rounded-xl px-3 text-[13px] font-semibold transition-colors group-data-[collapsed]/sidebar:justify-center group-data-[collapsed]/sidebar:px-0",
        active
          ? "bg-surface text-brand shadow-card before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-brand"
          : "text-ink-muted hover:bg-brand/10 hover:text-ink",
      )}
    >
      <Icon className={cn("size-[18px] shrink-0", active && "text-brand")} strokeWidth={active ? 2.35 : 1.9} aria-hidden />
      <span className="min-w-0 truncate group-data-[collapsed]/sidebar:sr-only">{item.label}</span>
    </Link>
  );
}

/** Staff navigation, grouped for the full sidebar and kept flat in the phone tab bar. */
export function StaffNav({ sections, variant }: { sections: StaffSection[]; variant: "sidebar" | "tabbar" }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const sidebarCollapsed = useSidebarCollapsed();
  const collapsed = variant === "sidebar" && sidebarCollapsed;
  const available = new Set(sections);
  const isActive = (key: StaffSection) => {
    const item = SECTIONS[key];
    const route = item.activePrefix ?? item.href.split("?")[0];
    const pathMatches = pathname === route || (route !== HOME && pathname.startsWith(`${route}/`));
    if (!pathMatches) return false;
    if (item.querySection) return searchParams.get("section") === item.querySection;
    if (key === "reglages") return !searchParams.has("section");
    return true;
  };

  if (variant === "tabbar") {
    const items = TABBAR_SECTIONS.filter((key) => available.has(key)).map((key) => ({ key, ...SECTIONS[key] }));
    return (
      <ul className="grid" style={{ gridTemplateColumns: `repeat(${Math.max(items.length, 1)}, minmax(0, 1fr))` }}>
        {items.map(({ key, href, label, short, icon: Icon }) => {
          const active = isActive(key);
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
                <span className={cn("flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-200", active && "bg-brand-soft")}>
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
    <div className="flex h-full w-full min-h-0 flex-1 flex-col">
      <div className="space-y-3">
        {SIDEBAR_GROUPS.map((group, index) => {
          const items = group.items.filter((key) => available.has(key));
          if (items.length === 0) return null;
          return (
            <section key={group.label} className={cn(index > 0 && "border-t border-line/80 pt-3")} aria-label={group.label}>
              <p className="mb-1.5 px-3 text-[9px] font-bold uppercase tracking-[0.14em] text-ink-subtle group-data-[collapsed]/sidebar:sr-only">
                {group.label}
              </p>
              <ul className="space-y-0.5">
                {items.map((key) => <li key={key}><SidebarLink item={SECTIONS[key]} active={isActive(key)} collapsed={collapsed} /></li>)}
              </ul>
            </section>
          );
        })}
      </div>

      <section className="mt-auto border-t border-line/80 pt-3" aria-label="Réglages">
        <ul className="space-y-0.5">
          {(["reglages"] as const).filter((key) => available.has(key)).map((key) => (
            <li key={key}><SidebarLink item={SECTIONS[key]} active={isActive(key)} collapsed={collapsed} /></li>
          ))}
        </ul>
      </section>
    </div>
  );
}
