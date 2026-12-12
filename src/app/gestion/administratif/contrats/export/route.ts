// CSV export of the training contracts, filtered exactly like the list (same query string).
// Built by the API: semicolon-separated, UTF-8 with a BOM, it opens as is in Excel (fr).

import { unstable_rethrow } from "next/navigation";
import type { NextRequest } from "next/server";
import { parseContractListParams } from "@/features/contrats/meta";
import { exportContracts } from "@/lib/api/contrats";

export async function GET(request: NextRequest) {
  const query = { ...parseContractListParams(Object.fromEntries(request.nextUrl.searchParams)), page: 0 };
  try {
    const file = await exportContracts(query);
    return new Response(file.content, {
      headers: {
        "Content-Type": file.contentType,
        "Content-Disposition": `attachment; filename="${file.fileName.replace(/[^\w.-]/g, "_")}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    unstable_rethrow(error);
    return new Response("Vous n'avez pas accès aux contrats de formation.", { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
