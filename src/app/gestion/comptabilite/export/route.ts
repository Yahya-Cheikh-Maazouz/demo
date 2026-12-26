import { unstable_rethrow } from "next/navigation";
import type { NextRequest } from "next/server";
import { getAccountingExportRows } from "@/lib/api/comptabilite";
import { formatDateShort } from "@/lib/format";

const HEADER = ["Date", "Type", "Référence", "Payeur autorisé", "Élève bénéficiaire", "Libellé", "Montant TTC", "Réglé", "Reste dû", "Échéance", "Statut", "Mode de paiement"];
const cents = (value: number) => (value / 100).toFixed(2).replace(".", ",");
const text = (value: string) => {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  try {
    const result = await getAccountingExportRows({
      office: params.get("office"),
      tab: params.get("tab"),
      q: params.get("q"),
      status: params.get("status"),
      sort: params.get("sort"),
      from: params.get("from"),
      to: params.get("to"),
    });
    const rows = result.rows.map((row) => [
      formatDateShort(row.date),
      row.kind,
      text(row.reference),
      text(row.client),
      text(row.beneficiary ?? ""),
      text(row.title),
      cents(row.total),
      cents(row.paid),
      cents(row.left),
      row.dueAt ? formatDateShort(row.dueAt) : "",
      text(row.status),
      text(row.method ?? ""),
    ].join(";"));
    const csv = `\uFEFF${[HEADER.join(";"), ...rows].join("\r\n")}\r\n`;
    const office = result.scope.selectedOffice ? `-${result.scope.selectedOffice.toLocaleLowerCase("fr").replace(/[^a-z0-9]+/g, "-")}` : "-perimetre-autorise";
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="autozen-comptabilite${office}.csv"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    unstable_rethrow(error);
    return new Response("Export comptable refusé. Vérifiez votre rôle, votre agence et la permission d’export.", { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" } });
  }
}

