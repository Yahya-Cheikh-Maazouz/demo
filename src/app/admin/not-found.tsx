import type { Metadata } from "next";
import { ArrowLeft, SearchX } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Auto-école introuvable" };

/**
 * Unknown school (or any unknown back-office address), inside the back-office shell. The school is
 * looked up after the shell has streamed, so the status stays 200: the page says it plainly.
 */
export default function AdminNotFound() {
  return (
    <>
      <PageHeader eyebrow="Plateforme" title="Auto-école introuvable" />
      <Card>
        <EmptyState
          icon={SearchX}
          title="Aucune auto-école à cette adresse"
          description="Le lien est peut-être incorrect, ou l'auto-école n'existe pas. Retrouvez-la dans la liste."
          action={
            <ButtonLink href="/admin" icon={<ArrowLeft className="size-4" aria-hidden />}>
              Toutes les auto-écoles
            </ButtonLink>
          }
        />
      </Card>
    </>
  );
}
