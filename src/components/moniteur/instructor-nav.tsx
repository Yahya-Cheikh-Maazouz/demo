"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { CalendarDays, CalendarOff, CalendarRange, Clock3, Inbox, Monitor, Users, type LucideIcon } from "lucide-react";
import { useSidebarCollapsed } from "@/components/sidebar-frame";
import { cn } from "@/lib/cn";

/** `hideInTabBar`: kept out of the tablet's bottom bar, which is full (still in the « Plus » sheet). */
type NavItem = { href: string; label: string; short: string; icon: LucideIcon; showsCount?: boolean; hideInTabBar?: boolean };

/** Grouped like the student space: the day's work, then the instructor's own organisation. */
export const NAV_GROUPS: Array<{ label: string; items: NavItem[] }> = [
  {
    label: "Mon planning",
    items: [
      { href: "/moniteur", label: "Ma journée", short: "Ma journée", icon: CalendarDays },
      { href: "/moniteur/planning", label: "Mon planning", short: "Planning", icon: CalendarRange, hideInTabBar: true },
      // The PC view (M1): a PC opens it on entry, this link brings it back after « Ma journée ».
      { href: "/moniteur/bureau", label: "Bureau", short: "Bureau", icon: Monitor, hideInTabBar: true },
      { href: "/moniteur/demandes", label: "Demandes", short: "Demandes", icon: Inbox, showsCount: true },
      // From the tablet's copy: works offline (the Bureau's « Mes élèves » is the full file, online).
      { href: "/moniteur/eleves", label: "Mes élèves", short: "Élèves", icon: Users },
    ],
  },
  {
    label: "Mon compte",
    items: [
      { href: "/moniteur/indisponibilites", label: "Indisponibilités", short: "Indispos", icon: CalendarOff },
      { href: "/moniteur/heures", label: "Mes heures", short: "Mes heures", icon: Clock3 },
    ],
  },
];

const ALL_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

/** A lesson sheet belongs to "Ma journée". */
export function activeHrefOf(pathname: string): string | null {
  if (pathname === "/moniteur" || pathname.startsWith("/moniteur/lecons/")) return "/moniteur";
  return ALL_ITEMS.find((i) => i.href !== "/moniteur" && (pathname === i.href || pathname.startsWith(`${i.href}/`)))?.href ?? null;
}

function CountBadge({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <span
      aria-hidden
      className={cn(
        "flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1.5 text-[11px] font-bold text-white tabular-nums",
        className,
      )}
    >
      {count > 9 ? "9+" : count}
    </span>
  );
}

const countLabel = (count: number) =>
  count > 0 ? ` (${count} ${count > 1 ? "demandes à confirmer" : "demande à confirmer"})` : "";

type Variant = "sidebar" | "sheet";

/**
 * Grouped navigation: the sidebar from `lg` (labels hidden when it is reduced), or the content of
 * the mobile "Plus" sheet.
 */
export function InstructorNav({ variant, pending, onNavigate }: { variant: Variant; pending: number; onNavigate?: () => void }) {
  const pathname = usePathname();
  return <NavGroups variant={variant} active={activeHrefOf(pathname)} pending={pending} onNavigate={onNavigate} />;
}

/** Same links without the active state, for the static shell while the pathname resolves. */
export function InstructorNavFallback({ variant }: { variant: Variant }) {
  return <NavGroups variant={variant} active={null} pending={0} />;
}

function NavGroups({
  variant,
  active,
  pending,
  onNavigate,
}: {
  variant: Variant;
  active: string | null;
  pending: number;
  onNavigate?: () => void;
}) {
  const inSidebar = variant === "sidebar";
  const sidebarCollapsed = useSidebarCollapsed();
  const collapsed = inSidebar && sidebarCollapsed;
  return (
    <div className={cn("space-y-5", collapsed && "space-y-2")}>
      {NAV_GROUPS.map((group) => (
        <div key={group.label}>
          <p className={cn("px-3 pb-2 text-[10px] font-bold tracking-[0.16em] text-ink-muted uppercase", collapsed && "sr-only")}>
            {group.label}
          </p>
          <ul className="space-y-0.5">
            {group.items.map(({ href, label, icon: Icon, showsCount }) => {
              const current = href === active;
              const count = showsCount ? pending : 0;
              return (
                <li key={href}>
                  <Link
                    href={href}
                    onClick={onNavigate}
                    aria-current={current ? "page" : undefined}
                    aria-label={count > 0 ? `${label}${countLabel(count)}` : undefined}
                    title={collapsed ? label : undefined}
                    className={cn(
                      "relative flex h-12 pointer-fine:h-9 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition-colors group-data-[collapsed]/sidebar:justify-center group-data-[collapsed]/sidebar:px-0 group-data-[collapsed]/sidebar:h-10",
                      inSidebar
                        ? current
                          ? "bg-surface text-brand shadow-[inset_3px_0_0_var(--color-brand),var(--shadow-card)]"
                          : "text-ink-muted hover:bg-brand/10 hover:text-ink"
                        : current
                          ? "bg-brand-soft text-brand"
                          : "text-ink-muted hover:bg-subtle hover:text-ink",
                    )}
                  >
                    <Icon className={cn("size-[18px] shrink-0", current && "text-brand")} strokeWidth={current ? 2.4 : 2} aria-hidden />
                    <span className={cn("truncate", collapsed && "sr-only")}>{label}</span>
                    <CountBadge count={count} className={collapsed ? "absolute top-0.5 right-0.5" : "ml-auto"} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** Mobile bottom tab bar: the 5 sections, then the "Plus" button passed as `menu`. */
export function InstructorTabBar({ pending, menu }: { pending: number; menu: ReactNode }) {
  const active = activeHrefOf(usePathname());
  return <TabBarItems active={active} pending={pending} menu={menu} />;
}

export function InstructorTabBarFallback({ pending = 0, menu }: { pending?: number; menu: ReactNode }) {
  return <TabBarItems active={null} pending={pending} menu={menu} />;
}

function TabBarItems({ active, pending, menu }: { active: string | null; pending: number; menu: ReactNode }) {
  return (
    <ul className="grid grid-cols-6">
      {ALL_ITEMS.filter((item) => !item.hideInTabBar).map(({ href, label, short, icon: Icon, showsCount }) => {
        const current = href === active;
        const count = showsCount ? pending : 0;
        return (
          <li key={href}>
            <Link
              href={href}
              aria-current={current ? "page" : undefined}
              // The visible word comes first (WCAG 2.5.3): "Indispos : indisponibilités".
              aria-label={short !== label || count > 0 ? `${short}${short !== label ? ` : ${label.toLowerCase()}` : ""}${countLabel(count)}` : undefined}
              className={cn(
                "flex min-h-16 flex-col items-center justify-center gap-1 pt-2 pb-1.5 text-[11px] font-semibold whitespace-nowrap max-[379px]:text-[10px] transition-colors",
                current ? "text-brand" : "text-ink-subtle hover:text-ink",
              )}
            >
              <span
                className={cn(
                  "relative flex h-8 w-full max-w-14 items-center justify-center rounded-full transition-colors duration-200",
                  current && "bg-brand-soft",
                )}
              >
                <Icon className="size-[22px]" strokeWidth={current ? 2.4 : 2} aria-hidden />
                <CountBadge count={count} className="absolute -top-1 right-1 h-4 min-w-4 px-1 text-[10px]" />
              </span>
              {short}
            </Link>
          </li>
        );
      })}
      <li>{menu}</li>
    </ul>
  );
}
