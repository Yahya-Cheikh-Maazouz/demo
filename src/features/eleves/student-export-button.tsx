"use client";

import { ArrowDownToLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCurrency, formatHours, formatTime, maskNeph } from "@/lib/format";
import type { StudentDirectoryRow } from "@/lib/types";
import { useStudentSelection } from "./student-selection";

const csvCell = (value: string | number) => {
  const text = String(value).replace(/[\r\n]+/g, " ");
  const safe = /^[=+\-@\t]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
};

export function StudentExportButton({ rows }: { rows: StudentDirectoryRow[] }) {
  const { selectedIds } = useStudentSelection();
  const selectedRows = selectedIds.length ? rows.filter((row) => selectedIds.includes(row.id)) : rows;
  const download = () => {
    const headings = ["Nom", "Prénom", "Formation", "Statut", "Heures effectuées", "Heures financées", "Heures disponibles", "Prochaine leçon", "Moniteur", "Solde dû", "Financeur", "NEPH"];
    const records = selectedRows.map((row) => [
      row.lastName,
      row.firstName,
      row.training,
      row.archived ? "Archivé" : row.readyForExam ? "Prêt à l’examen" : row.pipelineLabel,
      formatHours(row.completedHours),
      formatHours(row.balance.paidHours),
      formatHours(row.balance.afterReservationsHours),
      row.nextLesson ? `${row.nextLesson.slice(0, 10)} ${formatTime(row.nextLesson)}` : "",
      row.nextInstructor ? `${row.nextInstructor.firstName} ${row.nextInstructor.lastName}` : row.referent ? `${row.referent.firstName} ${row.referent.lastName}` : "",
      row.amountDue === null ? "" : formatCurrency(row.amountDue),
      row.financer || "Personnel",
      row.neph ? maskNeph(row.neph) : "",
    ]);
    const csv = `\uFEFF${[headings, ...records].map((record) => record.map(csvCell).join(";")).join("\r\n")}`;
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "eleves-auto-ecole.csv";
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      icon={<ArrowDownToLine className="size-3.5" aria-hidden />}
      onClick={download}
      disabled={selectedRows.length === 0}
      aria-label={`Exporter les ${selectedRows.length} élèves au format CSV`}
    >
      Exporter
    </Button>
  );
}
