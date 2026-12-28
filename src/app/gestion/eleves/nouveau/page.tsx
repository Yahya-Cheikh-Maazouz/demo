import type { Metadata } from "next";
import { Suspense } from "react";
import { Check } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { BackLink } from "@/components/ui/back-link";
import { ButtonLink } from "@/components/ui/button";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { DOCUMENT_NUMBER_PATTERN } from "@/features/administratif/devis/meta";
import { NewStudentForm } from "@/features/eleves/new-student-form";
import { enrolmentFrom, enrolmentFromQuote } from "@/features/eleves/quote-prefill";
import { getStudentDossier } from "@/lib/api/dossier";
import { getBillingDocument, getProspect, getStaffNow, getStaffUser, getStudentFormOptions } from "@/lib/api/gestion";
import { dayKey } from "@/lib/format";
import { can } from "@/lib/permissions";
import type { StudentDossier } from "@/lib/student-dossier";

export const metadata: Metadata = { title: "Nouvel élève" };

type SearchParams = PageProps<"/gestion/eleves/nouveau">["searchParams"];

/** After the enrolment. Opening or reloading this page creates nothing: it only reads the file. */
function EnrolmentDone({ dossier: d }: { dossier: StudentDossier }) {
  const facts = [["Numéro de dossier", d.fileReference], ["Formation", d.profile.training.replace(/ · Boîte \S+$/, "")], ["Statut", d.stage === "inactif" ? "Inactif" : d.toComplete ? "À compléter" : "Actif"]];
  return (
    <section aria-labelledby="creation-titre" className="mx-auto flex w-full max-w-[810px] flex-col items-center rounded-2xl border border-line bg-surface px-5 py-14 text-center shadow-card">
      <span aria-hidden className="flex size-16 items-center justify-center rounded-full bg-brand-soft text-brand"><Check className="size-8" strokeWidth={2.5} /></span>
      <p className="mt-5 text-[11px] font-semibold tracking-[0.12em] text-ink-muted uppercase">Création terminée</p>
      <h1 id="creation-titre" className="mt-2 text-lg! leading-7 font-bold text-ink">Le dossier de {d.profile.name} est enregistré</h1>
      <p className="mt-1.5 max-w-[540px] text-[13px] text-ink-muted">La fiche élève ne se fermera plus automatiquement. Choisissez maintenant où vous souhaitez continuer.</p>
      <dl className="mt-6 grid w-full max-w-[598px] gap-2.5 sm:grid-cols-3">
        {facts.map(([label, value]) => (
          <div key={label} className="rounded-xl border border-line bg-[#f6f9f8] px-3 py-3"><dt className="text-xs text-ink-muted">{label}</dt><dd className="mt-1 text-sm font-bold text-ink">{value}</dd></div>
        ))}
      </dl>
      <div className="mt-6 flex flex-wrap justify-center gap-2.5">
        <ButtonLink href="/gestion/eleves" variant="secondary">Retour à la liste</ButtonLink>
        <ButtonLink href={`/gestion/eleves/${encodeURIComponent(d.studentId)}?onglet=dossier`}>Ouvrir le dossier élève</ButtonLink>
      </div>
    </section>
  );
}

async function NewStudentContent({ searchParams }: { searchParams: SearchParams }) {
  const user = await getStaffUser();
  if (!can(user, "eleves.gerer")) return <Alert tone="danger" role="alert" title="Accès refusé">Votre compte ne possède pas le droit de créer un élève.</Alert>;
  const { devis, prospect: prospectId, cree } = await searchParams;
  const created = typeof cree === "string" && /^[\w-]{1,64}$/.test(cree) ? await getStudentDossier(cree) : null;
  if (created) return <EnrolmentDone dossier={created} />;
  const [options, now] = await Promise.all([getStudentFormOptions(), getStaffNow()]);
  // « Inscrire puis créer le contrat » (?devis=<number>): the person's details are read from the quote, never from the URL.
  const quote = typeof devis === "string" && DOCUMENT_NUMBER_PATTERN.test(devis) && can(user, "administratif.gerer") ? await getBillingDocument(devis) : null;
  // « Voir la fiche » of a prospect (?prospect=<id>): what is known of them, to complete into an enrolment.
  const prospect = !quote && typeof prospectId === "string" ? await getProspect(prospectId) : null;
  const known = quote ? enrolmentFromQuote(quote) : prospect ? enrolmentFrom(prospect, { number: prospect.quote, prospectId: prospect.id }) : null;
  return <NewStudentForm options={options} today={dayKey(now)} fromQuote={known} />;
}

function NewStudentSkeleton() {
  return (
    <div className="grid items-start gap-3 lg:grid-cols-[minmax(13.5rem,1fr)_minmax(0,3.2fr)] lg:gap-4">
      <LoadingLabel>Chargement du formulaire…</LoadingLabel>
      <Skeleton className="h-80 rounded-2xl" />
      <Skeleton className="h-[34rem] rounded-2xl" />
    </div>
  );
}

/** Enrolment of a student: the training profile (B, AAC or CS) is chosen here (client's PDF, 4.A). */
export default function NewStudentPage({ searchParams }: PageProps<"/gestion/eleves/nouveau">) {
  return (
    <div className="w-full">
      <BackLink href="/gestion/eleves">Élèves</BackLink>
      <Suspense fallback={<NewStudentSkeleton />}>
        <NewStudentContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
