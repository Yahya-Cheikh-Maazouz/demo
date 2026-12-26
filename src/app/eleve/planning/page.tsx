import type { Metadata } from "next";
import { Suspense } from "react";
import { Clock3 } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { CodeSessionsSection, CodeSessionsSectionSkeleton } from "@/features/cours-code/code-sessions-section";
import { PersonalCalendar } from "@/features/planning/personal-calendar";
import { parsePersonalCalendarQuery } from "@/features/planning/personal-calendar-query";
import { agendaRange } from "@/features/planning/agenda/agenda-range";
import { BookingSection, BookingSectionSkeleton } from "@/features/planning/booking/booking-section";
import { RequestConfirmation } from "@/features/planning/booking/request-confirmation";
import { parsePlanningQuery, planningHref } from "@/features/planning/booking-query";
import { CalendarFeedBody, CalendarFeedHeader, CalendarFeedSkeleton } from "@/features/planning/calendar-feed";
import { PlanningFeedbackProvider, PlanningFeedbackRegion } from "@/features/planning/planning-feedback";
import { SecretariatPill } from "@/features/planning/planning-sections";
import { ReservationsSection, ReservationsSectionSkeleton } from "@/features/planning/reservations/reservations-section";
import { getNow, getStudentPersonalCalendar } from "@/lib/api/eleve";
import { dayKey } from "@/lib/format";

export const metadata: Metadata = {
  title: "Mon planning",
};

type SearchParams = PageProps<"/eleve/planning">["searchParams"];

/** Banner after a booking (?demande=<lesson id>), naming the instructor and the slot. */
async function Confirmation({ searchParams }: { searchParams: SearchParams }) {
  const query = parsePlanningQuery(await searchParams);
  return <RequestConfirmation requestId={query.requestId} dismissHref={planningHref(query, {}, "")} />;
}

/** Section 1: month calendar and slots of the instructor and office in the URL. */
async function Booking({ searchParams }: { searchParams: SearchParams }) {
  return <BookingSection query={parsePlanningQuery(await searchParams)} />;
}

/** Section 3: tab and highlighted row from the URL. */
async function Reservations({ searchParams }: { searchParams: SearchParams }) {
  const query = parsePlanningQuery(await searchParams);
  return (
    <ReservationsSection
      view={query.view}
      highlightId={query.requestId}
      tabHrefs={{
        upcoming: planningHref(query, { view: "upcoming" }, "mes-rendez-vous"),
        history: planningHref(query, { view: "history" }, "mes-rendez-vous"),
      }}
    />
  );
}

/** Read-only agenda of the signed-in student's lessons and registered classroom code sessions. */
async function PersonalAgenda({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const todayKey = dayKey(await getNow());
  const query = parsePersonalCalendarQuery(params, todayKey, "agendaVue", "agendaDate");
  const range = agendaRange(query);
  const events = await getStudentPersonalCalendar(range.from, range.to);
  return <PersonalCalendar title="Mes rendez-vous" audience="student" href="/eleve/planning" query={query} todayKey={todayKey} events={events} searchParams={params} viewKey="agendaVue" dateKey="agendaDate" />;
}

function PersonalAgendaSkeleton() {
  return <Card aria-busy="true" className="h-[34rem] animate-pulse bg-subtle" />;
}

/**
 * Student planning, three numbered sections like the client's mockup of 18 Nov 2026:
 * 1. « Réserver une leçon » (month calendar of the instructor's free 1-hour slots), 2. « Cours de
 * code en salle », 3. « Mes réservations » (À venir / Historique), then the iCal subscription.
 * The anchors #reserver and #cours-de-code sit on wrappers outside the Suspense boundaries, so a
 * link lands on them while the sections stream; #mes-rendez-vous is on section 3's card and skeleton.
 */
export default function StudentPlanningPage({ searchParams }: PageProps<"/eleve/planning">) {
  return (
    <>
      <PageHeader
        eyebrow="Espace élève"
        title="Mon planning"
        description="Consultez vos rendez-vous, choisissez une vue et gérez vos réservations."
        actions={
          <>
            <ButtonLink href="/eleve/disponibilites" variant="secondary" icon={<Clock3 className="size-4" aria-hidden />} className="self-center">
              Mes disponibilités
            </ButtonLink>
            <Suspense fallback={<Skeleton className="h-15 w-52 rounded-2xl" />}>
              <SecretariatPill />
            </Suspense>
          </>
        }
      />

      <Suspense fallback={null}>
        <Confirmation searchParams={searchParams} />
      </Suspense>

      <Suspense fallback={<PersonalAgendaSkeleton />}>
        <PersonalAgenda searchParams={searchParams} />
      </Suspense>

      <div className="grid gap-4 lg:gap-2 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div id="reserver" className="scroll-mt-24 xl:col-span-2">
          <Suspense fallback={<BookingSectionSkeleton />}>
            <Booking searchParams={searchParams} />
          </Suspense>
        </div>

        <div id="cours-de-code" className="scroll-mt-24 xl:[&>*]:h-full">
          <Suspense fallback={<CodeSessionsSectionSkeleton />}>
            <CodeSessionsSection />
          </Suspense>
        </div>

        {/* One block, so the empty feedback region adds no gap; on a wide screen the agenda card fills the column so both columns end level. #mes-rendez-vous is on the section's card and skeleton. */}
        <div className="min-w-0 xl:flex xl:flex-col">
          <PlanningFeedbackProvider>
            <PlanningFeedbackRegion />
            <Suspense fallback={<ReservationsSectionSkeleton />}>
              <Reservations searchParams={searchParams} />
            </Suspense>
          </PlanningFeedbackProvider>

          {/* Under the reservations, in the column the code-session table leaves empty. */}
          <Card className="mt-4 w-full lg:mt-2 xl:flex-1">
            <CalendarFeedHeader />
            <Suspense fallback={<CalendarFeedSkeleton />}>
              <CalendarFeedBody />
            </Suspense>
          </Card>
        </div>
      </div>
    </>
  );
}
