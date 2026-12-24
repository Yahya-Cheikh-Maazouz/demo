// Tabs Semaine · Journée · Mois · RdvPermis of the staff planning (A01). No hooks: rendered by the
// agenda board (client) and by the page's RdvPermis branch (server).

import Link from "next/link";
import { cn } from "@/lib/cn";
import { AGENDA_TABS, type AgendaTab } from "./agenda-range";

type AgendaTabsProps = {
  active: AgendaTab;
  /** Where each tab goes (the agenda views keep the date and the filters, A02). */
  hrefs: Record<AgendaTab, string>;
  /** « RdvPermis » needs planning.rdvpermis. */
  showRdvPermis: boolean;
  className?: string;
};

export function AgendaTabs({ active, hrefs, showRdvPermis, className }: AgendaTabsProps) {
  const tabs = AGENDA_TABS.filter((t) => showRdvPermis || t.tab !== "rdvpermis");
  return (
    <nav aria-label="Vues du planning" className={cn("max-w-full overflow-x-auto", className)}>
      <ul className="flex w-fit gap-0.5 rounded-xl border border-line bg-surface p-px shadow-sm">
        {tabs.map(({ tab, label }) => (
          <li key={tab}>
            <Link
              href={hrefs[tab]}
              aria-current={active === tab ? "page" : undefined}
              className={cn(
                "inline-flex h-(--button-height) items-center rounded-lg px-2 text-xs font-bold whitespace-nowrap transition-colors",
                active === tab ? "bg-brand-soft text-brand" : "text-ink-muted hover:bg-subtle hover:text-ink",
              )}
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
