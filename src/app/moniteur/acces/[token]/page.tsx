import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { PlanningAccess } from "@/features/moniteur/planning-access";
import { AccessView } from "@/features/planning/transfer/access-view";
import { openTransferAccess } from "@/lib/api/moniteur";

export const metadata: Metadata = { title: "Leçons transférées", referrer: "no-referrer" };

async function Access({ params }: Pick<PageProps<"/moniteur/acces/[token]">, "params">) {
  return <AccessView role="moniteur" {...await openTransferAccess((await params).token)} />;
}

/** Personal link of a replacement: the lessons transferred to them, as long as they are theirs. */
export default function InstructorAccessPage({ params }: PageProps<"/moniteur/acces/[token]">) {
  return (
    <>
      <PageHeader eyebrow="Remplacement" title="Leçons transférées" description="Les leçons que l'agence vous a confiées." />
      <Suspense fallback={<><LoadingLabel>Vérification du lien…</LoadingLabel><Skeleton className="h-48 rounded-2xl" /></>}>
        <PlanningAccess>
          <Access params={params} />
        </PlanningAccess>
      </Suspense>
    </>
  );
}
