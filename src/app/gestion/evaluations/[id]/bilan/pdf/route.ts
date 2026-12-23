// « Télécharger (PDF) », staff side: a student's evaluation sheet, with the rights of the page beside it.

import { unstable_rethrow } from "next/navigation";
import { bilanPdfResponse } from "@/features/evaluation/bilan-pdf";
import { getStudentEvaluationBilan } from "@/lib/api/evaluation";
import type { EvaluationBilan } from "@/lib/types";

export async function GET(_request: Request, { params }: RouteContext<"/gestion/evaluations/[id]/bilan/pdf">) {
  const { id } = await params;
  let bilan: EvaluationBilan | null;
  try {
    bilan = await getStudentEvaluationBilan(id);
  } catch (error) {
    unstable_rethrow(error);
    return new Response("Vous n'avez pas accès aux dossiers élèves.", { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  return bilanPdfResponse(bilan);
}
