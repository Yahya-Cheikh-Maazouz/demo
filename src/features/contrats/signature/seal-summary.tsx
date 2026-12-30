// « Signé et verrouillé »: the seal of a contract (or an avenant) once every signature is given —
// SHA-256 fingerprint of the canonical content, recomputed by the API at each read (« vérifiée »),
// sealing date and device. Server-safe; `actions` gets the links of the screen (document, file).

import { Fingerprint, Lock, ShieldAlert, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import { formatDate, formatTime, formatUtc } from "@/lib/format";
import { DEMO_SIGNATURE } from "@/lib/quote-rules";
import type { ContractSeal } from "@/lib/types";

export function SealSummary({
  seal,
  reference,
  headingId,
  actions,
  className,
}: {
  seal: ContractSeal;
  reference: string;
  /** Id given to the heading (aria-labelledby of the caller's section). */
  headingId?: string;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("rounded-2xl border border-success/30 bg-success-soft/60 p-4 sm:p-5", className)}>
      <div className="flex items-start gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-success text-white">
          <Lock className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="eyebrow">Contrat {reference}</p>
          <h3 id={headingId} className="text-xl font-extrabold tracking-[-0.02em] text-ink">
            Signé et verrouillé
          </h3>
          <p className="mt-1 text-sm text-ink-muted">
            Scellé le{" "}
            <time dateTime={seal.sealedAt} className="font-semibold text-ink">
              {formatDate(seal.sealedAt)} à {formatTime(seal.sealedAt)}
            </time>{" "}
            (Paris), {formatUtc(seal.sealedAt)}
            {seal.device && <> · {seal.device}</>}. Il n&apos;est plus modifiable : les changements passent par un avenant. {DEMO_SIGNATURE}
          </p>
        </div>
      </div>

      <dl className="mt-4 space-y-3">
        <div>
          <dt className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
            <Fingerprint className="size-4 text-ink-subtle" aria-hidden />
            Empreinte SHA-256
            {seal.verified ? (
              <Badge tone="success" icon={ShieldCheck}>
                Vérifiée
              </Badge>
            ) : (
              <Badge tone="danger" icon={ShieldAlert}>
                Ne correspond plus au contenu
              </Badge>
            )}
          </dt>
          <dd className="mt-1 rounded-xl border border-line bg-surface px-3 py-2 font-mono text-xs leading-relaxed break-all text-ink">
            {seal.sha256}
          </dd>
        </div>
      </dl>

      {actions && <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">{actions}</div>}
    </div>
  );
}
