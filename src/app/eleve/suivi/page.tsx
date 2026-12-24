import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { LessonReports } from "@/features/eleves/lesson-reports";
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
    <div className="w-full">
      <PageHeader
        eyebrow="Suivi pédagogique"
        title="Mon livret de compétences"
        description="Comprenez votre niveau actuel et le prochain objectif à travailler."
      />
      <Suspense fallback={null}><LessonReports /></Suspense>
      <div className="grid items-start gap-4 lg:gap-2 xl:grid-cols-2">
          <div className="contents xl:flex xl:min-w-0 xl:flex-col xl:gap-2">
          <div className="order-1 min-w-0">
            <Suspense fallback={<LivretOverviewSkeleton />}>
              <LivretOverview />
            </Suspense>
          </div>
          <div className="order-3 min-w-0 xl:order-2">
            <Suspense fallback={<TrainingProgressCardsSkeleton columns="one" />}>
              <TrainingProgressCards columns="one" />
            </Suspense>
          </div>
        </div>
        <div className="order-2 min-w-0 xl:order-none">
          <Suspense fallback={<FieldFollowUpSkeleton />}>
            <FieldFollowUp />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
