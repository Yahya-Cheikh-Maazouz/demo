import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { DashboardCardHeaderSkeleton, DashboardCardSkeleton } from "./card-header";
import { readDashboardPlanning } from "./planning-data";
import { UpcomingExamsList } from "./upcoming-exams-list";

/**
 * « Examens à venir » (D7) with the planning's lesson sheet. Needs "planning.voir" (left out
 * without it). Reads the session: render inside <Suspense>.
 */
export async function UpcomingExams() {
  const data = await readDashboardPlanning();
  if (!data) return null;
  return <UpcomingExamsList {...data} />;
}

/** Header, the count, two rows and the footer link. */
export function UpcomingExamsSkeleton() {
  return (
    <DashboardCardSkeleton>
      <LoadingLabel>Chargement des examens à venir…</LoadingLabel>
      <DashboardCardHeaderSkeleton titleWidth="w-40" chip />
      <div className="flex-1 px-5 pt-3 pb-4 sm:px-6">
        <Skeleton className="h-8 w-44" />
        <div className="mt-3 space-y-3">
          {Array.from({ length: 2 }, (_, i) => (
            <div key={i} className="space-y-1.5 px-2 py-1">
              <Skeleton className="h-5 w-36" />
              <Skeleton className="h-4 w-52 max-w-full" />
              <Skeleton className="h-3.5 w-32" />
            </div>
          ))}
        </div>
      </div>
      <div className="mt-auto border-t border-line px-5 py-4 sm:px-6">
        <Skeleton className="h-4 w-40" />
      </div>
    </DashboardCardSkeleton>
  );
}
