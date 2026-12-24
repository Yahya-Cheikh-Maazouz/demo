// « Bilans de leçon » of the student space: those waiting for their signature, then the signed ones.

import { Download } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { compact } from "@/features/relances/compact";
import { getLessonReports } from "@/lib/api/eleve";
import { formatDate, formatTime } from "@/lib/format";
import { ReportContent, ReportsToSign } from "./reports-to-sign";

export async function LessonReports() {
  const { toSign, published } = await getLessonReports();
  return (
    <Card id="bilans" className="mb-4 scroll-mt-24 lg:mb-2">
      <CardHeader compact title="Bilans de leçon" description={toSign.length ? `${toSign.length} ${toSign.length > 1 ? "bilans attendent" : "bilan attend"} votre signature` : "Publiés une fois signés par votre moniteur et par vous"} />
      <CardBody compact className="space-y-3">
        {/* Kept without anything to sign: it announces the signature just given. */}
        <ReportsToSign sheets={toSign} role="student" />
        {toSign.length + published.length === 0 && <p className="text-sm text-ink-muted">Aucun bilan à signer ou à consulter pour le moment.</p>}
        {published.length > 0 && (
          <ul className="divide-y divide-line rounded-lg border border-line">
            {published.map((sheet) => (
              <li key={sheet.id}>
                <details>
                  <summary className="cursor-pointer px-3 py-2.5 text-sm font-semibold text-ink">{sheet.title} <span className="font-normal text-ink-muted">· {formatDate(sheet.start)} à {formatTime(sheet.start)}</span></summary>
                  <div className="space-y-3 border-t border-line p-3">
                    <ReportContent sheet={sheet} />
                    <a href={`/eleve/suivi/bilans/${encodeURIComponent(sheet.id)}`} download className={compact()}><Download className="size-4" aria-hidden />Télécharger le bilan</a>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
