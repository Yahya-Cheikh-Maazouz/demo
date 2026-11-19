import { ArrowLeft, FileClock } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

/** The bilan only exists once the school has validated and signed the evaluation. */
export default function EvaluationBilanNotFound() {
  return (
    <Card className="mx-auto flex max-w-xl flex-col items-center px-6 py-12 text-center">
      <span className="flex size-12 items-center justify-center rounded-2xl bg-subtle text-ink-subtle">
        <FileClock className="size-6" aria-hidden />
      </span>
      <h1 className="mt-4 text-xl font-bold text-ink">Bilan pas encore disponible</h1>
      <p className="mt-1 max-w-sm text-sm text-ink-muted">
        Votre bilan d&apos;évaluation de départ sera disponible dès que votre auto-école aura validé et signé votre évaluation.
      </p>
      <ButtonLink href="/eleve/evaluation" variant="secondary" className="mt-6" icon={<ArrowLeft className="size-4" aria-hidden />}>
        Évaluation de départ
      </ButtonLink>
    </Card>
  );
}
