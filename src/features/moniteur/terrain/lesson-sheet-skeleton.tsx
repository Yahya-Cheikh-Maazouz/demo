import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";

/** Skeleton of the lesson sheet: back link, student card, goal, the 4 tabs and a panel. */
export function LessonSheetSkeleton() {
  return (
    <div data-terrain="" className="@container">
      <LoadingLabel>Chargement de la fiche de séance…</LoadingLabel>
      <Skeleton className="mb-2 h-12 w-36" />
      <div className="grid items-start gap-4 sm:gap-5 xl:pointer-fine:grid-cols-2">
        <div className="rounded-3xl border border-line/80 bg-surface p-4 sm:p-5">
          <div className="flex items-start gap-3.5">
            <Skeleton className="size-16 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-8 w-56 max-w-full" />
              <Skeleton className="h-6 w-48 max-w-full rounded-full" />
              <Skeleton className="h-4 w-72 max-w-full" />
              <Skeleton className="h-4 w-60 max-w-full" />
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 @2xl:flex">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-12 rounded-xl @2xl:w-36" />
            ))}
          </div>
        </div>
        <Skeleton className="h-28 rounded-3xl" />
        <div className="grid grid-cols-2 gap-2 @3xl:grid-cols-4 xl:col-span-full">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-16 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-96 rounded-3xl xl:col-span-full" />
      </div>
    </div>
  );
}
