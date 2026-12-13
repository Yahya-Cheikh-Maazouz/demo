"use client";

import { useActionState } from "react";
import { cn } from "@/lib/cn";
import { INITIAL_REMINDER_MODE_STATE, type ReminderModeActionState } from "./reminder-mode-state";
import { setReminderModeAction } from "./reminder-mode-action";

export function ReminderModeToggle({ enabled }: { enabled: boolean }) {
  const [state, action, pending] = useActionState<ReminderModeActionState, FormData>(
    setReminderModeAction,
    INITIAL_REMINDER_MODE_STATE,
  );

  return (
    <div className="flex min-w-0 flex-col items-start gap-1">
      <form action={action}>
        <input type="hidden" name="enabled" value={enabled ? "false" : "true"} />
        <button
          type="submit"
          role="switch"
          aria-checked={enabled}
          aria-label="Activer ou suspendre les règles de relance automatique"
          aria-busy={pending}
          disabled={pending}
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-line-strong bg-surface px-3 text-xs font-semibold text-ink transition-[background-color,border-color,transform] duration-150 ease-out hover:border-brand/35 hover:bg-brand-soft/45 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/20 disabled:cursor-wait disabled:opacity-60"
        >
          <span>{pending ? "Enregistrement…" : enabled ? "Automatique" : "Manuel"}</span>
          <span className={cn("flex h-4 w-8 items-center rounded-full p-0.5 transition-colors", enabled ? "bg-brand" : "bg-ink-subtle/35")} aria-hidden>
            <span className={cn("size-3 rounded-full bg-white shadow-sm transition-transform", enabled && "translate-x-4")} />
          </span>
        </button>
      </form>
      {state.message && <p role={state.status === "error" ? "alert" : "status"} className={cn("max-w-56 text-[10px] leading-snug", state.status === "error" ? "text-danger" : "text-ink-muted")}>{state.message}</p>}
    </div>
  );
}
