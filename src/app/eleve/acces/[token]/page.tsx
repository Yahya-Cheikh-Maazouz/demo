import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { AccessView } from "@/features/planning/transfer/access-view";
import { openTransferAccess } from "@/lib/api/eleve";

export const metadata: Metadata = { title: "Ma leçon", referrer: "no-referrer" };

async function Access({ params }: Pick<PageProps<"/eleve/acces/[token]">, "params">) {
  return <AccessView role="eleve" {...await openTransferAccess((await params).token)} />;
}

/** Personal link of a student whose instructor changes: their own lessons, nobody else's. */
export default function StudentAccessPage({ params }: PageProps<"/eleve/acces/[token]">) {
  return (
    <div className="w-full">
      <PageHeader eyebrow="Changement de moniteur" title="Ma leçon" description="Le jour, l'heure et le lieu ne changent pas." />
      <Suspense fallback={<><LoadingLabel>Vérification du lien…</LoadingLabel><Skeleton className="h-48 rounded-2xl" /></>}>
        <Access params={params} />
      </Suspense>
    </div>
  );
}
