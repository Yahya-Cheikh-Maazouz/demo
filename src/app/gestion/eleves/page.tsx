import type { Metadata } from "next";
import { Suspense } from "react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { QuotaNotice } from "@/features/abonnement/quota-notice";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { parseStudentQuery } from "@/features/eleves/student-filters";
import { StudentList } from "@/features/eleves/student-list";
import { getStaffUser, getStudentDirectory } from "@/lib/api/gestion";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Élèves" };

async function StudentsContent({ searchParams }: { searchParams: PageProps<"/gestion/eleves">["searchParams"] }) {
  const user = await getStaffUser();
  if (!can(user, "eleves.voir")) return <AccessDenied what="aux dossiers élèves" />;
  const [directory, params] = await Promise.all([getStudentDirectory(), searchParams]);
  return (
    <StudentList
      {...directory}
      query={parseStudentQuery(params)}
      canManageMode={can(user, "regles.gerer")}
      rights={{ manage: can(user, "eleves.gerer"), validate: can(user, "documents.valider"), quotes: can(user, "administratif.gerer"), debts: can(user, "impayes.voir") }}
      // From 80 % of the plan's active students: the gérant is warned where he enrols them.
      notice={<Suspense fallback={null}><QuotaNotice keys={["students"]} /></Suspense>}
    />
  );
}

function StudentsSkeleton() {
  return (
    <div className="space-y-3">
      <LoadingLabel>Chargement des élèves…</LoadingLabel>
      <Skeleton className="h-8 w-52 rounded-lg" />
      <Skeleton className="h-[34px] w-full rounded-lg" />
      <Skeleton className="h-9 w-full max-w-4xl rounded-lg" />
      <Skeleton className="h-[36rem] rounded-xl" />
    </div>
  );
}

export default function GestionStudentsPage({ searchParams }: PageProps<"/gestion/eleves">) {
  return (
    <div data-white-page className="2xl:px-9">
      <Suspense fallback={<StudentsSkeleton />}>
        <StudentsContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
