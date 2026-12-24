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

/** Title of each card, in the order of the document. */
const CARD_TITLES: Record<ContractSignerRole, string> = {
  etablissement: "1. Établissement (gérant)",
  eleve: "2. Élève (« Lu et approuvé »)",
  representant_legal: "3. Représentant légal (« Lu et approuvé »)",
};

export function SignerStatusBadge({ signer }: { signer: Pick<ContractSigner, "signature" | "remoteRequest"> }) {
  if (signer.signature) {
    return (
      <Badge tone="success" icon={CircleCheck}>
        Signé
      </Badge>
    );
  }
  if (signer.remoteRequest?.expired) {
    return (
      <Badge tone="warning" icon={Clock}>
        Lien expiré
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
        "scroll-mt-24 rounded-xl border p-3.5",
        signer.signature ? "border-success/30 bg-success-soft/40" : muted ? "border-line bg-subtle/50" : "border-line-strong bg-surface",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Heading id={headingId} className="text-sm font-bold text-ink">
          {CARD_TITLES[signer.role]}
        </Heading>
        <SignerStatusBadge signer={signer} />
      </div>
      <p className="mt-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink">
        {signer.name || "À renseigner"}
        {signer.title && <span className="font-medium text-ink-muted"> · {signer.title}</span>}
      </p>
      {children && <div className="mt-3">{children}</div>}
    </section>
  );
}
