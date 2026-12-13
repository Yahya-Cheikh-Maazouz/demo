import { BellRing, History, MessageSquareText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { formatDateMediumWithWeekday, formatTime } from "@/lib/format";
import type { JournalEntry } from "@/lib/student-reminders";

function resultTone(result: string): "success" | "warning" | "danger" | "info" {
  const value = result.toLocaleLowerCase("fr-FR");
  if (value.includes("échec") || value.includes("erreur")) return "danger";
  if (value.includes("simulation") || value.includes("non transmise") || value.includes("non envoyé")) return "info";
  if (value.includes("transmis") || value.includes("envoyé") || value.includes("livré")) return "success";
  if (value.includes("préparée") || value.includes("à transmettre") || value.includes("programmée")) return "warning";
  return "info";
}

export function StudentReminderHistory({ entries }: { entries: JournalEntry[] }) {
  return (
    <Card id="relances" className="scroll-mt-24 overflow-hidden rounded-xl">
      <CardHeader
        title="Historique des relances"
        description="Motif, canal, origine et résultat des actions enregistrées pour cet élève."
        icon={<History className="size-4" aria-hidden />}
        action={<Badge tone="neutral">{entries.length} {entries.length > 1 ? "actions" : "action"}</Badge>}
        compact
      />
      <CardBody className="space-y-2 px-3 py-3 staff:lg:px-3 staff:lg:py-3">
        {entries.length === 0 ? (
          <div className="rounded-lg border border-dashed border-line bg-subtle/35 px-3 py-3">
            <p className="text-sm font-semibold text-ink">Aucune relance enregistrée</p>
            <p className="mt-1 text-xs text-ink-muted">Les actions apparaîtront ici avec leur mode, leur canal et leur résultat. Une préparation manuelle ne signifie pas que le message a été envoyé.</p>
          </div>
        ) : entries.map((entry) => (
          <article key={entry.id} className="rounded-lg border border-line bg-surface px-3 py-2.5">
            <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink">{entry.label}</p>
                <p className="text-xs text-ink-muted">{formatDateMediumWithWeekday(entry.date)} · {formatTime(entry.date)} · {entry.channel}</p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={entry.origin === "automatique" ? "brand" : "neutral"} icon={entry.origin === "automatique" ? BellRing : MessageSquareText}>
                  {entry.origin === "automatique" ? "Automatique" : "Manuelle"}{entry.simulation ? " · simulation" : ""}
                </Badge>
                <Badge tone={resultTone(entry.result)}>{entry.result}</Badge>
              </div>
            </div>
            <p className="mt-2 whitespace-pre-wrap break-words text-xs leading-5 text-ink-muted">{entry.message}</p>
            {entry.comment && <div className="mt-2 border-t border-line pt-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-subtle">Commentaire interne · {entry.author}</p>
              <p className="mt-0.5 whitespace-pre-wrap break-words text-xs leading-5 text-ink">{entry.comment}</p>
            </div>}
            {!entry.comment && <p className="mt-2 border-t border-line pt-2 text-[10px] text-ink-subtle">Enregistré par {entry.author}</p>}
          </article>
        ))}
      </CardBody>
    </Card>
  );
}
