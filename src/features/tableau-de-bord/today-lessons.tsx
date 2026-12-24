import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { DashboardCardHeaderSkeleton, DashboardCardSkeleton } from "./card-header";
import { readDashboardPlanning } from "./planning-data";
import { TodayLessonsBoard } from "./today-lessons-board";

/**
 * « Leçons du jour » (D6) with the planning's lesson sheet and booking form. Needs "planning.voir"
 * (left out without it). Reads the session: render inside <Suspense>.
 */
export async function TodayLessons() {
  const data = await readDashboardPlanning();
  if (!data) return null;
  return <TodayLessonsBoard {...data} />;
}

/** Header, then the instructors' columns (two or three on a desktop, one and a half on a phone). */
export function TodayLessonsSkeleton() {
  return (
    <DashboardCardSkeleton>
      <LoadingLabel>Chargement des leçons du jour…</LoadingLabel>
      <DashboardCardHeaderSkeleton titleWidth="w-40" chip />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-2 px-3 pt-1.5 pb-2">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="flex min-w-0 flex-1 flex-col gap-2 rounded-lg border border-line/70 bg-subtle/50 p-2">
            <div className="flex items-center gap-2 px-1 py-0.5">
              <Skeleton className="size-8 rounded-full" />
              <Skeleton className="h-4 w-20 max-w-full" />
            </div>
            <Skeleton className="h-(--button-height) rounded-xl" />
            <Skeleton className="h-(--button-height) rounded-xl" />
          </div>
        ))}
      </div>
    </DashboardCardSkeleton>
  );
}
