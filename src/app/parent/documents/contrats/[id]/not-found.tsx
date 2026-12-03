import { ArrowLeft, FileQuestion } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function ParentContractNotFound() {
  return (
    <Card className="mx-auto flex max-w-xl flex-col items-center px-6 py-12 text-center">
      <span className="flex size-12 items-center justify-center rounded-2xl bg-subtle text-ink-subtle">
        <FileQuestion className="size-6" aria-hidden />
      </span>
      <h1 className="mt-4 text-xl font-bold text-ink">Contrat introuvable</h1>
      <p className="mt-1 max-w-sm text-sm text-ink-muted">
        Ce lien ne correspond à aucun contrat de vos enfants. Le contrat apparaît dans les documents dès que l&apos;auto-école vous demande de le signer.
      </p>
      <ButtonLink
        href="/parent/documents"
        variant="secondary"
        className="mt-6"
        icon={<ArrowLeft className="size-4" aria-hidden />}
      >
        Documents
      </ButtonLink>
    </Card>
  );
}
