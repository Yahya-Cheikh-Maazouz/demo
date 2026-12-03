// Card of one signer (school, student, legal guardian): who signs and in which capacity, where the
// signature stands (signed, waiting, requested remotely), then the caller's content (the pad, the
// signature given, or why this card cannot be signed here). Server-safe.

import { CircleCheck, Clock, Send } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import type { ContractSigner, ContractSignerRole } from "@/lib/types";

export const SIGNER_ROLE_LABELS: Record<ContractSignerRole, string> = {
  etablissement: "Établissement",
  eleve: "Élève",
  representant_legal: "Représentant légal",
};

export function SignerStatusBadge({ signer }: { signer: Pick<ContractSigner, "signature" | "remoteRequest"> }) {
  if (signer.signature) {
    return (
      <Badge tone="success" icon={CircleCheck}>
        Signé
      </Badge>
    );
  }
  if (signer.remoteRequest) {
    return (
      <Badge tone="info" icon={Send}>
        Demandée à distance
      </Badge>
    );
  }
  return (
    <Badge tone="warning" icon={Clock}>
      En attente
    </Badge>
  );
}

export function SignerCard({
  signer,
  headingLevel: Heading = "h3",
  muted = false,
  children,
  className,
}: {
  signer: Pick<ContractSigner, "role" | "name" | "title" | "signature" | "remoteRequest">;
  headingLevel?: "h3" | "h4";
  /** A card that cannot be signed on this screen (right missing, not yet open). */
  muted?: boolean;
  children?: ReactNode;
  className?: string;
}) {
  const headingId = `signataire-${signer.role}`;
  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        "rounded-2xl border p-4 sm:p-5",
        signer.signature ? "border-success/30 bg-success-soft/40" : muted ? "border-line bg-subtle/50" : "border-line-strong bg-surface",
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow">{SIGNER_ROLE_LABELS[signer.role]}</p>
          <Heading id={headingId} className="mt-1 text-lg font-bold tracking-[-0.01em] text-ink">
            {signer.name || "À renseigner"}
          </Heading>
          {signer.title && <p className="text-sm text-ink-muted">{signer.title}</p>}
        </div>
        <SignerStatusBadge signer={signer} />
      </div>
      {children && <div className="mt-4">{children}</div>}
    </section>
  );
}
