// Who is around the student, how they may be contacted, and how their address is written.

import type { ContactChannel, ContactPerson, PostalAddress, StudentProfile } from "@/lib/types";

export const CONTACT_CHANNELS: ReadonlyArray<{ key: ContactChannel; label: string }> = [
  { key: "telephone", label: "Téléphone" },
  { key: "email", label: "E-mail" },
  { key: "sms", label: "SMS" },
  { key: "notification", label: "Notification" },
];

export const acceptsChannel = (profile: Pick<StudentProfile, "contact">, channel: ContactChannel) => !profile.contact || profile.contact.channels.includes(channel);

/** Parent 1 and parent 2, the legal guardian put back in their place. */
export function parentsOf({ parents, guardianParent, legalGuardian: g }: Pick<StudentProfile, "parents" | "guardianParent" | "legalGuardian">): [ContactPerson | null, ContactPerson | null] {
  const guardian = g && { name: g.name, phone: g.phone, email: g.email };
  return [guardianParent === 1 ? guardian : (parents?.[0] ?? null), guardianParent === 2 ? guardian : (parents?.[1] ?? null)];
}

export const isFrance = (country: string | null | undefined) => !country?.trim() || country.trim().toLowerCase() === "france";

/** Street, complement, postal code and town, country when it is not France. */
export const addressLines = (a: PostalAddress): string[] =>
  [a.line1, a.line2, `${a.postalCode} ${a.city}`.trim(), isFrance(a.country) ? null : a.country].filter((line): line is string => Boolean(line?.trim()));

/** Several forms only know the street, the postal code and the town: the rest is kept, the complement as long as the street is the same. */
export const mergeAddress = (old: PostalAddress, next: PostalAddress): PostalAddress => ({
  ...(old.country && { country: old.country }), ...(old.line2 && old.line1 === next.line1 && { line2: old.line2 }), ...next,
});
