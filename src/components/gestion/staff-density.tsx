"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

export function StaffDensity({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const compact = pathname !== "/gestion" && !pathname.startsWith("/gestion/planning");
  return <div className={compact ? "staff-density" : undefined}>{children}</div>;
}
