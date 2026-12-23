// Replies received by e-mail, pushed by the school's mail provider on the school's own host:
// POST { id, from, subject, body } with MAIL_WEBHOOK_SECRET as bearer. Off without that secret.

import { createHash, timingSafeEqual } from "node:crypto";
import { receiveReminderReply } from "@/lib/api/relances";
import { getTenant } from "@/lib/tenant";

const digest = (value: string) => createHash("sha256").update(value).digest();
const refuse = (status: number, error: string) => Response.json({ error }, { status });

export async function POST(request: Request) {
  const secret = process.env.MAIL_WEBHOOK_SECRET;
  if (!secret) return refuse(503, "Réception des e-mails non configurée.");
  const sent = request.headers.get("authorization") ?? "";
  if (!timingSafeEqual(digest(sent), digest(`Bearer ${secret}`))) return refuse(401, "Accès refusé.");
  const tenant = await getTenant();
  if (!tenant) return refuse(404, "Auto-école inconnue.");

  const input = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const { id, from, subject = "", body } = input ?? {};
  if (typeof id !== "string" || !id || id.length > 200 || typeof from !== "string" || typeof subject !== "string" || typeof body !== "string" || !body.trim()) {
    return refuse(400, "Message illisible.");
  }
  const result = receiveReminderReply(tenant.slug, { id, from, subject, body });
  // 202: understood, nothing to attach it to. An error status would make the provider retry for days.
  return Response.json({ attached: result.ok }, { status: result.ok ? 200 : 202 });
}
