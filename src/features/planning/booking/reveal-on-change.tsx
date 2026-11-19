"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Brings its content into view when `trigger` changes to a new non-null value, the URL's hash is
 * `#${id}` (the day links of the calendar) and the content starts low on the screen. On a phone
 * the slots sit under the month calendar: after a day is tapped, the student sees its slots
 * without scrolling. Side by side (desktop) they are already in view and nothing moves. Never on
 * the first render, nor after the other navigations of the page (month arrows, selects, booking).
 * Without JavaScript, the `id` lets the browser jump to the slots.
 */
export function RevealOnChange({ id, trigger, children }: { id: string; trigger: string | null; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const previous = useRef(trigger);

  useEffect(() => {
    if (previous.current === trigger) return;
    previous.current = trigger;
    const element = ref.current;
    if (!trigger || !element || window.location.hash !== `#${id}`) return;
    if (element.getBoundingClientRect().top < window.innerHeight * 0.6) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    element.scrollIntoView({ block: "start", behavior: reduceMotion ? "auto" : "smooth" });
  }, [id, trigger]);

  return (
    <div ref={ref} id={id} className="scroll-mt-24">
      {children}
    </div>
  );
}
