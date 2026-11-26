import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AccessDenied } from "@/components/gestion/access-denied";
import { staffSections } from "@/components/gestion/staff-shell";
import type { StaffSection } from "@/components/gestion/staff-nav";
import { PageHeader } from "@/components/ui/page-header";
import {
  EvaluationsToValidateCard,
  EvaluationsToValidateCardSkeleton,
} from "@/features/evaluation/staff/evaluations-to-validate";
import { SyncConflictsCard, SyncConflictsCardSkeleton } from "@/features/moniteur/staff/conflicts-card";
import { FieldCancellationsCard, FieldCancellationsCardSkeleton } from "@/features/moniteur/staff/field-cancellations-card";
import { InstructorRequestsCard, InstructorRequestsCardSkeleton } from "@/features/moniteur/staff/requests-card";
import {
  LateCancellationsCard,
  LateCancellationsCardSkeleton,
  RecentNoShowsCard,
  RecentNoShowsCardSkeleton,
} from "@/features/planning/staff/todo-cards";
import { getStaffUser } from "@/lib/api/gestion";
import { getSubscriptionStatus } from "@/lib/api/subscription-status";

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
 * "/gestion" is the home (« À traiter ») for the people who follow students; the others go
 * straight to the first section they may see. Suspended school: straight to the subscription page.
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
    <div className="space-y-6">
      <Suspense fallback={<LateCancellationsCardSkeleton />}>
        <LateCancellationsCard />
      </Suspense>
      {/* Cancellations and absences reported from the tablets: the slot to free or reschedule. */}
      <Suspense fallback={<FieldCancellationsCardSkeleton />}>
        <FieldCancellationsCard />
      </Suspense>
      {/* Instructors' Bureau and tablets (M8, M12): requests to the secretariat, sync conflicts. */}
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Suspense fallback={<InstructorRequestsCardSkeleton />}>
          <InstructorRequestsCard />
        </Suspense>
        <Suspense fallback={<SyncConflictsCardSkeleton />}>
          <SyncConflictsCard />
        </Suspense>
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Suspense fallback={<EvaluationsToValidateCardSkeleton />}>
          <EvaluationsToValidateCard />
        </Suspense>
        <Suspense fallback={<RecentNoShowsCardSkeleton />}>
          <RecentNoShowsCard />
        </Suspense>
      </div>
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div className="space-y-6">
      <LateCancellationsCardSkeleton />
      <FieldCancellationsCardSkeleton />
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <InstructorRequestsCardSkeleton />
        <SyncConflictsCardSkeleton />
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <EvaluationsToValidateCardSkeleton />
        <RecentNoShowsCardSkeleton />
      </div>
    </div>
  );
}

export default function GestionPage() {
  return (
    <>
      <PageHeader
        eyebrow="Accueil"
        title="À traiter"
        description="Les demandes des élèves et des moniteurs qui attendent une décision de l'agence."
      />
      <Suspense fallback={<HomeSkeleton />}>
        <HomeOrFirstSection />
      </Suspense>
    </>
  );
}
