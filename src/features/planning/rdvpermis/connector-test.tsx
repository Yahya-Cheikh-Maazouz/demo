"use client";

import { useActionState } from "react";
import { PlugZap } from "lucide-react";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/cn";
import { INITIAL_RDVPERMIS_STATE } from "./action-state";
import { testConnectorAction } from "./actions";

/** « Tester le connecteur »: a demo answer, nothing is transmitted (the editor access is pending). */
export function ConnectorTest({ lastTestLabel }: { lastTestLabel: string | null }) {
  const [state, dispatch, pending] = useActionState(testConnectorAction, INITIAL_RDVPERMIS_STATE);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <form action={dispatch}>
        <SubmitButton variant="secondary" size="sm" className="lg:h-9" icon={<PlugZap className="size-4" aria-hidden />} pendingLabel="Test en cours…">
          Tester le connecteur
        </SubmitButton>
      </form>
      <p role="status" className={cn("text-xs", state.status === "error" ? "font-medium text-danger" : "text-ink-muted")}>
        {pending ? "" : state.message ?? (lastTestLabel ? `Dernier test : ${lastTestLabel}.` : "")}
      </p>
    </div>
  );
}
