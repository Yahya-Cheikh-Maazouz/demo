"use client";

import { useState, type ReactNode } from "react";
import type { CompactTone } from "./compact";
import { ManualDialog } from "./manual-dialog";
import { PreparationDialog } from "./preparation-dialog";
import { CompactButton } from "./ui";

/**
 * A reminder from the student file, according to the mode in force. `prepared`: automatic mode with
 * a reason under way, the message is reviewed like « Forcer l'envoi »; otherwise a manual one.
 */
export function ReminderButton({ studentId, prepared, piecesOnly = false, disabled, tone, small, className, children }: {
  studentId: string; prepared: boolean; piecesOnly?: boolean; disabled?: boolean; tone?: CompactTone; small?: boolean; className?: string; children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <CompactButton tone={tone} small={small} className={className} disabled={disabled} aria-haspopup="dialog" onClick={() => setOpen(true)}>{children}</CompactButton>
      {open && (prepared ? <PreparationDialog target={{ studentId, piecesOnly }} onClose={close} /> : <ManualDialog studentId={studentId} piecesOnly={piecesOnly} onClose={close} />)}
    </>
  );
}
