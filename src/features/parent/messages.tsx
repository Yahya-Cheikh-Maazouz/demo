import { MessageSquare } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatSentAt } from "@/features/messagerie/wording";
import { getChildMessages } from "@/lib/api/parent";
import { MissingChild } from "./child-not-found";
import { ParentMessageForm } from "./message-form";

/** The conversation between the legal guardian and the school about the child. Render inside <Suspense>. */
export async function ParentMessages({ child }: { child: string | null }) {
  const data = await getChildMessages(child);
  if (!data) return <MissingChild />;
  return (
    <Card>
      <CardHeader title={`À propos de ${data.child.firstName}`} icon={<MessageSquare className="size-5" aria-hidden />} />
      <CardBody className="space-y-4">
        <ParentMessageForm childId={data.child.id} />
        {data.messages.length === 0 ? (
          <EmptyState icon={MessageSquare} title="Aucun message" description="Les messages de l’auto-école apparaîtront ici." className="py-6" />
        ) : (
          <ul className="divide-y divide-line border-t border-line">
            {data.messages.map((m) => (
              <li key={m.id} className="py-3">
                <p className="text-sm font-semibold text-ink">{m.subject}</p>
                <p className="text-xs text-ink-muted">{m.direction === "recu" ? `De ${m.correspondent.name}` : "Envoyé par vous"} · {formatSentAt(m.sentAt, data.now)}</p>
                <p className="mt-1.5 text-sm leading-relaxed break-words whitespace-pre-line text-ink">{m.body}</p>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
