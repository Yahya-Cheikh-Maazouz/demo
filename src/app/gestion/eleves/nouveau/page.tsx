import type { Metadata } from "next";
import { Suspense } from "react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { BackLink } from "@/components/ui/back-link";
import { PageHeader } from "@/components/ui/page-header";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { NewStudentForm } from "@/features/eleves/new-student-form";
import { getStaffNow, getStaffUser, getStudentFormOptions } from "@/lib/api/gestion";
import { dayKey } from "@/lib/format";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Nouvel élève" };

async function NewStudentContent() {
  const user = await getStaffUser();
  if (!can(user, "eleves.gerer")) return <AccessDenied what="à l'inscription des élèves" />;
  const [options, now] = await Promise.all([getStudentFormOptions(), getStaffNow()]);
  return <NewStudentForm options={options} today={dayKey(now)} />;
}

function NewStudentSkeleton() {
  return (
    <div className="space-y-6">
      <LoadingLabel>Chargement du formulaire…</LoadingLabel>
      <Skeleton className="h-96 rounded-3xl" />
      <Skeleton className="h-96 rounded-3xl" />
      <Skeleton className="h-[30rem] rounded-3xl" />
    </div>
  );
}

/** Enrolment of a student: the training profile (B, AAC or CS) is chosen here (client's PDF, 4.A). */
export default function NewStudentPage() {
  return (
    <div className="w-full">
      <BackLink href="/gestion/eleves">Élèves</BackLink>
      <PageHeader
        eyebrow="Inscription"
        title="Nouvel élève"
        description="Identité, coordonnées et formation. Les champs marqués d'un astérisque sont obligatoires."
      />
      <Suspense fallback={<NewStudentSkeleton />}>
        <NewStudentContent />
      </Suspense>
    </div>
  );
}
