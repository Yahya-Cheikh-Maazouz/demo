import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { CarnetGate, CarnetPlaceholder, CarnetSkeleton } from "@/features/parcours/carnet-gate";

export const metadata: Metadata = {
  title: "Carnet de bord",
};

/**
 * Log book of an AAC / CS student (trips with the accompagnateurs, km counter). Locked until the
 * AFFI (CarnetGate); the log book itself replaces CarnetPlaceholder.
 */
export default function CarnetPage() {
  return (
    <>
      <PageHeader eyebrow="Mes trajets" title="Carnet de bord" description="Vos trajets avec vos accompagnateurs et votre compteur de kilomètres." />
      <Suspense fallback={<CarnetSkeleton />}>
        <CarnetGate>
          <CarnetPlaceholder />
        </CarnetGate>
      </Suspense>
    </>
  );
}
