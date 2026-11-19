import { Route } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

/** A B student opening /eleve/parcours (or its log book): the rubric is not part of their training. */
export default function ParcoursNotFound() {
  return (
    <Card className="mx-auto mt-6 max-w-xl">
      <EmptyState
        icon={Route}
        title="Rubrique réservée à la conduite accompagnée ou supervisée"
        description="« Mon parcours » et le carnet de bord concernent les élèves en AAC ou en CS. Votre progression se suit dans votre livret de compétences."
        action={<ButtonLink href="/eleve/suivi">Voir mon suivi pédagogique</ButtonLink>}
      />
    </Card>
  );
}
