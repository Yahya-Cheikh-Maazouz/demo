import { ArrowRight, CircleAlert, TriangleAlert } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { formatPercent } from "@/lib/format";
import type { QuotaKey } from "@/lib/types";
import { QUOTA_ONE_MORE } from "./status-meta";
import { getQuotaAlerts } from "@/lib/api/subscription-status";

/**
 * A compact quota overview where the gérant creates things (for example, on the Élèves page).
 * Only shown to subscription managers from 80% usage onward.
 */
export async function QuotaNotice({ keys, className }: { keys?: QuotaKey[]; className?: string }) {
  const alerts = await getQuotaAlerts();
  const quotas = alerts?.quotas.filter((q) => !keys || keys.includes(q.key)) ?? [];
  if (!alerts || quotas.length === 0) return null;

  const overLimit = quotas.some((q) => q.used > q.limit);
  const atLimit = quotas.some((q) => q.used >= q.limit);
  const Icon = overLimit ? CircleAlert : TriangleAlert;
  const title = overLimit
    ? "Une limite de votre formule est dépassée"
    : atLimit
      ? "La capacité de votre formule est atteinte"
      : "Anticipez la limite de votre formule";

  return (
    <aside
      aria-label="Utilisation des limites de l’abonnement"
      className={cn(
        "relative mb-3 overflow-hidden rounded-2xl border bg-surface shadow-sm",
        overLimit ? "border-danger/25" : "border-warning/30",
        className,
      )}
    >
      <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1", overLimit ? "bg-danger" : "bg-warning")} />
      <div className="grid gap-3 py-3 pr-3 pl-4 sm:grid-cols-[minmax(0,1fr)_minmax(13rem,0.8fr)_auto] sm:items-center sm:gap-4 sm:py-3 sm:pr-4 sm:pl-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", overLimit ? "bg-danger-soft text-danger" : "bg-warning-soft text-warning")}>
            <Icon className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h2 className="text-sm font-bold tracking-tight text-ink">{title}</h2>
              <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums", overLimit ? "bg-danger-soft text-danger" : "bg-warning-soft text-warning")}>
                {overLimit ? "DÉPASSEMENT" : atLimit ? "LIMITE ATTEINTE" : "À SURVEILLER"}
              </span>
            </div>
            <p className="mt-0.5 text-xs leading-snug text-ink-muted">
              {quotas.map((q) => q.used >= q.limit
                ? alerts.upgradePlan
                  ? `${QUOTA_ONE_MORE[q.key]} nécessite la formule ${alerts.upgradePlan.name}`
                  : `Limite atteinte pour ${q.label.toLocaleLowerCase("fr-FR")}`
                : alerts.upgradePlan
                  ? `À ${q.limit} ${q.label.toLocaleLowerCase("fr-FR")}, la formule ${alerts.upgradePlan.name} sera nécessaire`
                  : `La limite incluse est de ${q.limit} ${q.label.toLocaleLowerCase("fr-FR")}`,
              ).join(" · ")}
            </p>
          </div>
        </div>

        <div className={cn("grid gap-2", quotas.length > 1 && "sm:grid-cols-2")}>
          {quotas.map((quota) => {
            const percent = quota.limit > 0 ? Math.round((quota.used / quota.limit) * 100) : 100;
            const clampedPercent = Math.min(100, percent);
            return (
              <div key={quota.key} className="min-w-0 rounded-xl border border-line bg-subtle/50 px-2.5 py-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[11px] font-semibold text-ink-muted">{quota.label}</span>
                  <span className="shrink-0 text-xs font-bold tabular-nums text-ink">
                    {quota.used} <span className="font-medium text-ink-subtle">/ {quota.limit}</span>
                    <span className="ml-1.5 text-[10px] text-ink-subtle">{formatPercent(percent)}</span>
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label={`${quota.label} utilisés`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={clampedPercent}
                  aria-valuetext={`${quota.used} sur ${quota.limit} (${formatPercent(percent)})`}
                  className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface"
                >
                  <span className={cn("block h-full rounded-full transition-[width]", overLimit ? "bg-danger" : "bg-warning")} style={{ width: `${clampedPercent}%` }} />
                </div>
              </div>
            );
          })}
        </div>

        <ButtonLink
          href="/gestion/abonnement#formules"
          variant="secondary"
          size="sm"
          className="justify-between text-brand sm:justify-center"
        >
          Voir les formules <ArrowRight className="size-4" aria-hidden />
        </ButtonLink>
      </div>
    </aside>
  );
}
