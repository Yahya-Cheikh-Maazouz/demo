import { Mail } from "lucide-react";
import Link from "next/link";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { MailboxForm } from "@/features/relances/mailbox-form";
import { getReminderRules } from "@/lib/api/relances";

/** « Messagerie »: where the school's messages leave from. The reminders themselves are set in « Automatisations ». */
export async function MailboxSection() {
  const { mailAddress, directSend, canEdit } = await getReminderRules();
  return (
    <section id="messagerie" aria-labelledby="messagerie-titre" className="scroll-mt-24">
      <Card>
        <CardHeader
          title={<span id="messagerie-titre">Messagerie</span>}
          description={directSend ? "AutoZen envoie chaque relance au nom de l’école. Les réponses arrivent à l’adresse ci-dessous." : "AutoZen ouvre chaque relance dans votre messagerie. Vous l’envoyez, puis vous le confirmez."}
          icon={<Mail className="size-5" aria-hidden />}
        />
        <CardBody>
          <MailboxForm address={mailAddress} directSend={directSend} canEdit={canEdit} />
          <p className="mt-3 border-t border-line pt-3 text-sm text-ink-muted">Quand relancer, et avec quel texte : <Link href="/gestion/automatisations?vue=reglages" className="font-semibold text-brand underline underline-offset-2">Automatisations</Link>.</p>
        </CardBody>
      </Card>
    </section>
  );
}
