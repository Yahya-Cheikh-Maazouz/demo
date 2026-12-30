// Public API of the secret signing links of a quote (src/app/devis/[token]). Today it reads the
// in-memory mock (src/lib/mock/administratif.ts); tomorrow each function becomes an HTTP call.
//
// No session: the token is the only right. It opens one quote of this school in the name of one
// signer, and says nothing else of the student.

import { connection } from "next/server";
import * as administratif from "@/lib/mock/administratif";
import { can } from "@/lib/permissions";
import { getSession } from "@/lib/session";
import { getTenant } from "@/lib/tenant";
import type { ActionResult } from "@/lib/types";
import { subscriptionBlock } from "./subscription-status";

const UNAVAILABLE = { ok: false as const, code: "indisponible", error: "La signature en ligne est momentanément indisponible." };

/** The school, or null when it takes nothing for now. */
async function schoolOf(): Promise<{ slug: string; now: Date } | null> {
  const tenant = await getTenant();
  await connection();
  const now = new Date();
  return tenant && !subscriptionBlock(tenant.slug, now) ? { slug: tenant.slug, now } : null;
}

export type QuoteLinkView = (administratif.QuoteLinkPage & { open: true; staff: boolean }) | { open: false; reason: string };

export async function getQuoteByLink(token: string): Promise<QuoteLinkView> {
  const school = await schoolOf();
  if (!school) return { open: false, reason: UNAVAILABLE.error };
  const page = administratif.readQuoteLink(school.slug, token, school.now);
  if ("closed" in page) return { open: false, reason: administratif.QUOTE_LINK_CLOSED[page.closed] };
  // « Ouvrir la vue élève »: the way back, for the office only.
  const session = await getSession();
  return { ...page, open: true, staff: session !== null && can(session.user, "administratif.gerer") };
}

export async function noteQuoteLinkOpened(token: string): Promise<void> {
  const school = await schoolOf();
  if (school) administratif.writeQuoteLinkOpened(school.slug, token, school.now);
}

export async function signQuoteByLink(token: string, input: Parameters<typeof administratif.writeSignQuoteByLink>[2]): Promise<ActionResult> {
  const school = await schoolOf();
  return school ? administratif.writeSignQuoteByLink(school.slug, token, input, school.now) : UNAVAILABLE;
}

export async function refuseQuoteByLink(token: string, reason: string): Promise<ActionResult> {
  const school = await schoolOf();
  return school ? administratif.writeRefuseQuoteByLink(school.slug, token, reason, school.now) : UNAVAILABLE;
}
