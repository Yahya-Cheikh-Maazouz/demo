import { Disclosure } from "@/components/ui/disclosure";
import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { AccessDenied } from "@/components/gestion/access-denied";
import { staffSections } from "@/components/gestion/staff-shell";
import type { StaffSection } from "@/components/gestion/staff-nav";
import { cn } from "@/lib/cn";
import { AlertsCard, AlertsCardSkeleton } from "@/features/tableau-de-bord/alerts-card";
import { DashboardToastProvider } from "@/features/tableau-de-bord/dashboard-toast";
import { EInvoicingCard, EInvoicingCardSkeleton } from "@/features/tableau-de-bord/e-invoicing-card";
import { ExamsPlacesCard, ExamsPlacesCardSkeleton } from "@/features/tableau-de-bord/exams-places-card";
import { DashboardGreeting, DashboardGreetingSkeleton } from "@/features/tableau-de-bord/header";
import { KpiTiles, KpiTilesSkeleton } from "@/features/tableau-de-bord/kpi-tiles";
import { RegistrationsCard, RegistrationsCardSkeleton } from "@/features/tableau-de-bord/registrations-card";
import { RequestsSection, RequestsSectionSkeleton } from "@/features/tableau-de-bord/requests-section";
import { RevenueCard, RevenueCardSkeleton } from "@/features/tableau-de-bord/revenue-card";
import { StudentStatusesCard, StudentStatusesCardSkeleton } from "@/features/tableau-de-bord/student-statuses-card";
import { TodayLessons, TodayLessonsSkeleton } from "@/features/tableau-de-bord/today-lessons";
import { UpcomingExams, UpcomingExamsSkeleton } from "@/features/tableau-de-bord/upcoming-exams";
import { getStaffUser } from "@/lib/api/gestion";
import { getSubscriptionStatus } from "@/lib/api/subscription-status";

export const metadata: Metadata = { title: "Tableau de bord" };

const SECTION_PATHS: Record<StaffSection, string> = {
  accueil: "/gestion",
  planning: "/gestion/planning",
  "cours-code": "/gestion/cours-code",
  eleves: "/gestion/eleves",
  evaluations: "/gestion/evaluations",
  caisse: "/gestion/caisse",
  administratif: "/gestion/administratif/devis-factures",
  reglages: "/gestion/reglages",
  abonnement: "/gestion/abonnement",
};

/**
 * A row of cards (D13): stacked on a phone, side by side from `lg`. A card the person may not see
 * renders nothing: its cell collapses (`empty:hidden`) and the others share the row.
 */
function CardRow({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("grid items-stretch gap-4 lg:auto-cols-fr lg:grid-flow-col", className)}>{children}</div>;
}

function Cell({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("min-w-0 empty:hidden", className)}>{children}</div>;
}

/**
 * The dashboard of the gérant and the secretariat (« Tableau de bord », 6 Dec 2026, D1–D13): the
 * greeting, the six indicators, the lessons of the day and the coming exams, the three action
 * cards, the students and turnover, then the requests waiting for a decision.
 * Every block reads its own data in its own <Suspense> and leaves itself out without its
 * right. The people who do not follow students go straight to the first section they may see;
 * a suspended school, to the subscription page.
 */
async function HomeOrFirstSection() {
  const [user, status] = await Promise.all([getStaffUser(), getSubscriptionStatus()]);
  const sections = staffSections(user, status);
  if (!sections.includes("accueil")) {
    const first = sections[0];
    if (!first) return <AccessDenied what="à l'espace gestion" />;
    redirect(SECTION_PATHS[first]);
  }

  return (
    <DashboardToastProvider>
      <div className="dashboard-page space-y-5">
        <Suspense fallback={<DashboardGreetingSkeleton />}>
          <DashboardGreeting />
        </Suspense>

        <Suspense fallback={<KpiTilesSkeleton />}>
          <KpiTiles />
        </Suspense>

        <div className="grid items-start gap-4 lg:gap-5 lg:grid-cols-3">
          <Cell className="lg:col-span-2">
            <Suspense fallback={<TodayLessonsSkeleton />}>
              <TodayLessons />
            </Suspense>
          </Cell>
          <Cell>
            <Suspense fallback={<UpcomingExamsSkeleton />}>
              <UpcomingExams />
            </Suspense>
          </Cell>
        </div>

        <CardRow>
          <Cell>
            <Suspense fallback={<AlertsCardSkeleton />}>
              <AlertsCard />
            </Suspense>
          </Cell>
          <Cell>
            <Suspense fallback={<EInvoicingCardSkeleton />}>
              <EInvoicingCard />
            </Suspense>
          </Cell>
          <Cell>
            <Suspense fallback={<ExamsPlacesCardSkeleton />}>
              <ExamsPlacesCard />
            </Suspense>
          </Cell>
        </CardRow>

        <Disclosure title="Statistiques des élèves et chiffre d’affaires">
          <CardRow className="lg:max-xl:grid-flow-row">
            <Cell>
              <Suspense fallback={<StudentStatusesCardSkeleton />}>
                <StudentStatusesCard />
              </Suspense>
            </Cell>
            <Cell>
              <Suspense fallback={<RegistrationsCardSkeleton />}>
                <RegistrationsCard />
              </Suspense>
            </Cell>
            <Cell>
              <Suspense fallback={<RevenueCardSkeleton />}>
                <RevenueCard />
              </Suspense>
            </Cell>
          </CardRow>
        </Disclosure>

        <RequestsSection />
      </div>
    </DashboardToastProvider>
  );
}

/** The whole page while the person's rights are read: the same blocks, in the same places. */
function HomeSkeleton() {
  return (
    <div className="dashboard-page space-y-5">
      <DashboardGreetingSkeleton />
      <KpiTilesSkeleton />
      <div className="grid items-start gap-4 lg:gap-5 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <TodayLessonsSkeleton />
        </div>
        <UpcomingExamsSkeleton />
      </div>
      <CardRow>
        <AlertsCardSkeleton />
        <EInvoicingCardSkeleton />
        <ExamsPlacesCardSkeleton />
      </CardRow>
      <CardRow className="lg:max-xl:grid-flow-row">
        <StudentStatusesCardSkeleton />
        <RegistrationsCardSkeleton />
        <RevenueCardSkeleton />
      </CardRow>
      <RequestsSectionSkeleton />
    </div>
  );
}

export default function GestionPage() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <HomeOrFirstSection />
    </Suspense>
  );
}
