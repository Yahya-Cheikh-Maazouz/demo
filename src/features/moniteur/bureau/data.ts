import { cache } from "react";
import { getInstructorOffice } from "@/lib/api/moniteur";

/**
 * The Bureau header and the tab counts read the same data: one API call per request. Render the
 * callers inside <Suspense> (the session is read) and after the "planning.voir" check.
 */
export const loadInstructorOffice = cache(() => getInstructorOffice());
