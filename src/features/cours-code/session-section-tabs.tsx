"use client";

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";

type SectionId = "upcoming" | "attendance" | "past" | "create";

type Section = { id: SectionId; label: string; count?: number };

export function SessionSectionTabs({
  upcomingCount,
  attendanceCount,
  pastCount,
  canCreate,
  upcoming,
  attendance,
  past,
  create,
}: {
  upcomingCount: number;
  attendanceCount: number;
  pastCount: number;
  canCreate: boolean;
  upcoming: ReactNode;
  attendance: ReactNode;
  past: ReactNode;
  create?: ReactNode;
}) {
  const sections: Section[] = [
    { id: "upcoming", label: "À venir", count: upcomingCount },
    { id: "attendance", label: "À émarger", count: attendanceCount },
    { id: "past", label: "Passées", count: pastCount },
    ...(canCreate ? [{ id: "create" as const, label: "Nouvelle séance" }] : []),
  ];
  const [selected, setSelected] = useState<SectionId>("upcoming");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const panels = { upcoming, attendance, past, create };

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) {
    let nextIndex: number | undefined;
    if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % sections.length;
    if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + sections.length) % sections.length;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = sections.length - 1;
    if (nextIndex === undefined) return;
    event.preventDefault();
    const next = sections[nextIndex];
    setSelected(next.id);
    tabRefs.current[nextIndex]?.focus();
  }

  return (
    <div className="space-y-3">
      <div
        role="tablist"
        aria-label="Sections des séances de code"
        className={cn("grid border-b border-line", canCreate ? "grid-cols-4" : "grid-cols-3")}
      >
        {sections.map((section, index) => {
          const active = section.id === selected;
          return (
            <button
              key={section.id}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              id={`cours-code-tab-${section.id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`cours-code-panel-${section.id}`}
              aria-label={section.count === undefined ? undefined : `${section.label}, ${section.count}`}
              tabIndex={active ? 0 : -1}
              onClick={() => setSelected(section.id)}
              onKeyDown={(event) => onTabKeyDown(event, index)}
              className={cn(
                "relative flex min-h-(--button-height) min-w-0 items-center justify-center gap-1.5 whitespace-normal px-1.5 text-center text-xs leading-tight font-semibold transition-colors sm:px-3 sm:text-sm",
                active ? "text-brand" : "text-ink-muted hover:text-ink",
              )}
            >
              <span>{section.label}</span>
              {section.count !== undefined && (
                <span className={cn("shrink-0 rounded-full px-1.5 py-0.5 text-[0.6875rem] tabular-nums", active ? "bg-brand-soft text-brand" : "bg-subtle text-ink-muted")}>
                  {section.count}
                </span>
              )}
              {active && <span aria-hidden className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-brand sm:inset-x-3" />}
            </button>
          );
        })}
      </div>

      {sections.map(({ id }) => (
        <section
          key={id}
          id={`cours-code-panel-${id}`}
          role="tabpanel"
          aria-labelledby={`cours-code-tab-${id}`}
          tabIndex={selected === id ? 0 : -1}
          hidden={selected !== id}
          className="min-w-0 outline-none"
        >
          {panels[id]}
        </section>
      ))}
    </div>
  );
}
