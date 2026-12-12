"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/cn";
import { SECTION_LABELS, type SettingsSection } from "./settings-sections";

/** Keep the selected destination visible in the horizontal navigation on narrow screens. */
export function SettingsSectionNavLinks({ active, sections }: { active: SettingsSection; sections: SettingsSection[] }) {
  const navRef = useRef<HTMLElement>(null);
  const activeRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    const nav = navRef.current;
    const link = activeRef.current;
    if (!nav || !link || nav.scrollWidth <= nav.clientWidth) return;

    const navBounds = nav.getBoundingClientRect();
    const linkBounds = link.getBoundingClientRect();
    const left = nav.scrollLeft + linkBounds.left - navBounds.left;
    const centered = left - (nav.clientWidth - linkBounds.width) / 2;
    nav.scrollLeft = Math.max(0, Math.min(centered, nav.scrollWidth - nav.clientWidth));
  }, [active]);

  return (
    <nav ref={navRef} aria-label="Rubriques des réglages" className="flex min-w-0 items-stretch gap-1 overflow-x-auto">
      <Link
        href="/gestion/reglages"
        className="flex min-h-11 shrink-0 items-center gap-2 border-r border-line pr-3 text-sm font-semibold text-ink-muted transition-colors hover:text-brand focus-visible:rounded-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/20"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Tous les réglages
      </Link>
      {sections.map((section) => {
        const selected = section === active;
        return (
          <Link
            key={section}
            ref={selected ? activeRef : undefined}
            href={`/gestion/reglages?section=${section}`}
            aria-current={selected ? "page" : undefined}
            aria-label={SECTION_LABELS[section]}
            title={SECTION_LABELS[section]}
            className={cn(
              "relative flex min-h-11 shrink-0 items-center px-3 text-sm font-semibold transition-colors after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:content-[''] focus-visible:rounded-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/20",
              selected ? "text-brand after:bg-brand" : "text-ink-muted after:bg-transparent hover:text-brand",
            )}
          >
            {SECTION_LABELS[section]}
          </Link>
        );
      })}
    </nav>
  );
}
