"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

/** The student file, the quotes and invoices, and the contract list, which shares their tabs. */
const FRAMED = /^\/gestion\/(eleves\/(?!nouveau$)[^/]+|administratif\/(contrats|devis-factures(\/.+)?))$/;

export function StaffDensity({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const compact = pathname !== "/gestion" && !pathname.startsWith("/gestion/planning");
  return <div className={cn(compact && "staff-density", FRAMED.test(pathname) && "page-frame")}>{children}</div>;
}
