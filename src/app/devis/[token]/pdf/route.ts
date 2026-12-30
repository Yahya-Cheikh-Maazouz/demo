import { quotePdf } from "@/features/administratif/devis/quote-pdf";
import { getQuoteByLink } from "@/lib/api/devis";

/** The PDF of the quote a signing link opens. The link is the only right, as on its page. */
export async function GET(_request: Request, { params }: RouteContext<"/devis/[token]/pdf">) {
  const view = await getQuoteByLink((await params).token);
  if (!view.open) return new Response(view.reason, { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" } });
  return quotePdf(view.document);
}
