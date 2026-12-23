// « Inscrire puis créer le contrat »: the enrolment form filled in from the quote of someone who is
// not a student yet, or from a prospect of the « Élèves » list. Pure: the page builds it on the server.

import type { BillingClient, BillingDocument, TrainingGearbox, TrainingProfile } from "@/lib/types";

export type QuoteEnrolment = {
  /** The quote it comes from, if any. */
  number: string | null;
  prospectId: string | null;
  training: TrainingProfile;
  gearbox: TrainingGearbox;
  /** Keyed by the names of the form's fields. */
  values: Record<string, string>;
};

/** Null for a student's quote: there is nobody to enrol. */
export function enrolmentFromQuote(quote: BillingDocument): QuoteEnrolment | null {
  const { client } = quote;
  if (quote.kind !== "devis" || client.kind === "eleve") return null;
  return enrolmentFrom(client, { number: quote.number, prospectId: client.kind === "prospect" ? client.refId : null });
}

export function enrolmentFrom(
  client: Pick<BillingClient, "name" | "address" | "email" | "phone" | "birthDate" | "licence">,
  origin: Pick<QuoteEnrolment, "number" | "prospectId">,
): QuoteEnrolment {
  // « Emma Dubois »: the first word is the first name; the staff corrects the rare other cases.
  const [firstName, ...lastName] = client.name.split(" ");
  const lines = client.address.split("\n");
  const town = /^(\d{5})\s+(.+)$/.exec(lines.at(-1) ?? "");
  return {
    ...origin,
    training: client.licence === "aac" ? "AAC" : client.licence === "cs" ? "CS" : "B",
    gearbox: client.licence === "b_auto" ? "automatique" : "manuelle",
    values: {
      firstName,
      lastName: lastName.join(" "),
      birthDate: client.birthDate ?? "",
      email: client.email ?? "",
      phone: client.phone ?? "",
      "address.line1": (town ? lines.slice(0, -1) : lines).join(", "),
      "address.postalCode": town?.[1] ?? "",
      "address.city": town?.[2] ?? "",
    },
  };
}
