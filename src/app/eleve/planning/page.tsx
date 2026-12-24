import type { Metadata } from "next";
import { Suspense } from "react";
import { Clock3 } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { CodeSessionsSection, CodeSessionsSectionSkeleton } from "@/features/cours-code/code-sessions-section";
import { BookingSection, BookingSectionSkeleton } from "@/features/planning/booking/booking-section";
import { RequestConfirmation } from "@/features/planning/booking/request-confirmation";
import { parsePlanningQuery, planningHref } from "@/features/planning/booking-query";
import { CalendarFeedBody, CalendarFeedHeader, CalendarFeedSkeleton } from "@/features/planning/calendar-feed";
import { PlanningFeedbackProvider, PlanningFeedbackRegion } from "@/features/planning/planning-feedback";
import { SecretariatPill } from "@/features/planning/planning-sections";
import { ReservationsSection, ReservationsSectionSkeleton } from "@/features/planning/reservations/reservations-section";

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
        eyebrow="Mon planning"
        title="Votre prochaine leçon commence ici."
        description="Réservez une leçon, inscrivez-vous aux cours de code et suivez tous vos rendez-vous."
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
