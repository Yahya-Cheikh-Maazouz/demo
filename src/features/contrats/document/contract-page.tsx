// Frame of a contract document page (gestion, élève, parent): width, print rules (A4, the space's
// shell hidden on paper) and the back link. Server-safe.

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/cn";
import { CONTRACT_PRINT_CSS } from "./meta";

export function ContractPage({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div data-contract-page className={cn("mx-auto w-full max-w-4xl", className)}>
      <style>{CONTRACT_PRINT_CSS}</style>
      {children}
    </div>
  );
}

export function ContractBackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="-ml-2 mb-4 inline-flex h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-ink-muted transition-colors hover:bg-subtle hover:text-ink print:hidden"
    >
      <ArrowLeft className="size-4" aria-hidden />
      {children}
    </Link>
  );
}
