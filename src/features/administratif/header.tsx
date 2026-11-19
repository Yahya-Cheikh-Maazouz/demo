import { FileSignature, ReceiptText } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/lib/cn";

export type AdministratifTab = "contrats" | "devis-factures";

const TABS: Array<{ key: AdministratifTab; href: string; label: string; icon: typeof ReceiptText }> = [
  { key: "contrats", href: "/gestion/administratif/contrats", label: "Contrats", icon: FileSignature },
  { key: "devis-factures", href: "/gestion/administratif/devis-factures", label: "Devis / Factures", icon: ReceiptText },
];

/** Title of the Administratif module and its two tabs (links, the current one marked). */
export function AdministratifHeader({ active, actions }: { active: AdministratifTab; actions?: ReactNode }) {
  return (
    <>
      <PageHeader
        eyebrow="Gestion"
        title="Administratif"
        description="Contrats, devis et factures : l'identité de l'auto-école et ses formules y sont reprises, sans rien ressaisir."
        actions={actions}
        className="sm:mb-6"
      />
      <nav aria-label="Administratif" className="mb-6 border-b border-line">
        <ul className="-mb-px flex gap-1">
          {TABS.map(({ key, href, label, icon: Icon }) => {
            const current = key === active;
            return (
              <li key={key}>
                <Link
                  href={href}
                  aria-current={current ? "page" : undefined}
                  className={cn(
                    "flex h-12 items-center gap-2 border-b-2 px-3 text-sm font-semibold transition-colors sm:px-4",
                    current ? "border-brand text-ink" : "border-transparent text-ink-muted hover:border-line-strong hover:text-ink",
                  )}
                >
                  <Icon className={cn("size-4", current ? "text-brand" : "text-ink-subtle")} aria-hidden />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
