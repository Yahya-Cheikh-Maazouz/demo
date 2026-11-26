// Server part of the Terrain day (M10): the server's day (lessons, leaves, lessons still to close),
// the instructor's ACTIVE students for « + RDV » (filière, balance light, REMC summary: never an
// amount) and whether the school is read-only. The client screen prefers the tablet's local copy
// for the days it holds (J-1 to J+7). Render inside <Suspense> (session and data).

import { getAssignedStudents, getInstructorDay } from "@/lib/api/moniteur";
import { isReadOnly } from "@/lib/api/subscription-status";
import { studentOptionOf } from "./model";
import { TerrainDay } from "./terrain-day";

export async function TerrainDayRoute({ date }: { date: Promise<string | null> }) {
  const requested = await date;
  const [day, assigned, readOnly] = await Promise.all([getInstructorDay(requested), getAssignedStudents(), isReadOnly()]);
  const students = assigned.students
    .map(studentOptionOf)
    .sort((a, b) => a.lastName.localeCompare(b.lastName, "fr") || a.firstName.localeCompare(b.firstName, "fr"));
  return <TerrainDay day={day} requestedDate={requested} students={students} readOnly={readOnly} />;
}
