import type { Metadata } from "next";
import { Suspense } from "react";
import { Alert } from "@/components/ui/alert";
import { BackLink } from "@/components/ui/back-link";
import { PageHeader } from "@/components/ui/page-header";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { DOCUMENT_NUMBER_PATTERN } from "@/features/administratif/devis/meta";
import { NewStudentForm } from "@/features/eleves/new-student-form";
import { enrolmentFrom, enrolmentFromQuote } from "@/features/eleves/quote-prefill";
import { getBillingDocument, getProspect, getStaffNow, getStaffUser, getStudentFormOptions } from "@/lib/api/gestion";
import { dayKey } from "@/lib/format";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Nouvel élève" };

type SearchParams = PageProps<"/gestion/eleves/nouveau">["searchParams"];

async function NewStudentContent({ searchParams }: { searchParams: SearchParams }) {
  const user = await getStaffUser();
  if (!can(user, "eleves.gerer")) return <Alert tone="danger" role="alert" title="Accès refusé">Votre compte ne possède pas le droit de créer un élève.</Alert>;
  const [options, now] = await Promise.all([getStudentFormOptions(), getStaffNow()]);
  // « Inscrire puis créer le contrat » (?devis=<number>): the person's details are read from the quote, never from the URL.
  const { devis, prospect: prospectId } = await searchParams;
  const quote = typeof devis === "string" && DOCUMENT_NUMBER_PATTERN.test(devis) && can(user, "administratif.gerer") ? await getBillingDocument(devis) : null;
  // « Voir la fiche » of a prospect (?prospect=<id>): what is known of them, to complete into an enrolment.
  const prospect = !quote && typeof prospectId === "string" ? await getProspect(prospectId) : null;
  const known = quote ? enrolmentFromQuote(quote) : prospect ? enrolmentFrom(prospect, { number: prospect.quote, prospectId: prospect.id }) : null;
  return <NewStudentForm options={options} today={dayKey(now)} fromQuote={known} />;
}

function NewStudentSkeleton() {
  return (
    <div className="space-y-3">
      <LoadingLabel>Chargement du formulaire…</LoadingLabel>
      <Skeleton className="h-96 rounded-3xl" />
      <Skeleton className="h-96 rounded-3xl" />
      <Skeleton className="h-[30rem] rounded-3xl" />
    </div>
  );
}

/** Enrolment of a student: the training profile (B, AAC or CS) is chosen here (client's PDF, 4.A). */
export default function NewStudentPage({ searchParams }: PageProps<"/gestion/eleves/nouveau">) {
  return (
    <div className="w-full">
      <BackLink href="/gestion/eleves">Élèves</BackLink>
      <PageHeader
        eyebrow="Inscription"
        title="Nouvel élève"
        description="Identité, coordonnées et formation. Les champs marqués d'un astérisque sont obligatoires."
      />
      <Suspense fallback={<NewStudentSkeleton />}>
        <NewStudentContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
