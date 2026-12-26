import type { Metadata } from "next";
import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { PersonalCalendar } from "@/features/planning/personal-calendar";
import { parsePersonalCalendarQuery } from "@/features/planning/personal-calendar-query";
import { agendaRange } from "@/features/planning/agenda/agenda-range";
import { PlanningAccess } from "@/features/moniteur/planning-access";
import { getInstructorCalendar, getNow } from "@/lib/api/moniteur";
import { dayKey } from "@/lib/format";

export const metadata: Metadata = { title: "Mon planning" };

type SearchParams = PageProps<"/moniteur/planning">["searchParams"];

async function CalendarContent({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const now = await getNow();
  const todayKey = dayKey(now);
  const query = parsePersonalCalendarQuery(params, todayKey);
  const range = agendaRange(query);
  const events = await getInstructorCalendar(range.from, range.to);
  return <>
    <PageHeader title="Mon planning" description="Retrouvez vos leçons et indisponibilités sur la semaine." />
    <PersonalCalendar title="Mon planning" audience="instructor" href="/moniteur/planning" query={query} todayKey={todayKey} events={events} searchParams={params} />
  </>;
}

function CalendarSkeleton() {
  return <Card aria-busy="true" className="h-[34rem] animate-pulse bg-subtle" />;
}

export default function InstructorPlanningPage({ searchParams }: PageProps<"/moniteur/planning">) {
  return (
    <Suspense fallback={<CalendarSkeleton />}>
      <PlanningAccess>
        <CalendarContent searchParams={searchParams} />
      </PlanningAccess>
    </Suspense>
  );
}
