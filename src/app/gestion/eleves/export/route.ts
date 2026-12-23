// CSV export of the students, filtered exactly like the list (same query string), or of the ticked
// ones (?ids=). Built by the API: semicolon-separated, UTF-8 with a BOM, it opens as is in Excel (fr).

import { unstable_rethrow } from "next/navigation";
import type { NextRequest } from "next/server";
import { exportStudents } from "@/lib/api/dossier";

export async function GET(request: NextRequest) {
  try {
    const file = await exportStudents(Object.fromEntries(request.nextUrl.searchParams));
    return new Response(file.content, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${file.fileName}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    unstable_rethrow(error);
    return new Response("Vous n'avez pas accès aux dossiers élèves.", { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
