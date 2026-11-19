"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

/** Hides `children` on one page (e.g. a banner that would repeat that page). Render inside <Suspense>. */
export function HiddenOnPath({ path, children }: { path: string; children: ReactNode }) {
  return usePathname() === path ? null : children;
}
