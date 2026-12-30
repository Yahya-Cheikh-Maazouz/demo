import { Alert } from "@/components/ui/alert";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import type { StudentFormOptions } from "@/lib/types";
import { createStudentAction } from "./actions";
import type { QuoteEnrolment } from "./quote-prefill";
import { StudentForm } from "./student-form";

/** Enrolment by the gérant or the assistante; « Création terminée » follows. */
export function NewStudentForm({ options, today, fromQuote }: { options: StudentFormOptions; today: string; fromQuote: QuoteEnrolment | null }) {
  if (options.quota.used >= options.quota.limit) {
    return (
      <>
        <PageHeader title="Nouvel élève" />
        <Alert
          tone="info"
          title="Limite de votre formule atteinte"
          action={
            <ButtonLink href="/gestion/abonnement#formules" variant="secondary">
              Voir les formules
            </ButtonLink>
          }
        >
          {options.quota.label} : {options.quota.used} sur {options.quota.limit}. Pour inscrire un nouvel élève, passez à la formule{" "}
          {options.upgradePlan?.name ?? "supérieure"}. Les élèves déjà inscrits ne sont pas concernés.
        </Alert>
      </>
    );
  }

  return (
    <StudentForm
      mode="creation" title="Nouvel élève" description="Avancez étape par étape : le dossier se crée à la fin. Les champs marqués d’un astérisque (*) sont obligatoires."
      options={options} today={today} action={createStudentAction} cancelHref="/gestion/eleves"
      defaults={fromQuote ? { ...fromQuote.values, training: fromQuote.training, gearbox: fromQuote.gearbox } : {}}
    >
      {fromQuote && (
        <>
          <input type="hidden" name="quote" value={fromQuote.number ?? ""} />
          <input type="hidden" name="prospect" value={fromQuote.prospectId ?? ""} />
          <Alert tone="info" title={fromQuote.number ? `D’après le devis ${fromQuote.number}` : "D’après la fiche du prospect"}>
            Vérifiez les champs repris et complétez les autres. {fromQuote.number ? "Le devis sera rattaché à l’élève, puis vous pourrez créer son contrat." : "Le prospect devient élève à l’inscription."}
          </Alert>
        </>
      )}
    </StudentForm>
  );
}
