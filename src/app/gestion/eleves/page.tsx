import type { Metadata } from "next";
import { Suspense } from "react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { QuotaNotice } from "@/features/abonnement/quota-notice";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { parseStudentQuery } from "@/features/eleves/student-filters";
import { StudentList } from "@/features/eleves/student-list";
import { getRules, getStaffUser, getStudentDirectory } from "@/lib/api/gestion";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Élèves" };

async function StudentsContent({ searchParams }: { searchParams: PageProps<"/gestion/eleves">["searchParams"] }) {
  const user = await getStaffUser();
  if (!can(user, "eleves.voir")) return <AccessDenied what="aux dossiers élèves" />;
  const [directory, params, rules] = await Promise.all([
    getStudentDirectory(),
    searchParams,
    can(user, "regles.gerer") ? getRules() : Promise.resolve(null),
  ]);
  return (
    <StudentList
      {...directory}
      query={parseStudentQuery(params)}
      reminders={rules?.reminders}
      canManageReminders={can(user, "regles.gerer")}
      canAddStudents={can(user, "eleves.gerer")}
      canPlanLessons={can(user, "planning.gerer")}
      canCollectPayments={can(user, "caisse.encaisser")}
    />
  );
}

function StudentsSkeleton() {
  return (
    <div className="space-y-4">
      <LoadingLabel>Chargement des élèves…</LoadingLabel>
      <Skeleton className="h-12 max-w-xl rounded-xl" />
      <Skeleton className="h-10 w-full max-w-2xl rounded-xl" />
      <Skeleton className="h-5 w-24" />
      <Skeleton className="h-[36rem] rounded-2xl" />
    </div>
  );
}

export default function GestionStudentsPage({ searchParams }: PageProps<"/gestion/eleves">) {
  return (
    <>
      {/* From 80 % of the plan's active students: the gérant is warned where he enrols them. */}
      <Suspense fallback={null}>
        <QuotaNotice keys={["students"]} />
      </Suspense>
      <Suspense fallback={<StudentsSkeleton />}>
        <StudentsContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}
