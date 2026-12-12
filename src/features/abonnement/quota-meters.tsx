import { Ban, Info, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/cn";
import type { Quota } from "@/lib/types";
import { QUOTA_ONE_MORE, quotaLevel, type QuotaLevel } from "./status-meta";

const BAR: Record<QuotaLevel, string> = { ok: "bg-brand", warning: "bg-warning", limit: "bg-info", over: "bg-danger" };

/**
 * Usage of the plan's limits, one meter per quota. From 80 % a warning; at the limit, adding one
 * more needs the plan above; above it, an alarm. Each level is written next to the bar, never shown
 * by its color only.
 */
export function QuotaMeters({ quotas, className }: { quotas: Quota[]; className?: string }) {
  return (
    <ul className={className ?? "space-y-4"}>
      {quotas.map((quota) => {
        const level = quotaLevel(quota);
        const percent = quota.limit > 0 ? Math.min(100, Math.round((quota.used / quota.limit) * 100)) : 100;
        return (
          <li key={quota.key} className="min-w-0">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-semibold text-ink">{quota.label}</span>
              <span className="text-ink-muted tabular-nums">
                <span className="font-bold text-ink">{quota.used}</span> / {quota.limit} · {percent} %
              </span>
            </div>
            <div
              role="meter"
              aria-label={quota.label}
              aria-valuemin={0}
              aria-valuemax={quota.limit}
              aria-valuenow={Math.min(quota.used, quota.limit)}
              aria-valuetext={`${quota.used} sur ${quota.limit}`}
              className="mt-1.5 h-2 overflow-hidden rounded-full bg-subtle"
            >
              <div className={cn("h-full rounded-full", BAR[level])} style={{ width: `${percent}%` }} />
            </div>
            {level === "warning" && (
              <p className="mt-1.5 flex items-start gap-1.5 text-xs font-semibold text-warning">
                <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
                Bientôt la limite : 80 % ou plus utilisés
              </p>
            )}
            {level === "limit" && (
              <p className="mt-1.5 flex items-start gap-1.5 text-xs font-semibold text-info">
                <Info className="mt-px size-3.5 shrink-0" aria-hidden />
                Limite atteinte : {QUOTA_ONE_MORE[quota.key]} demande la formule supérieure
              </p>
            )}
            {level === "over" && (
              <p className="mt-1.5 flex items-start gap-1.5 text-xs font-semibold text-danger">
                <Ban className="mt-px size-3.5 shrink-0" aria-hidden />
                Limite dépassée : création bloquée (l&apos;existant reste accessible)
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
