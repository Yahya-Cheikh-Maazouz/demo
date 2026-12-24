// « Télécharger le récapitulatif » of the administrative file: UTF-8 text of the last saved state,
// built by the API (which checks the rights and masks the NEPH when needed).

import { unstable_rethrow } from "next/navigation";
import { getDossierSummary } from "@/lib/api/dossier";

const TEXT = "text/plain; charset=utf-8";

export async function GET(_request: Request, { params }: RouteContext<"/gestion/eleves/[id]/dossier-ants">) {
  const { id } = await params;
  try {
    const file = /^[\w-]{1,64}$/.test(id) ? await getDossierSummary(id) : null;
    if (!file) return new Response("Élève introuvable.", { status: 404, headers: { "Content-Type": TEXT } });
    return new Response(file.content, {
      headers: { "Content-Type": TEXT, "Content-Disposition": `attachment; filename="${file.fileName}"`, "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    unstable_rethrow(error);
    return new Response("Vous n'avez pas accès aux dossiers élèves.", { status: 403, headers: { "Content-Type": TEXT } });
  }
}
