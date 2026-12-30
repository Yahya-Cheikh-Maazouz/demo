// The attestation de fin de formation initiale, from the student file. The API checks the rights of the staff.

import { unstable_rethrow } from "next/navigation";
import { affiResponse, versionOf } from "@/features/parcours/affi-pdf";
import { getStudentAffi } from "@/lib/api/gestion";

export async function GET(request: Request, { params }: RouteContext<"/gestion/eleves/[id]/affi">) {
  try {
    return await affiResponse(await getStudentAffi((await params).id, versionOf(request)));
  } catch (error) {
    unstable_rethrow(error);
    return new Response("Vous n'avez pas accès aux dossiers élèves.", { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
