// Subscription state of the current auto-école, shared by every space. When the platform puts a
// school in read-only mode (unpaid after the grace period) every mutation is refused; when it is
// suspended only the gérant can sign in (to settle it, or to read why the platform suspended it).
// The real API applies this itself (subscriptionBlock): the front explains it, and the screens
// that change data hide their entry points with isReadOnly() (src/features/abonnement/read-only.tsx).
//
// The status is never told to someone without a session of this school: it would reveal a
// school's billing trouble to anyone. Render every caller inside <Suspense>.

import { cache } from "react";
import { connection } from "next/server";
import * as platform from "@/lib/mock/platform";
import * as store from "@/lib/mock/store";
import { can } from "@/lib/permissions";
import { getSession } from "@/lib/session";
import { getTenant } from "@/lib/tenant";
import type { QuotaAlerts, SubscriptionNotice, SubscriptionStatus } from "@/lib/types";

// Neutral wording: these errors reach students, parents and instructors too.
const BLOCKED: Partial<Record<SubscriptionStatus, { code: string; error: string }>> = {
  lecture_seule: {
    code: "lecture_seule",
    error:
      "L'espace en ligne est temporairement en lecture seule : aucune modification n'est possible pour le moment. Pour toute demande, contactez votre auto-école.",
  },
  suspendu: {
    code: "suspendu",
    error: "L'espace de l'auto-école est suspendu : aucune modification n'est possible pour le moment.",
  },
};

/**
 * Error to return from a mutation when the school cannot be modified, or null when it can.
 * Call it in every mutation of src/lib/api/* before writing.
 */
export function subscriptionBlock(tenantSlug: string, now: Date): { ok: false; code: string; error: string } | null {
  const blocked = BLOCKED[store.readSubscriptionStatus(tenantSlug, now)];
  return blocked ? { ok: false, ...blocked } : null;
}

/** Status, rights and suspension reason for the signed-in person of the current school; null without a session. */
const readNotice = cache(async (): Promise<SubscriptionNotice | null> => {
  const [session, tenant] = await Promise.all([getSession(), getTenant()]);
  if (!session || !tenant) return null;
  await connection();
  const overview = platform.readSubscriptionOverview(tenant.slug, new Date());
  return { status: overview.status, canManage: can(session.user, "abonnement.gerer"), suspension: overview.suspension };
});

/** Status of the current school for its signed-in people; null without a session or outside a school. */
export async function getSubscriptionStatus(): Promise<SubscriptionStatus | null> {
  return (await readNotice())?.status ?? null;
}

/** What the banners tell the signed-in person (the unpaid details are for the people who manage the subscription). */
export async function getSubscriptionNotice(): Promise<SubscriptionNotice | null> {
  return readNotice();
}

/**
 * True while nothing can be changed (lecture seule, suspendu): screens replace their entry points
 * (booking, émargement, payment…) by a short note before anyone fills them in.
 */
export async function isReadOnly(): Promise<boolean> {
  const status = await getSubscriptionStatus();
  return status === "lecture_seule" || status === "suspendu";
}

/**
 * Quotas of the plan at 80 % or more, with the next plan up. Only for the people who manage the
 * subscription (null for everyone else, and when no quota is near its limit).
 */
export async function getQuotaAlerts(): Promise<QuotaAlerts | null> {
  const [session, tenant] = await Promise.all([getSession(), getTenant()]);
  if (!session || !tenant || !can(session.user, "abonnement.gerer")) return null;
  await connection();
  return platform.readQuotaAlerts(tenant.slug, new Date());
}
