import type { Metadata } from "next";
import { FileSignature } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { AdministratifHeader } from "@/features/administratif/header";

export const metadata: Metadata = { title: "Contrats" };

/** Placeholder of the contracts tab (part 2 of the Administratif module). */
export default function ContractsPage() {
  return (
    <>
      <AdministratifHeader active="contrats" />
      <Card>
        <EmptyState
          icon={FileSignature}
          title="Les contrats arrivent bientôt"
          description="Contrats d'enseignement à la conduite à partir du contrat type, signature à l'agence ou en ligne : cet onglet est en préparation. Les devis et les factures sont déjà disponibles."
          action={<ButtonLink href="/gestion/administratif/devis-factures">Voir les devis et factures</ButtonLink>}
        />
      </Card>
    </>
  );
}
