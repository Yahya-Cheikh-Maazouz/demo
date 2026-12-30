// The attestation of the student of one of the instructor's own lessons: anything else is a 404.

import { unstable_rethrow } from "next/navigation";
import { affiResponse, versionOf } from "@/features/parcours/affi-pdf";
import { getLessonAffi } from "@/lib/api/moniteur";

export async function GET(request: Request, { params }: RouteContext<"/moniteur/lecons/[id]/affi">) {
  try {
    return await affiResponse(await getLessonAffi((await params).id, versionOf(request)));
  } catch (error) {
    unstable_rethrow(error);
    return new Response("Vous n'avez pas accès à cette leçon.", { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
