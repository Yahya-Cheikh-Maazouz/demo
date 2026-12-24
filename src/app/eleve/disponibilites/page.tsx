import type { Metadata } from "next";
import { Suspense } from "react";
import { AvailabilitySection, AvailabilitySectionSkeleton } from "@/features/disponibilites/availability-section";

export const metadata: Metadata = {
  title: "Mes disponibilités",
};

/** The student's usual week for driving lessons, after the client's mockup (task 05). */
export default function AvailabilitiesPage() {
  return (
    <Suspense fallback={<AvailabilitySectionSkeleton />}>
      <AvailabilitySection />
    </Suspense>
  );
}
