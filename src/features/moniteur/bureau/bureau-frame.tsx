// Shared frame of the 4 tabs of the « Vue Bureau »: the header (M4) and the tab list with their
// counts. Used by src/app/moniteur/bureau/layout.tsx.

import { Suspense, type ReactNode } from "react";
import { InstructorAccessDenied } from "@/features/moniteur/planning-access";
import { INSTRUCTOR_PERMISSION, getInstructorUser } from "@/lib/api/moniteur";
import { can } from "@/lib/permissions";
import { BureauHeader, BureauHeaderSkeleton } from "./bureau-header";
import { BureauTabs, BureauTabsFallback } from "./bureau-tabs";
import { loadInstructorOffice } from "./data";

async function HeaderOrDenied() {
  const user = await getInstructorUser();
  if (!can(user, INSTRUCTOR_PERMISSION)) {
    return (
      <div className="mb-5">
        <h1 className="sr-only">Vue Bureau</h1>
        <InstructorAccessDenied />
      </div>
    );
  }
  return <BureauHeader />;
}

async function TabsWithCounts() {
  const user = await getInstructorUser();
  if (!can(user, INSTRUCTOR_PERMISSION)) return <BureauTabs counts={null} />;
  const office = await loadInstructorOffice();
  return (
    <BureauTabs
      counts={{ toPrepare: office.kpis.sessionsToPrepare, students: office.kpis.activeStudents, pendingRequests: office.pendingRequests }}
    />
  );
}

/**
 * Header, tabs, then the tab's content. `data-bureau` widens the instructor shell's column (the
 * Terrain screens stay in one narrow column). The Bureau is the computer view, so it takes the
 * density of the other spaces (`data-dense`); the Terrain screens keep the tablet's touch sizes.
 */
export function BureauFrame({ children }: { children: ReactNode }) {
  return (
    <div data-bureau="" data-dense>
      <div className="staff-density">
        <Suspense fallback={<BureauHeaderSkeleton />}>
          <HeaderOrDenied />
        </Suspense>
        <Suspense fallback={<BureauTabsFallback />}>
          <TabsWithCounts />
        </Suspense>
        {children}
      </div>
    </div>
  );
}
