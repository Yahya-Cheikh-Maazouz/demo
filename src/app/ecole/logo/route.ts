// Logo of the current auto-école (Réglages > Identité), printed on its quotes, invoices and
// contracts. Branding, not personal data: served on the school's own host, never across schools.

import { getSchoolLogo } from "@/lib/api/ecole";

export async function GET() {
  const logo = await getSchoolLogo();
  if (!logo) return new Response(null, { status: 404 });
  return new Response(new Blob([logo.bytes as Uint8Array<ArrayBuffer>], { type: logo.contentType }), {
    headers: {
      "Content-Type": logo.contentType,
      // The URL carries the version (?v=…): a new logo gets a new URL.
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
