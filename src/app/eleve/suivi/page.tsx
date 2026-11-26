import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { TrainingProgressCards, TrainingProgressCardsSkeleton } from "@/features/parcours/student-training-cards";
import { FieldFollowUp, FieldFollowUpSkeleton } from "@/features/suivi/field-follow-up";
import { LivretOverview, LivretOverviewSkeleton } from "@/features/suivi/livret-overview";

export const metadata: Metadata = {
  title: "Suivi pédagogique",
};

/**
 * "Mon livret de compétences": overall progress, the 4 REMC competences with their next goal,
 * and the last note of the instructor. Read-only: the instructors fill it in. Then what they
 * recorded during the lessons (M14): mock exams, lesson schemas, observations shared with the
 * student. Then, for every training profile, the code (ETG) and the minimum hours (20 h BM / 13 h BA).
 */
export default function SuiviPage() {
  return (
    <div className="max-w-5xl">
      <PageHeader
        eyebrow="Suivi pédagogique"
        title="Mon livret de compétences"
        description="Comprenez votre niveau actuel et le prochain objectif à travailler."
      />
      <Suspense fallback={<LivretOverviewSkeleton />}>
        <LivretOverview />
      </Suspense>
      <div className="mt-8">
        <Suspense fallback={<FieldFollowUpSkeleton />}>
          <FieldFollowUp />
        </Suspense>
      </div>
      <div className="mt-8">
        <Suspense fallback={<TrainingProgressCardsSkeleton />}>
          <TrainingProgressCards />
        </Suspense>
      </div>
    </div>
  );
}
