// « Télécharger ma fiche (PDF) »: the signed-in student's own evaluation sheet, nobody else's. Without a
// student session, the API redirects to /connexion. Counted as « Téléchargée » for the school.

import { bilanPdfResponse } from "@/features/evaluation/bilan-pdf";
import { getStartingEvaluationBilan, recordStartingEvaluationSheetEvent } from "@/lib/api/evaluation";

export async function GET() {
  const response = await bilanPdfResponse(await getStartingEvaluationBilan());
  if (response.ok) await recordStartingEvaluationSheetEvent("telechargee");
  return response;
}
