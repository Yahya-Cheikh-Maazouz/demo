import Link from "next/link";
import {
  Banknote,
  BellRing,
  CalendarClock,
  CalendarX2,
  CarFront,
  CheckCheck,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  FileClock,
  GraduationCap,
  RefreshCw,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { buttonStyles } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { ReminderReply } from "@/lib/student-reminders";
import type { DashboardAlert, DashboardAlertKind, DashboardAlerts } from "@/lib/types";

function hrefFor(value: string | null, fallback: string) {
  if (!value) return fallback.startsWith("#") ? `/gestion${fallback}` : fallback;
  return value.startsWith("#") ? `/gestion${value}` : value;
}

const ALERT_STYLE: Record<DashboardAlertKind, { icon: LucideIcon; color: string; chipColor: string }> = {
  finance: { icon: Banknote, color: "bg-danger-soft text-danger ring-danger/15", chipColor: "bg-danger-soft text-danger" },
  eleves: { icon: UsersRound, color: "bg-brand-soft text-brand ring-brand/15", chipColor: "bg-brand-soft text-brand" },
  pieces: { icon: FileClock, color: "bg-warning-soft text-warning ring-warning/15", chipColor: "bg-warning-soft text-warning" },
  soldes: { icon: Clock3, color: "bg-warning-soft text-warning ring-warning/15", chipColor: "bg-warning-soft text-warning" },
  vehicules: { icon: CarFront, color: "bg-warning-soft text-warning ring-warning/15", chipColor: "bg-warning-soft text-warning" },
  planning: { icon: CalendarClock, color: "bg-info-soft text-info ring-info/15", chipColor: "bg-info-soft text-info" },
  examens: { icon: GraduationCap, color: "bg-[var(--color-motif-examen-soft)] text-[var(--color-motif-examen)] ring-[color:var(--color-motif-examen)]/15", chipColor: "bg-[var(--color-motif-examen-soft)] text-[var(--color-motif-examen)]" },
  annulations_tardives: { icon: CalendarX2, color: "bg-warning-soft text-warning ring-warning/15", chipColor: "bg-warning-soft text-warning" },
  annulations_terrain: { icon: CalendarX2, color: "bg-[var(--color-motif-rdv-pedagogique-soft)] text-[var(--color-motif-rdv-pedagogique)] ring-[color:var(--color-motif-rdv-pedagogique)]/15", chipColor: "bg-[var(--color-motif-rdv-pedagogique-soft)] text-[var(--color-motif-rdv-pedagogique)]" },
  demandes_moniteurs: { icon: UsersRound, color: "bg-[var(--color-motif-administration-soft)] text-[var(--color-motif-administration)] ring-[color:var(--color-motif-administration)]/15", chipColor: "bg-[var(--color-motif-administration-soft)] text-[var(--color-motif-administration)]" },
  conflits_synchro: { icon: RefreshCw, color: "bg-danger-soft text-danger ring-danger/15", chipColor: "bg-danger-soft text-danger" },
  evaluations: { icon: ClipboardCheck, color: "bg-[var(--color-motif-evaluation-soft)] text-[var(--color-motif-evaluation)] ring-[color:var(--color-motif-evaluation)]/15", chipColor: "bg-[var(--color-motif-evaluation-soft)] text-[var(--color-motif-evaluation)]" },
  absences: { icon: CalendarX2, color: "bg-danger-soft text-danger ring-danger/15", chipColor: "bg-danger-soft text-danger" },
};

function AlertRow({ alert }: { alert: DashboardAlert }) {
  const { icon: Icon, color, chipColor } = ALERT_STYLE[alert.kind];
  return (
    <li className="py-1.5 first:pt-0 last:pb-0">
      <div className="rounded-xl border border-line/80 bg-surface p-2.5 transition-[border-color,background-color,box-shadow] hover:border-line-strong hover:bg-subtle/45 hover:shadow-sm">
        <Link href={hrefFor(alert.href, "/gestion")} className="group/alert flex items-start gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35">
          <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset", color)}>
            <Icon className="size-4" strokeWidth={2} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="mb-0.5 flex flex-wrap items-center gap-1.5">
              <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold leading-none", chipColor)}>{alert.chip}</span>
              <span className="text-[10px] font-semibold tabular-nums text-ink-subtle">{alert.count}</span>
            </span>
            <span className="block text-xs leading-snug font-semibold text-ink">{alert.label}</span>
          </span>
          <ChevronRight className="mt-2 size-4 shrink-0 text-ink-subtle transition-transform group-hover/alert:translate-x-0.5 group-hover/alert:text-brand" aria-hidden />
        </Link>
        {alert.details.length > 0 && (
          <ul className="mt-1.5 space-y-0.5 border-l-2 border-line pl-2">
            {alert.details.slice(0, 2).map((item) => (
              <li key={item.id}>
                <Link href={hrefFor(item.href, alert.href)} className="flex min-w-0 items-baseline justify-between gap-2 rounded px-1 py-0.5 text-[10px] leading-snug text-ink-muted hover:bg-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35">
                  <span className="truncate">{item.label}</span>
                  {item.detail && <span className="shrink-0 truncate text-ink-subtle">{item.detail}</span>}
                </Link>
              </li>
            ))}
            {alert.details.length > 2 && <li className="px-1 pt-0.5 text-[10px] font-medium text-ink-subtle">+ {alert.details.length - 2} autres</li>}
          </ul>
        )}
      </div>
    </li>
  );
}

/** Header notification center: actionable internal alerts, grouped by category. */
export function StaffNotifications({ alerts, replies }: { alerts: DashboardAlerts; replies: ReminderReply[] }) {
  const count = alerts.items.length + (replies.length > 0 ? 1 : 0);
  return (
    <details className="group relative">
      <summary
        className={cn(
          buttonStyles({ variant: "ghost", className: "size-(--button-height) rounded-xl border-0 bg-transparent p-0 text-ink-muted shadow-none hover:bg-subtle focus-visible:ring-4 focus-visible:ring-brand/20" }),
          "relative shrink-0 cursor-pointer list-none transition-colors [&::-webkit-details-marker]:hidden",
        )}
        aria-label={`Notifications internes${count ? ` : ${count} alertes` : ""}`}
        title="Notifications internes"
      >
        <span className="flex size-9 items-center justify-center rounded-xl text-brand">
          <BellRing className="size-6" strokeWidth={1.9} aria-hidden />
        </span>
        {count > 0 && <span aria-hidden className="absolute -top-1 -right-1 flex min-h-5 min-w-5 items-center justify-center rounded-full border-2 border-canvas bg-danger px-1 text-[9px] leading-none font-bold tabular-nums text-white shadow-sm">{count > 9 ? "9+" : count}</span>}
      </summary>
      <section aria-label="Centre des notifications internes" className="invisible absolute top-full right-0 z-50 mt-2 w-[26rem] origin-top-right max-sm:fixed max-sm:inset-x-2 max-sm:top-14 max-sm:w-auto max-h-[calc(100dvh-4.5rem)] overflow-y-auto rounded-2xl border border-line bg-surface opacity-0 shadow-raised transition-[opacity,translate,visibility] duration-150 starting:-translate-y-1 group-open:visible group-open:translate-y-0 group-open:opacity-100">
        <header className="flex items-center justify-between gap-3 border-b border-line bg-subtle/45 px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-xl text-brand"><BellRing className="size-5" aria-hidden /></span>
            <span className="min-w-0"><span className="block text-sm font-bold text-ink">Notifications</span><span className="block text-[11px] text-ink-muted">Alertes internes à traiter</span></span>
          </div>
          <span className="rounded-full border border-line bg-surface px-2 py-1 text-xs font-bold tabular-nums text-ink-muted">{count}</span>
        </header>
        {count === 0 ? (
          <p className="flex items-center gap-2.5 px-3 py-5 text-sm font-medium text-ink-muted"><CheckCheck className="size-5 text-success" aria-hidden />Vous êtes à jour.</p>
        ) : (
          <ul className="max-h-[min(62vh,30rem)] divide-y divide-line/70 overflow-y-auto px-2.5 py-1.5">
            {replies.length > 0 && (
              <AlertRow
                alert={{
                  kind: "eleves", chip: "Relances", count: replies.length, label: "Réponses d’élèves à traiter", href: "/gestion/automatisations#reponses",
                  details: replies.map((r) => ({ id: r.id, label: r.name, detail: r.channel, href: "/gestion/automatisations#reponses" })),
                }}
              />
            )}
            {alerts.items.map((alert) => <AlertRow key={alert.kind} alert={alert} />)}
          </ul>
        )}
        <footer className="border-t border-line bg-subtle/35 px-3 py-2.5">
          <Link href="/gestion#tdb-alertes" className="inline-flex min-h-8 items-center gap-1.5 text-xs font-semibold text-brand hover:underline focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35">
            Voir toutes les alertes <ChevronRight className="size-3.5" aria-hidden />
          </Link>
        </footer>
      </section>
    </details>
  );
}
