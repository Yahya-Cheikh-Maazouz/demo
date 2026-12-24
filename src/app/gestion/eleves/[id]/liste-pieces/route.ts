// « Liste (PDF) » of the administrative file; `?filtre=a-fournir`: only what is still awaited. The API
// checks the rights, and hides the confidential document from who may not read it.

import { unstable_rethrow } from "next/navigation";
import { piecesListPdf } from "@/features/eleves/pieces-list-pdf";
import { getStudentDossier } from "@/lib/api/dossier";

const TEXT = { headers: { "Content-Type": "text/plain; charset=utf-8" } };

export async function GET(request: Request, { params }: RouteContext<"/gestion/eleves/[id]/liste-pieces">) {
  const { id } = await params;
  let dossier: Awaited<ReturnType<typeof getStudentDossier>>;
  try {
    dossier = /^[\w-]{1,64}$/.test(id) ? await getStudentDossier(id) : null;
  } catch (error) {
    unstable_rethrow(error);
    return new Response("Vous n'avez pas accès aux dossiers élèves.", { status: 403, ...TEXT });
  }
  if (!dossier) return new Response("Élève introuvable.", { status: 404, ...TEXT });
  return piecesListPdf(dossier, new URL(request.url).searchParams.get("filtre") === "a-fournir", new Date());
}
