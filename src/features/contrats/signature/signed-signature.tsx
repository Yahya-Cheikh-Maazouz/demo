// A signature given (contract or avenant): the drawing, « Lu et approuvé », the server's timestamp,
// the channel (on the school's device or remotely from the person's space) and the device.
// Server-safe: the wizard, the student file and the student / parent spaces show it the same way.

import { CircleCheck, Clock, MonitorSmartphone } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import { formatDate, formatTime } from "@/lib/format";
import type { ContractSignature } from "@/lib/types";
import { SignatureDrawing } from "./signature-drawing";

/** « Signé le 30 novembre 2026 à 14:05 ». */
export function signedAtLabel(iso: string): string {
  return `Signé le ${formatDate(iso)} à ${formatTime(iso)}`;
}

export const CHANNEL_LABELS: Record<ContractSignature["channel"], string> = {
  face_a_face: "Sur place, sur l'appareil de l'auto-école",
  distance: "À distance, depuis son espace (code SMS)",
};

export function SignedSignature({ signature, signerName, className }: { signature: ContractSignature; signerName: string; className?: string }) {
  return (
    <div className={cn("space-y-3", className)}>
      <div className="rounded-xl border border-success/30 bg-surface px-3 py-2">
        <SignatureDrawing drawing={signature.drawing} label={`Signature de ${signerName}`} className="max-h-28" />
      </div>
      <p className="flex flex-wrap items-center gap-2">
        <Badge tone="success" icon={CircleCheck}>
          {signature.mention}
        </Badge>
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink">
          <Clock className="size-4 text-ink-subtle" aria-hidden />
          <time dateTime={signature.signedAt}>{signedAtLabel(signature.signedAt)}</time>
        </span>
      </p>
      <p className="flex items-start gap-1.5 text-sm text-ink-muted">
        <MonitorSmartphone className="mt-0.5 size-4 shrink-0 text-ink-subtle" aria-hidden />
        <span>
          {CHANNEL_LABELS[signature.channel]}
          {signature.device && <> · {signature.device}</>}
          {signature.channel === "face_a_face" && signature.collectedBy && <> · recueillie par {signature.collectedBy}</>}
        </span>
      </p>
    </div>
  );
}
