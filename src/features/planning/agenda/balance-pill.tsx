import { CircleAlert, CircleCheck, CircleDashed, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import type { BalancePill as BalancePillData } from "@/lib/types";

const TONES: Record<BalancePillData["tone"], { className: string; icon: LucideIcon }> = {
  success: { className: "border-success/25 bg-success-soft text-success", icon: CircleCheck },
  danger: { className: "border-danger/25 bg-danger-soft text-danger", icon: CircleAlert },
  neutral: { className: "border-line-strong bg-subtle text-ink-muted", icon: CircleDashed },
};

type BalancePillProps = {
  /** Computed by the API (R02): « Solde : 6 h 30 restantes / 20 h », « Solde : 480 € à payer »… */
  pill: BalancePillData;
  /** Show the detail (« Déficit : 1 h 30 à couvrir ») under the pill; otherwise only screen readers and the tooltip get it. */
  showDetail?: boolean;
  id?: string;
  className?: string;
};

/**
 * Balance pill next to the « Élève » field of the booking form (R02). The tone colour always
 * comes with an icon and the text, so the state never relies on colour alone. The detail (hours
 * deficit when an amount is due, due date) stays accessible.
 */
export function BalancePill({ pill, showDetail = false, id, className }: BalancePillProps) {
  const tone = TONES[pill.tone];
  const Icon = tone.icon;
  const wrapped = showDetail && Boolean(pill.detail);
  const badge = (
    <span
      id={wrapped ? undefined : id}
      title={pill.detail}
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold tabular-nums",
        tone.className,
        !wrapped && className,
      )}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden strokeWidth={2.25} />
      <span className="min-w-0">{pill.label}</span>
      {pill.detail && !wrapped && <span className="sr-only">. {pill.detail}</span>}
    </span>
  );
  if (!wrapped) return badge;
  return (
    <span id={id} className={cn("inline-flex max-w-full flex-col items-start gap-1", className)}>
      {badge}
      <span className="text-xs font-medium text-ink-muted">{pill.detail}</span>
    </span>
  );
}
