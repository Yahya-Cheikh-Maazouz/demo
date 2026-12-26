import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { AccessDenied } from "@/components/gestion/access-denied";
import { staffSections } from "@/components/gestion/staff-shell";
import type { StaffSection } from "@/components/gestion/staff-nav";
import { StartEvaluationBanner } from "@/features/evaluation/staff/start-banner";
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
import { getGestionUser } from "@/lib/api/gestion";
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
  contrats: "/gestion/administratif/contrats",
  automatisations: "/gestion/automatisations",
  reglages: "/gestion/reglages",
  abonnement: "/gestion/abonnement",
  comptabilite: "/gestion/comptabilite",
  "compta-documents": "/gestion/comptabilite/documents",
  "compta-finances": "/gestion/comptabilite/finances",
  "compta-statistiques": "/gestion/comptabilite/statistiques",
  "compta-aide": "/gestion/comptabilite/aide",
};

/**
 * A row of cards (D13): stacked on a phone, side by side from `lg`. A card the person may not see
 * renders nothing, so the others share the row.
 */
function CardRow({ children }: { children: ReactNode }) {
  return <div className="grid gap-3 not-has-[.dashboard-card]:hidden lg:auto-cols-fr lg:grid-flow-col">{children}</div>;
}

/** The client's aligned rows: the lessons (two thirds) beside the coming exams, then the three action cards. */
function ActivityCards({ lessons, exams, alerts, billing, places }: Record<"lessons" | "exams" | "alerts" | "billing" | "places", ReactNode>) {
  return (
    <>
      <CardRow>
        <div className="grid not-has-[.dashboard-card]:hidden lg:col-span-2">{lessons}</div>
        {exams}
      </CardRow>
      <CardRow>
        {alerts}
        {billing}
        {places}
      </CardRow>
    </>
  );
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
  const [user, status] = await Promise.all([getGestionUser(), getSubscriptionStatus()]);
  const sections = staffSections(user, status);
  if (!sections.includes("accueil")) {
    const first = sections[0];
    if (!first) return <AccessDenied what="à l'espace gestion" />;
    redirect(SECTION_PATHS[first]);
  }

  return (
    <DashboardToastProvider>
      <div className="grid gap-3">
        <Suspense fallback={<DashboardGreetingSkeleton />}>
          <DashboardGreeting />
        </Suspense>

        <Suspense fallback={<KpiTilesSkeleton />}>
          <KpiTiles />
        </Suspense>

        <Suspense fallback={null}>
          <StartEvaluationBanner />
        </Suspense>

        <ActivityCards
          lessons={<Suspense fallback={<TodayLessonsSkeleton />}><TodayLessons /></Suspense>}
          exams={<Suspense fallback={<UpcomingExamsSkeleton />}><UpcomingExams /></Suspense>}
          alerts={<Suspense fallback={<AlertsCardSkeleton />}><AlertsCard /></Suspense>}
          billing={<Suspense fallback={<EInvoicingCardSkeleton />}><EInvoicingCard /></Suspense>}
          places={<Suspense fallback={<ExamsPlacesCardSkeleton />}><ExamsPlacesCard /></Suspense>}
        />

        <section aria-labelledby="titre-statistiques" className="mt-1 grid gap-3 not-has-[.dashboard-card]:hidden">
          <h2 id="titre-statistiques" className="text-base leading-tight font-semibold text-ink">Statistiques des élèves et chiffre d’affaires</h2>
          <CardRow>
            <Suspense fallback={<StudentStatusesCardSkeleton />}>
              <StudentStatusesCard />
            </Suspense>
            <Suspense fallback={<RegistrationsCardSkeleton />}>
              <RegistrationsCard />
            </Suspense>
            <Suspense fallback={<RevenueCardSkeleton />}>
              <RevenueCard />
            </Suspense>
          </CardRow>
        </section>

        <Suspense fallback={<RequestsSectionSkeleton />}>
          <RequestsSection />
        </Suspense>
      </div>
    </DashboardToastProvider>
  );
}

/** The whole page while the person's rights are read: the same blocks, in the same places. */
function HomeSkeleton() {
  return (
    <div className="grid gap-3">
      <DashboardGreetingSkeleton />
      <KpiTilesSkeleton />
      <ActivityCards
        lessons={<TodayLessonsSkeleton />}
        exams={<UpcomingExamsSkeleton />}
        alerts={<AlertsCardSkeleton />}
        billing={<EInvoicingCardSkeleton />}
        places={<ExamsPlacesCardSkeleton />}
      />
      <CardRow>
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
