import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { DayView } from "@/features/relances/day-view";
import { ReminderRulesForm } from "@/features/relances/rules-form";
import { getStaffUser } from "@/lib/api/gestion";
import { getReminderRules, getRemindersDay } from "@/lib/api/relances";
import { cn } from "@/lib/cn";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Automatisations" };

type SearchParams = PageProps<"/gestion/automatisations">["searchParams"];

async function AutomationsContent({ searchParams }: { searchParams: SearchParams }) {
  const user = await getStaffUser();
  if (!can(user, "eleves.gerer")) return <AccessDenied what="aux relances des élèves" />;
  const [{ vue }, day, settings] = await Promise.all([searchParams, getRemindersDay(), getReminderRules()]);
  const onSettings = vue === "reglages" || vue === "messagerie";
  const { rules, ...rest } = settings;
  const tab = (current: boolean) => cn("-mb-px flex min-h-11 items-center gap-1.5 border-b-[3px] px-3 text-[13px] font-semibold", current ? "border-brand text-brand" : "border-transparent text-ink-muted hover:text-ink");

  return (
    <>
      <nav aria-label="Automatisations" className="mb-3.5 flex border-b border-line-strong">
        <Link href="/gestion/automatisations" aria-current={onSettings ? undefined : "page"} className={tab(!onSettings)}>
          Relances du jour <span className="rounded-full bg-[#e3f4ee] px-1.5 text-[13px] font-bold text-brand-strong tabular-nums">{day.queue.length}</span>
        </Link>
        <Link href="/gestion/automatisations?vue=reglages" aria-current={onSettings ? "page" : undefined} className={tab(onSettings)}>Réglages</Link>
      </nav>
      {onSettings ? <ReminderRulesForm {...rest} saved={rules} mailboxOpen={vue === "messagerie"} /> : <DayView day={day} canManage={settings.canEdit} />}
    </>
  );
}

export default function AutomationsPage({ searchParams }: PageProps<"/gestion/automatisations">) {
  return (
    <div data-white-page className="lg:pt-4 2xl:px-[78px]">
      <Suspense
        fallback={
          <div className="space-y-3">
            <LoadingLabel>Chargement des relances…</LoadingLabel>
            <Skeleton className="h-11 w-full rounded-lg" />
            <Skeleton className="h-[34px] w-full rounded-lg" />
            <Skeleton className="h-[32rem] rounded-xl" />
          </div>
        }
      >
        <AutomationsContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
