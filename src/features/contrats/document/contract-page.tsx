// Frame of a contract document page (gestion, élève, parent): width, print rules (A4, the space's
// shell hidden on paper) and the back link. Server-safe.

import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { BackLink } from "@/components/ui/back-link";
import { CONTRACT_PRINT_CSS } from "./meta";

export function ContractPage({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div data-contract-page className={cn("w-full min-w-0 max-w-none", className)}>
      <style>{CONTRACT_PRINT_CSS}</style>
      {children}
    </div>
  );
}

export function ContractBackLink({ href, children }: { href: string; children: ReactNode }) {
  return <BackLink href={href}>{children}</BackLink>;
}
