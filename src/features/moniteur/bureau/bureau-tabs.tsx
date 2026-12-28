"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, ClipboardCheck, Send, Users, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { BUREAU_EXAMS_PATH, BUREAU_PATH, BUREAU_SECRETARIAT_PATH, BUREAU_STUDENTS_PATH } from "./params";

export type BureauTabCounts = {
  /** Sessions to prepare this week. */
  toPrepare: number;
  /** Active assigned students. */
  students: number;
  /** Requests to the secretariat still waiting. */
  pendingRequests: number;
};

type Tab = { href: string; label: string; icon: LucideIcon; count?: (c: BureauTabCounts) => { value: number; spoken: string } };

const TABS: Tab[] = [
  {
    href: BUREAU_PATH,
    label: "Planning & préparation",
    icon: CalendarDays,
    count: (c) => ({ value: c.toPrepare, spoken: `${c.toPrepare} à préparer` }),
  },
  {
    href: BUREAU_STUDENTS_PATH,
    label: "Mes élèves",
    icon: Users,
    count: (c) => ({ value: c.students, spoken: `${c.students} ${c.students > 1 ? "élèves actifs" : "élève actif"}` }),
  },
  { href: BUREAU_EXAMS_PATH, label: "Examens blancs", icon: ClipboardCheck },
  {
    href: BUREAU_SECRETARIAT_PATH,
    label: "Disponibilités & secrétariat",
    icon: Send,
    count: (c) => ({ value: c.pendingRequests, spoken: `${c.pendingRequests} ${c.pendingRequests > 1 ? "demandes en attente" : "demande en attente"}` }),
  },
];

function activeTab(pathname: string): string {
  return [...TABS].reverse().find((t) => pathname === t.href || pathname.startsWith(`${t.href}/`))?.href ?? BUREAU_PATH;
}

/** The 4 tabs of the Bureau (sub-routes), the current one marked. Counts once the data is there. */
export function BureauTabs({ counts }: { counts: BureauTabCounts | null }) {
  return <TabList active={activeTab(usePathname())} counts={counts} />;
}

/** Same links, no current tab (static shell while the pathname resolves). */
export function BureauTabsFallback() {
  return <TabList active={null} counts={null} />;
}

function TabList({ active, counts }: { active: string | null; counts: BureauTabCounts | null }) {
  return (
    // Two by two on phones and tablets (no tab hidden off-screen), one row from `xl`. `relative` keeps the counts'
    // sr-only text (absolute) inside the bar.
    <nav aria-label="Onglets de la vue Bureau" className="relative mb-5">
      <ul className="grid grid-cols-2 gap-1 rounded-2xl border border-line bg-surface p-1.5 shadow-card xl:flex">
        {TABS.map(({ href, label, icon: Icon, count }, index) => {
          const current = href === active;
          const c = counts && count ? count(counts) : null;
          return (
            <li key={href} className="min-w-0 xl:flex-auto">
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "flex h-full min-h-12 items-center justify-center gap-1.5 rounded-xl px-1 py-1.5 text-center text-sm leading-tight font-semibold transition-colors sm:gap-2 sm:px-3.5 xl:whitespace-nowrap",
                  current ? "bg-brand-soft text-brand" : "text-ink-muted hover:bg-subtle hover:text-ink",
                )}
              >
                <Icon className="size-4 shrink-0" strokeWidth={current ? 2.4 : 2} aria-hidden />
                <span>
                  <span aria-hidden className="mr-1 tabular-nums">
                    {index + 1}.
                  </span>
                  {label}
                </span>
                {c && c.value > 0 && (
                  <span
                    className={cn(
                      "flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold tabular-nums",
                      current ? "bg-brand text-on-brand" : "bg-subtle text-ink",
                    )}
                  >
                    <span aria-hidden>{c.value}</span>
                    <span className="sr-only">, {c.spoken}</span>
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
