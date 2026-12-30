// The signed-in student's own attestation, nobody else's.

import { affiResponse, versionOf } from "@/features/parcours/affi-pdf";
import { getMyAffi } from "@/lib/api/eleve";

export async function GET(request: Request) {
  return affiResponse(await getMyAffi(versionOf(request)));
}
