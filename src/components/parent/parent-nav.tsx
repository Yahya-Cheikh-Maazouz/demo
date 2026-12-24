"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import {
  BookOpenCheck,
  CalendarDays,
  FileText,
  House,
  MessageSquare,
  ShieldCheck,
  UserRound,
  WalletCards,
  type LucideIcon,
} from "lucide-react";
import { CHILD_PARAM, withChild } from "@/features/parent/query";
import { useSidebarCollapsed } from "@/components/sidebar-frame";
import { cn } from "@/lib/cn";

type NavItem = { href: string; label: string; icon: LucideIcon };

/** Grouped like the student space: the child's training, the child's file, the parent's account. */
export const PARENT_NAV_GROUPS: Array<{ label: string; items: NavItem[] }> = [
  {
    label: "Mon enfant",
    items: [
      { href: "/parent", label: "Accueil", icon: House },
      { href: "/parent/planning", label: "Planning", icon: CalendarDays },
      { href: "/parent/progression", label: "Progression", icon: BookOpenCheck },
    ],
  },
  {
    label: "Dossier",
    items: [
      { href: "/parent/paiements", label: "Paiements", icon: WalletCards },
      { href: "/parent/documents", label: "Documents", icon: FileText },
      { href: "/parent/autorisations", label: "Autorisations", icon: ShieldCheck },
    ],
  },
  {
    label: "Mes informations",
    items: [
      { href: "/parent/messages", label: "Messages", icon: MessageSquare },
      { href: "/parent/profil", label: "Profil", icon: UserRound },
    ],
  },
];

const ALL_ITEMS = PARENT_NAV_GROUPS.flatMap((g) => g.items);

/** Bottom tab bar on mobile: the daily destinations; everything else is in the "Menu" sheet. */
const TAB_ITEMS = ["/parent", "/parent/planning", "/parent/progression", "/parent/paiements"].map(
  (href) => ALL_ITEMS.find((i) => i.href === href)!,
);

function activeHrefOf(pathname: string): string | null {
  const match = ALL_ITEMS.find((i) =>
    i.href === "/parent" ? pathname === "/parent" : pathname === i.href || pathname.startsWith(`${i.href}/`),
  );
  return match?.href ?? null;
}

/**
 * Path and child of the current URL. The child is kept in the links only when it is one of the
 * parent's children (`linked`): a stale or forged ?enfant= is not spread to every section.
 * Only call it inside <Suspense> (or after an interaction).
 */
function useLocation(linked: string[]) {
  const pathname = usePathname();
  const asked = useSearchParams().get(CHILD_PARAM);
  return { active: activeHrefOf(pathname), child: asked && linked.includes(asked) ? asked : null };
}

type Variant = "sidebar" | "sheet";

/** Grouped navigation: the sidebar on desktop (labels hidden when it is reduced), or the content of the mobile "Menu" sheet. */
export function ParentNav({
  variant,
  linked,
  onNavigate,
}: {
  variant: Variant;
  /** Ids of the children linked to the account. */
  linked: string[];
  onNavigate?: () => void;
}) {
  const { active, child } = useLocation(linked);
  return <NavGroups variant={variant} active={active} child={child} onNavigate={onNavigate} />;
}

/** Same links without the active state, for the static shell while the URL resolves. */
export function ParentNavFallback({ variant }: { variant: Variant }) {
  return <NavGroups variant={variant} active={null} child={null} />;
}

function NavGroups({
  variant,
  active,
  child,
  onNavigate,
}: {
  variant: Variant;
  active: string | null;
  child: string | null;
  onNavigate?: () => void;
}) {
  const inSidebar = variant === "sidebar";
  const sidebarCollapsed = useSidebarCollapsed();
  const collapsed = inSidebar && sidebarCollapsed;
  return (
    <div className={cn("space-y-5", collapsed && "space-y-2")}>
      {PARENT_NAV_GROUPS.map((group) => (
        <div key={group.label}>
          <p
            className={cn(
              "px-3 pb-2 text-[10px] font-bold tracking-[0.16em] text-ink-subtle uppercase",
              collapsed && "sr-only",
            )}
          >
            {group.label}
          </p>
          <ul className="space-y-0.5">
            {group.items.map(({ href, label, icon: Icon }) => {
              const current = href === active;
              return (
                <li key={href}>
                  <Link
                    href={withChild(href, child)}
                    onClick={onNavigate}
                    aria-current={current ? "page" : undefined}
                    title={collapsed ? label : undefined}
                    className={cn(
                      "relative flex h-(--button-height) pointer-fine:h-9 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition-colors group-data-[collapsed]/sidebar:justify-center group-data-[collapsed]/sidebar:px-0 group-data-[collapsed]/sidebar:h-10",
                      inSidebar
                        ? current
                          ? "bg-surface text-brand shadow-[inset_3px_0_0_var(--color-brand),var(--shadow-card)]"
                          : "text-ink-muted hover:bg-brand/10 hover:text-ink"
                        : current
                          ? "bg-brand-soft text-brand"
                          : "text-ink-muted hover:bg-subtle hover:text-ink",
                    )}
                  >
                    <Icon
                      className={cn("size-[18px] shrink-0", current && "text-brand")}
                      strokeWidth={current ? 2.4 : 2}
                      aria-hidden
                    />
                    <span className={cn("truncate", collapsed && "sr-only")}>{label}</span>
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

/** Mobile bottom tab bar (4 destinations); the 5th cell is the "Menu" button passed as `menu`. */
export function ParentTabBar({ menu, linked }: { menu: ReactNode; linked: string[] }) {
  const { active, child } = useLocation(linked);
  return <TabBarItems active={active} child={child} menu={menu} />;
}

export function ParentTabBarFallback({ menu }: { menu: ReactNode }) {
  return <TabBarItems active={null} child={null} menu={menu} />;
}

function TabBarItems({ active, child, menu }: { active: string | null; child: string | null; menu: ReactNode }) {
  return (
    <ul className="grid grid-cols-5">
      {TAB_ITEMS.map(({ href, label, icon: Icon }) => {
        const current = href === active;
        return (
          <li key={href}>
            <Link
              href={withChild(href, child)}
              aria-current={current ? "page" : undefined}
              className={cn(
                "flex min-h-15 flex-col items-center justify-center gap-0.5 pt-2 pb-1.5 text-[11px] font-semibold transition-colors",
                current ? "text-brand" : "text-ink-subtle hover:text-ink",
              )}
            >
              <span
                className={cn(
                  "relative flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-200",
                  current && "bg-brand-soft",
                )}
              >
                <Icon className="size-5" strokeWidth={current ? 2.4 : 2} aria-hidden />
              </span>
              {label}
            </Link>
          </li>
        );
      })}
      <li>{menu}</li>
    </ul>
  );
}
