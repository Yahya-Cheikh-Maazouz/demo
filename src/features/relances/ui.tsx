"use client";

// Small pieces shared by the « Élèves » and « Automatisations » screens: the compact buttons, the
// centred modal and the call of a Server Action with its error kept on screen.

import { useState, useTransition, type ComponentProps, type ReactNode } from "react";
import { CircleAlert } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/cn";
import { compact, type CompactTone } from "./compact";

export { compact };

export function CompactButton({ tone, small, className, type = "button", ...props }: ComponentProps<"button"> & { tone?: CompactTone; small?: boolean }) {
  return <button type={type} className={compact(tone, small, className)} {...props} />;
}

/** The modal of the module: 620 px, blurred green backdrop, square « × ». Mount it only while open. */
export function ModuleDialog({ className, ...props }: Omit<ComponentProps<typeof Dialog>, "open" | "variant">) {
  return (
    <Dialog
      open
      className={cn(
        "sm:max-w-[620px]! sm:rounded-2xl! backdrop:bg-[#0c2b27]/55 backdrop:backdrop-blur-[3px]",
        "[&_h2]:text-xl [&_button[aria-label=Fermer]]:mt-0 [&_button[aria-label=Fermer]]:mr-0 [&_button[aria-label=Fermer]]:size-9 [&_button[aria-label=Fermer]]:rounded-lg [&_button[aria-label=Fermer]]:border [&_button[aria-label=Fermer]]:border-line-strong max-sm:[&_button[aria-label=Fermer]]:size-11",
        className,
      )}
      {...props}
    />
  );
}

export function DialogFooter({ children }: { children: ReactNode }) {
  return <div className="mt-4 flex flex-wrap justify-end gap-2">{children}</div>;
}

export function ErrorNote({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="mt-3 flex items-start gap-1.5 rounded-lg bg-danger-soft px-3 py-2 text-[13px] font-medium text-danger">
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

type Outcome = { ok: true } | { ok: false; error: string };

/**
 * Runs a Server Action once at a time. A refusal or a lost connection leaves the screen as it is,
 * with the reason: the text typed is kept and the same call can be tried again.
 */
export function useRun() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  function run<R extends Outcome>(call: () => Promise<R>, onDone?: (result: Extract<R, { ok: true }>) => void) {
    if (pending) return;
    setError(null);
    start(async () => {
      try {
        const result = await call();
        if (result.ok) onDone?.(result as Extract<R, { ok: true }>);
        else setError(result.error);
      } catch {
        setError("Le serveur n'a pas répondu. Rien n'est perdu : réessayez.");
      }
    });
  }
  return { pending, error, setError, run };
}

const BADGE_TONES = {
  success: "border-success/25 bg-success-soft text-brand",
  warning: "border-warning/30 bg-warning-soft text-warning",
  danger: "border-danger/25 bg-danger-soft text-danger",
  info: "border-info/20 bg-info-soft text-[#3d5a80]",
  neutral: "border-line-strong bg-subtle text-ink-muted",
} as const;

/** Compact pastel label of the tables (11.5 px in the reference, 12 px here to stay readable). */
export function Tag({ tone, strong, className, children }: { tone: keyof typeof BADGE_TONES; strong?: boolean; className?: string; children: ReactNode }) {
  return (
    <span className={cn("inline-block max-w-full rounded-md border px-1.5 py-px text-xs leading-[1.35] text-balance", strong ? "font-bold" : "font-medium", BADGE_TONES[tone], className)}>
      {children}
    </span>
  );
}
