import { unstable_rethrow } from "next/navigation";
import { quotePdf } from "@/features/administratif/devis/quote-pdf";
import { DOCUMENT_NUMBER_PATTERN } from "@/features/administratif/devis/meta";
import { getBillingDocument } from "@/lib/api/gestion";

const TEXT = { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" } };

export async function GET(_request: Request, { params }: { params: Promise<{ numero: string }> }) {
  const { numero } = await params;
  if (!DOCUMENT_NUMBER_PATTERN.test(numero)) return new Response("Devis introuvable.", { status: 404, ...TEXT });
  let doc: Awaited<ReturnType<typeof getBillingDocument>>;
  try {
    doc = await getBillingDocument(numero);
  } catch (error) {
    unstable_rethrow(error);
    return new Response("Vous n'avez pas accès aux devis et factures.", { status: 403, ...TEXT });
  }
  if (!doc || doc.kind !== "devis" || doc.evaluationMissing) return new Response("Devis introuvable.", { status: 404, ...TEXT });
  return quotePdf(doc);
}
