import type { Metadata } from "next";
import { Suspense } from "react";
import { BackLink } from "@/components/ui/back-link";
import { PageHeader } from "@/components/ui/page-header";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { CreateSchoolForm } from "@/features/admin/create-school-form";
import { getPlatformPlans, getReservedSubdomains, getSchoolsDomain } from "@/lib/api/admin";

export const metadata: Metadata = { title: "Nouvelle auto-école" };

async function FormContent() {
  const [plans, domain, reserved] = await Promise.all([getPlatformPlans(), getSchoolsDomain(), getReservedSubdomains()]);
  return <CreateSchoolForm plans={plans} domain={domain} reserved={reserved} />;
}

function FormSkeleton() {
  return (
    <div className="space-y-6">
      <LoadingLabel>Chargement du formulaire…</LoadingLabel>
      <Skeleton className="h-[30rem] rounded-3xl" />
      <Skeleton className="h-80 rounded-3xl" />
      <Skeleton className="ml-auto h-(--button-height) w-56 rounded-xl" />
    </div>
  );
}

export default function NewSchoolPage() {
  return (
    <div className="w-full">
      <BackLink href="/admin">Auto-écoles</BackLink>
      <PageHeader
        eyebrow="Plateforme"
        title="Nouvelle auto-école"
        description="Une seule étape : l'espace est créé avec les réglages par défaut et le compte du gérant."
      />
      <Suspense fallback={<FormSkeleton />}>
        <FormContent />
      </Suspense>
    </div>
  );
}
