// Image of a label or certification of the current auto-école, printed at the bottom of its
// documents. Served on the school's own host only.

import { getCertificationImage } from "@/lib/api/ecole";

export async function GET(_request: Request, { params }: RouteContext<"/ecole/labels/[id]">) {
  const { id } = await params;
  const image = await getCertificationImage(id);
  if (!image) return new Response(null, { status: 404 });
  return new Response(new Blob([image.bytes as Uint8Array<ArrayBuffer>], { type: image.contentType }), {
    headers: {
      "Content-Type": image.contentType,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
