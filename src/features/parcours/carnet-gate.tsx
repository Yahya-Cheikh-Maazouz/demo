import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { ArrowLeft, Lock, NotebookPen } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getCarnetAccess } from "@/lib/api/eleve";
import { CARNET_LOCKED_TEXT } from "./carnet-card";

/**
 * Guard of the log book (/eleve/parcours/carnet): "not found" for a B student, the locked notice
 * until the AFFI, otherwise `children` (the log book). The API checks the same flag on every read
 * and write of the log book. Render inside <Suspense>.
 */
export async function CarnetGate({ children }: { children: ReactNode }) {
  const access = await getCarnetAccess();
  if (!access.unlocked && access.reason === "profil") notFound();
  if (!access.unlocked) {
    return (
      <Card className="mx-auto max-w-xl">
        <EmptyState
          icon={Lock}
          title={CARNET_LOCKED_TEXT}
          description="Le carnet de bord et le compteur de kilomètres s'ouvrent automatiquement dès que votre moniteur·rice valide votre attestation de fin de formation initiale."
          action={
            <ButtonLink href="/eleve/parcours" variant="secondary" icon={<ArrowLeft className="size-4" aria-hidden />}>
              Revenir à mon parcours
            </ButtonLink>
          }
        />
      </Card>
    );
  }
  return children;
}

/** Stands for the log book until it is built (trips, km counter, offline entries). */
export function CarnetPlaceholder() {
  return (
    <Card>
      <EmptyState
        icon={NotebookPen}
        title="Votre carnet de bord est ouvert"
        description="Vous pourrez bientôt y noter vos trajets avec vos accompagnateurs et suivre votre compteur de kilomètres."
        action={
          <ButtonLink href="/eleve/parcours" variant="secondary" icon={<ArrowLeft className="size-4" aria-hidden />}>
            Revenir à mon parcours
          </ButtonLink>
        }
      />
    </Card>
  );
}

export function CarnetSkeleton() {
  return (
    <div>
      <LoadingLabel>Chargement du carnet de bord…</LoadingLabel>
      <Skeleton className="mx-auto h-72 max-w-xl rounded-3xl" />
    </div>
  );
}
