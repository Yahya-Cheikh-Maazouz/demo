import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { PersonalCalendar } from "@/features/planning/personal-calendar";
import { parsePersonalCalendarQuery } from "@/features/planning/personal-calendar-query";
import { agendaRange } from "@/features/planning/agenda/agenda-range";
import { getStudentCalendar, getStaffNow, getStaffUser } from "@/lib/api/gestion";
import { dayKey } from "@/lib/format";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Planning de l’élève" };

const ID = /^[\w-]{1,64}$/;
type SearchParams = PageProps<"/gestion/eleves/[id]/planning">["searchParams"];

async function CalendarContent({ params, searchParams }: { params: PageProps<"/gestion/eleves/[id]/planning">["params"]; searchParams: SearchParams }) {
  const [{ id }, queryParams, user] = await Promise.all([params, searchParams, getStaffUser()]);
  if (!ID.test(id)) return <AccessDenied what="au planning de cet élève" />;
  if (!can(user, "eleves.voir")) return <AccessDenied what="au planning de cet élève" />;

  const todayKey = dayKey(await getStaffNow());
  const query = parsePersonalCalendarQuery(queryParams, todayKey);
  const range = agendaRange(query);
  const calendar = await getStudentCalendar(id, range.from, range.to);
  if (!calendar) return <AccessDenied what="au planning de cet élève" />;

  return (
    <div className="space-y-3">
      <PageHeader
        title={`Planning de ${calendar.name}`}
        actions={<Link href={`/gestion/eleves/${encodeURIComponent(id)}`} className="inline-flex min-h-10 items-center rounded-xl border border-line bg-surface px-3.5 text-sm font-semibold text-ink hover:bg-subtle">Retour à la fiche</Link>}
      />
      <PersonalCalendar title="Rendez-vous" audience="student" href={`/gestion/eleves/${encodeURIComponent(id)}/planning`} query={query} todayKey={todayKey} events={calendar.events} searchParams={queryParams} />
    </div>
  );
}

function CalendarSkeleton() {
  return <Card aria-busy="true" className="h-[34rem] animate-pulse bg-subtle" />;
}

export default function StudentPlanningPage({ params, searchParams }: PageProps<"/gestion/eleves/[id]/planning">) {
  return <Suspense fallback={<CalendarSkeleton />}><CalendarContent params={params} searchParams={searchParams} /></Suspense>;
}
