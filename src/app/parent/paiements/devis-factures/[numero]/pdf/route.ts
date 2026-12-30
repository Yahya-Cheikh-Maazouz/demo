import { unstable_rethrow } from "next/navigation";
import { quotePdf } from "@/features/administratif/devis/quote-pdf";
import { DOCUMENT_NUMBER_PATTERN } from "@/features/administratif/devis/meta";
import { childParam } from "@/features/parent/query";
import { getChildBillingDocument } from "@/lib/api/parent";

const TEXT = { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" } };

export async function GET(request: Request, { params }: { params: Promise<{ numero: string }> }) {
  const { numero } = await params;
  if (!DOCUMENT_NUMBER_PATTERN.test(numero)) return new Response("Devis introuvable.", { status: 404, ...TEXT });
  const search = new URL(request.url).searchParams;
  const childIds = search.getAll("enfant");
  const child = childParam({ enfant: childIds.length > 1 ? childIds : childIds[0] });
  let result: Awaited<ReturnType<typeof getChildBillingDocument>>;
  try {
    result = await getChildBillingDocument(child, numero);
  } catch (error) {
    unstable_rethrow(error);
    return new Response("Vous n'avez pas accès à ce devis.", { status: 403, ...TEXT });
  }
  const doc = result?.document;
  if (!doc || doc.kind !== "devis" || doc.evaluationMissing) return new Response("Devis introuvable.", { status: 404, ...TEXT });
  return quotePdf(doc);
}
