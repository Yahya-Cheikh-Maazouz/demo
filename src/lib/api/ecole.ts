// Public images of the current auto-école (logo, labels printed on its documents). They are
// branding, not personal data: served to anyone on the school's host, never across schools.

import { connection } from "next/server";
import * as settings from "@/lib/mock/settings";
import { getTenant } from "@/lib/tenant";

const LABEL_ID = /^[\w-]{1,64}$/;

/** Logo set in Réglages > Identité, or null. */
export async function getSchoolLogo(): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  const tenant = await getTenant();
  if (!tenant) return null;
  await connection();
  return settings.readSchoolLogo(tenant.slug, new Date());
}

/** Image of a label or certification, or null. */
export async function getCertificationImage(id: string): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  const tenant = await getTenant();
  if (!tenant || !LABEL_ID.test(id)) return null;
  await connection();
  return settings.readCertificationImage(tenant.slug, id, new Date());
}
