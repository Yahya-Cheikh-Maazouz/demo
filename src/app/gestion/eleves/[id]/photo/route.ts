// Profile photo of a student, for the staff who may open the file (the API checks it at every call).

import { unstable_rethrow } from "next/navigation";
import { getStudentPhoto } from "@/lib/api/dossier";

export async function GET(_request: Request, { params }: RouteContext<"/gestion/eleves/[id]/photo">) {
  const { id } = await params;
  let photo: Awaited<ReturnType<typeof getStudentPhoto>>;
  try {
    photo = /^[\w-]{1,64}$/.test(id) ? await getStudentPhoto(id) : null;
  } catch (error) {
    unstable_rethrow(error);
    return new Response(null, { status: 403 });
  }
  if (!photo) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(photo.bytes), {
    headers: {
      "Content-Type": photo.contentType,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
