"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Width from which the list and the detail panel sit side by side (Tailwind `xl`). */
const SIDE_BY_SIDE = "(min-width: 80rem)";

/**
 * Detail panel of a master-detail tab (a lesson, a student). Below `xl` the list is hidden once an
 * item is chosen, so the focus moves to the panel (and scrolls it into view); side by side, the
 * focus stays on the chosen row. `focus`: an item was explicitly chosen in the URL.
 */
export function DetailPanel({
  focus,
  labelledBy,
  className,
  children,
}: {
  focus: boolean;
  labelledBy: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const panel = ref.current;
    if (!focus || !panel) return;
    if (!window.matchMedia(SIDE_BY_SIDE).matches) {
      panel.focus();
      return;
    }
    // Side by side: when the panel starts low on the screen (under the Bureau header), the page
    // scrolls so it sticks at the top and its form (goal, notes, « Enregistrer ») is in sight.
    const top = panel.getBoundingClientRect().top;
    const offset = parseFloat(getComputedStyle(panel).scrollMarginTop) || 0;
    if (top > window.innerHeight / 3) {
      const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollBy({ top: top - offset, behavior: smooth ? "smooth" : "auto" });
    }
  }, [focus]);
  return (
    <section ref={ref} tabIndex={-1} aria-labelledby={labelledBy} className={`scroll-mt-24 outline-none ${className ?? ""}`}>
      {children}
    </section>
  );
}
