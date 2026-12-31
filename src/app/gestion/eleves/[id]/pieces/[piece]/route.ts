// The file of one document of a student (supporting document, contract or amendment).
// POST: a new version, as multipart (« file », « version », « replaces »). A route and not a Server
// Action, for the progress and the cancelling. GET: ?version=, else the one in force, as a download
// (&ouvrir=1: shown by the browser);
// ?partie=annexe: the evaluation sheet annexed to the contract, in its own file.
// The rights are checked by the API at every call.

import { unstable_rethrow } from "next/navigation";
import { contractPdfResponse } from "@/features/contrats/document/contract-pdf";
import { checkFile, cleanFileName, MAX_FILE_BYTES, sniffFileKind } from "@/features/documents/file-rules";
import { missingContentPdf } from "@/features/eleves/missing-content-pdf";
import { openStudentFile, receiveStudentFile } from "@/lib/api/student-files";
import { requireStaff } from "@/lib/session";

type Context = RouteContext<"/gestion/eleves/[id]/pieces/[piece]">;
const MIME = { pdf: "application/pdf", jpg: "image/jpeg", png: "image/png" } as const;
const PRIVATE = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const text = (status: number, message: string) => new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8", ...PRIVATE } });
const refuse = (status: number, error: string) => Response.json({ ok: false, error }, { status, headers: PRIVATE });
const STATUS: Record<string, number> = { interdit: 403, introuvable: 404, invalide: 400, stockage: 500 };

export async function POST(request: Request, { params }: Context) {
  // The session cookie also travels between the hosts of the schools: only this host's pages may send.
  const origin = request.headers.get("origin");
  if (!origin || URL.parse(origin)?.host !== request.headers.get("host")) return refuse(403, "Envoi refusé.");
  // Before reading the file: nobody else makes the server swallow 10 Mo.
  await requireStaff();
  // Room for the multipart envelope.
  if (Number(request.headers.get("content-length")) > MAX_FILE_BYTES + 100_000) return refuse(413, "Ce fichier dépasse la taille maximale de 10 Mo.");
  const { id, piece } = await params;
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const version = form?.get("version");
  const replaces = form?.get("replaces");
  if (!(file instanceof File) || typeof version !== "string" || typeof replaces !== "string") return refuse(400, "Envoi incomplet. Réessayez.");
  const problem = checkFile(file);
  if (problem) return refuse(422, problem);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffFileKind(bytes);
  if (!kind) return refuse(422, "Ce fichier n'est pas lisible comme un PDF, un JPG ou un PNG.");
  try {
    const result = await receiveStudentFile(id, piece, { version, replaces: replaces || null, fileName: cleanFileName(file.name), kind, bytes });
    return result.ok ? Response.json({ ok: true }, { headers: PRIVATE }) : refuse(STATUS[result.code] ?? 409, result.error);
  } catch (error) {
    unstable_rethrow(error);
    console.error("Dépôt de pièce :", error);
    return refuse(500, "Le fichier n'a pas pu être enregistré. Réessayez.");
  }
}

export async function GET(request: Request, { params }: Context) {
  const { id, piece } = await params;
  const search = new URL(request.url).searchParams;
  const annex = search.get("partie") === "annexe";
  let answer: Awaited<ReturnType<typeof openStudentFile>>;
  try {
    answer = await openStudentFile(id, piece, search.get("version"));
  } catch (error) {
    unstable_rethrow(error);
    return text(403, "Vous n'avez pas accès à ce document.");
  }
  if (!answer) return text(404, "Aucun fichier pour ce document.");
  if (answer.kind === "contract") return (await contractPdfResponse(answer.detail, answer.amendmentReference, annex)) ?? text(404, answer.amendmentReference ? "Cet avenant est encore en préparation : aucun document à télécharger." : "Aucune fiche d'évaluation n'est annexée à ce contrat.");
  const { version, bytes, label } = answer;
  if (!bytes) return missingContentPdf(label, version);
  const plain = version.fileName.normalize("NFD").replace(/[^\x20-\x7e]|["\\%]/g, "") || `document.${version.kind}`;
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": MIME[version.kind],
      "Content-Length": String(bytes.length),
      "Content-Disposition": `${search.has("ouvrir") ? "inline" : "attachment"}; filename="${plain}"; filename*=UTF-8''${encodeURIComponent(version.fileName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`,
      ...PRIVATE,
    },
  });
}
