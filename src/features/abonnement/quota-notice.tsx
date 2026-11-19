import Link from "next/link";
import { ArrowRight, Info, TriangleAlert } from "lucide-react";
import { getQuotaAlerts } from "@/lib/api/subscription-status";
import { cn } from "@/lib/cn";
import { formatPercent } from "@/lib/format";
import type { QuotaKey } from "@/lib/types";
import { QUOTA_ONE_MORE, quotaLevel } from "./status-meta";

/**
 * Short quota warning where the gérant creates things (e.g. the Élèves list): from 80 % of a limit
 * of the plan, with the plan above. Only for the people who manage the subscription; nothing for
 * anyone else. Render inside <Suspense fallback={null}>.
 */
export async function QuotaNotice({ keys, className }: { keys?: QuotaKey[]; className?: string }) {
  const alerts = await getQuotaAlerts();
  const quotas = alerts?.quotas.filter((q) => !keys || keys.includes(q.key)) ?? [];
  if (!alerts || quotas.length === 0) return null;
  const atLimit = quotas.some((q) => quotaLevel(q) !== "warning");
  const Icon = atLimit ? Info : TriangleAlert;

  return (
    <div
      className={cn(
        "mb-6 flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between",
        atLimit ? "border-info/25 bg-info-soft" : "border-warning/30 bg-warning-soft",
        className,
      )}
    >
      <div className="flex min-w-0 gap-3">
        <Icon className={cn("mt-0.5 size-5 shrink-0", atLimit ? "text-info" : "text-warning")} aria-hidden />
        <div className="min-w-0 space-y-0.5 text-sm text-ink-muted">
          <p className="font-semibold text-ink">{atLimit ? "Limite de votre formule atteinte" : "Bientôt la limite de votre formule"}</p>
          {quotas.map((q) => (
            <p key={q.key}>
              {q.label} : <span className="font-semibold text-ink tabular-nums">{q.used}</span> sur {q.limit} (
              {formatPercent(Math.min(100, Math.round((q.used / q.limit) * 100)))}) avec la formule {alerts.plan.name}.{" "}
              {q.used >= q.limit
                ? `${QUOTA_ONE_MORE[q.key].charAt(0).toUpperCase()}${QUOTA_ONE_MORE[q.key].slice(1)} demande la formule ${alerts.upgradePlan?.name ?? "supérieure"}.`
                : `À ${q.limit}, il faudra la formule ${alerts.upgradePlan?.name ?? "supérieure"}.`}
            </p>
          ))}
        </div>
      </div>
      <Link
        href="/gestion/abonnement#formules"
        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 self-start rounded-lg font-semibold text-brand hover:underline sm:self-center"
      >
        Voir les formules
        <ArrowRight className="size-4" aria-hidden />
      </Link>
    </div>
  );
}
