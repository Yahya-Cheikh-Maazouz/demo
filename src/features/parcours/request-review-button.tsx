"use client";

import { ClipboardCheck } from "lucide-react";
import { CompactButton, ErrorNote, useRun } from "@/features/relances/ui";
import { requestReviewAction } from "./actions";

export function RequestReviewButton({ studentId }: { studentId: string }) {
  const { pending, error, run } = useRun();
  return (
    <div className="space-y-1.5">
      <CompactButton disabled={pending} onClick={() => run(() => requestReviewAction(studentId))}>
        <ClipboardCheck className="size-3.5" aria-hidden />
        Demander un bilan au moniteur
      </CompactButton>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
