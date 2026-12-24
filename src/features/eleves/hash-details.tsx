"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** A <details> that opens by itself when the address points at it, or at something inside it. */
export function HashDetails({ id, className, summaryClassName, summary, children }: { id?: string; className?: string; summaryClassName?: string; summary: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const reveal = () => {
      const anchor = decodeURIComponent(window.location.hash.slice(1));
      const target = anchor && document.getElementById(anchor);
      if (!target || !ref.current?.contains(target)) return;
      ref.current.open = true;
      target.scrollIntoView();
    };
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, []);
  return (
    <details ref={ref} id={id} className={className}>
      <summary className={summaryClassName}>{summary}</summary>
      {children}
    </details>
  );
}
