import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronLeft } from "lucide-react";
import { AccessDenied } from "@/components/gestion/access-denied";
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
    <div className="max-w-4xl">
      <Link
        href="/gestion/eleves"
        className="-ml-2 mb-3 inline-flex h-11 items-center gap-1 rounded-xl px-2 text-sm font-semibold text-ink-muted hover:bg-subtle hover:text-ink"
      >
        <ChevronLeft className="size-4" aria-hidden />
        Élèves
      </Link>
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
