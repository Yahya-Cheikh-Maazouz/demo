// The kept attestations (every version) and the end-of-training reviews, as the staff, the
// instructor and, for the current attestation, the student read them.

import { Download } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";
import type { AffiRecord, TrainingReview } from "@/lib/types";
import { AFFI_DEMO_MARK } from "./training-meta";

/** `href`: the PDF route of the space; the version is added to it. */
export function AffiDownloads({ affi, history = [], href }: { affi: AffiRecord; history?: AffiRecord[]; href: string }) {
  return (
    <ul className="divide-y divide-line rounded-xl border border-line">
      {[affi, ...[...history].reverse()].map((a) => (
        <li key={a.version ?? 1} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2 text-sm">
          <span className="min-w-0">
            <span className="block font-semibold text-ink">
              AFFI, version {a.version ?? 1}
              {a !== affi && " (remplacée)"}
            </span>
            <span className="block text-xs text-ink-muted">
              {formatDate(a.validatedAt)}, par {a.instructor.firstName} {a.instructor.lastName}. {AFFI_DEMO_MARK}.
            </span>
          </span>
          <a href={`${href}?version=${a.version ?? 1}`} download className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 font-semibold text-brand hover:bg-brand-soft">
            <Download className="size-4" aria-hidden />
            Télécharger le PDF
          </a>
        </li>
      ))}
    </ul>
  );
}

/** The student's own attestation: the current version only. */
export function MyAffi({ affi, revision }: { affi: AffiRecord; revision: string | null }) {
  return (
    <div className="space-y-2">
      <AffiDownloads affi={affi} href="/eleve/parcours/affi" />
      {revision && <p className="text-sm text-ink-muted">Votre auto-école doit réviser cette attestation : une séance comptée a été corrigée depuis.</p>}
    </div>
  );
}

export function ReviewHistory({ reviews }: { reviews: TrainingReview[] }) {
  if (reviews.length === 0) return null;
  return (
    <ul className="divide-y divide-line rounded-xl border border-line text-sm" aria-label="Bilans de fin de formation">
      {reviews.map((r) => (
        <li key={r.id} className="px-3 py-2">
          <p className="flex flex-wrap items-center gap-2">
            <Badge tone={r.favorable ? "success" : "warning"}>{r.favorable ? "Favorable" : "Défavorable"}</Badge>
            <span className="text-ink-muted">
              {formatDate(r.at)}, par {r.instructor.firstName} {r.instructor.lastName}
            </span>
          </p>
          {r.comment && <p className="mt-1 whitespace-pre-line text-ink">{r.comment}</p>}
        </li>
      ))}
    </ul>
  );
}
