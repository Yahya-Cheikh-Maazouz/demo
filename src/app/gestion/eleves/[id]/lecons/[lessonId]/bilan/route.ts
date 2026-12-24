// « Télécharger le bilan » of a lesson, from the student file. The API checks the rights of the staff.

import { unstable_rethrow } from "next/navigation";
import { lessonReportResponse } from "@/features/eleves/lesson-report-pdf";
import { getLessonReport } from "@/lib/api/lecons";

export async function GET(_request: Request, { params }: RouteContext<"/gestion/eleves/[id]/lecons/[lessonId]/bilan">) {
  const { id, lessonId } = await params;
  try {
    return await lessonReportResponse(await getLessonReport(id, lessonId));
  } catch (error) {
    unstable_rethrow(error);
    return new Response("Vous n'avez pas accès aux dossiers élèves.", { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
