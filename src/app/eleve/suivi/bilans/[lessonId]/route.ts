// The signed-in student's own lesson report, nobody else's: anything else is a 404.

import { lessonReportResponse } from "@/features/eleves/lesson-report-pdf";
import { getMyLessonReport } from "@/lib/api/eleve";

export async function GET(_request: Request, { params }: RouteContext<"/eleve/suivi/bilans/[lessonId]">) {
  return lessonReportResponse(await getMyLessonReport((await params).lessonId));
}
