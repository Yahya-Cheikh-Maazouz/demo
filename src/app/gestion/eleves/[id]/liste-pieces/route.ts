// « Liste (PDF) » of the administrative file; `?filtre=a-fournir`: only what is still awaited;
// `?pieces=`: those of one request; `?pour=eleve`: the one that goes with an e-mail. The API checks the rights, and hides the confidential document
// from who may not read it.

import { unstable_rethrow } from "next/navigation";
import { piecesListPdf } from "@/features/eleves/pieces-list-pdf";
import { getStudentDossier } from "@/lib/api/dossier";
import { toStudent } from "@/lib/request-mail";
import { isLocalHost } from "@/lib/student-dossier";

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
  const search = new URL(request.url).searchParams;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "";
  const file = search.get("pour") === "eleve" ? { ...dossier, pieces: dossier.pieces.map(toStudent) } : dossier;
  return piecesListPdf(file, { awaitedOnly: search.get("filtre") === "a-fournir", only: search.get("pieces")?.split(",") ?? null, local: isLocalHost(host) }, new Date());
}
