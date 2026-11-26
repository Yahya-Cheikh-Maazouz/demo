import { ArrowLeft, FileClock } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

/** The sheet exists once the student has signed it, after their answers. */
export default function EvaluationBilanNotFound() {
  return (
    <Card className="mx-auto flex max-w-xl flex-col items-center px-6 py-12 text-center">
      <span className="flex size-12 items-center justify-center rounded-2xl bg-subtle text-ink-subtle">
        <FileClock className="size-6" aria-hidden />
      </span>
      <h1 className="mt-4 text-xl font-bold text-ink">Fiche pas encore disponible</h1>
      <p className="mt-1 max-w-sm text-sm text-ink-muted">
        Votre fiche d&apos;évaluation de départ sera disponible dès que vous aurez passé l&apos;évaluation et signé votre fiche.
      </p>
      <ButtonLink href="/eleve/evaluation" variant="secondary" className="mt-6" icon={<ArrowLeft className="size-4" aria-hidden />}>
        Évaluation de départ
      </ButtonLink>
    </Card>
  );
}
