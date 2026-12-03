// A drawn signature, read-only: the strokes of the pad (same 1000 × 320 box as the moniteur pad,
// features/moniteur/terrain/signature-pad.tsx) or a PNG. Server-safe: the wizard, the contract
// document and the student / parent spaces render it the same way.

import { svgPoints } from "@/features/schemas/strokes";
import { cn } from "@/lib/cn";
import type { FieldSignature } from "@/lib/types";

/** Drawing box of the pad (normalized points × this box). */
export const SIGNATURE_BOX = { width: 1000, height: 320 } as const;

/** `label`: what a screen reader hears (« Signature de l'élève, Jules Durand »). */
export function SignatureDrawing({ drawing, label, className }: { drawing: FieldSignature; label: string; className?: string }) {
  if (drawing.format === "png") {
    return (
      // A data URL from the API: nothing for next/image to optimize.
      // eslint-disable-next-line @next/next/no-img-element
      <img src={drawing.dataUrl} alt={label} className={cn("block aspect-25/8 h-auto w-full object-contain", className)} />
    );
  }
  return (
    <svg
      viewBox={`0 0 ${SIGNATURE_BOX.width} ${SIGNATURE_BOX.height}`}
      role="img"
      aria-label={label}
      className={cn("block aspect-25/8 h-auto w-full text-ink", className)}
    >
      <g fill="none" stroke="currentColor" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round">
        {drawing.strokes.map((stroke, index) => (
          <polyline key={index} points={svgPoints(stroke, SIGNATURE_BOX.width, SIGNATURE_BOX.height)} />
        ))}
      </g>
    </svg>
  );
}
