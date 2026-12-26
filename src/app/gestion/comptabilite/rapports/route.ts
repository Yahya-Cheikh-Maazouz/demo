import { unstable_rethrow } from "next/navigation";
import type { NextRequest } from "next/server";
import { getAccountingReportExport } from "@/lib/api/comptabilite";

const field = (value: string | number | null | undefined) => {
  const raw = value == null ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const euros = (amount: number) => (amount / 100).toFixed(2).replace(".", ",");

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const type = params.get("type");
  if (type !== "finances" && type !== "statistiques") return new Response("Rapport inconnu.", { status: 400 });
  try {
    const result = await getAccountingReportExport(type, params.get("office"));
    const lines: Array<Array<string | number | null>> = [];
    if (result.type === "statistiques") {
      lines.push(["Mois", "Inscriptions", "Heures réalisées", "Facturé net TTC", "Encaissé TTC", "Impayés à la clôture", "Réussite examen"]);
      for (const month of result.report.months) lines.push([month.key, month.registrations, month.realizedHours, euros(month.billed), euros(month.collected), euros(month.overdueAtClose), month.successRate === null ? "Données insuffisantes" : `${month.successRate} %`]);
    } else {
      lines.push(["Section", "Période", "Libellé", "Montant TTC", "Montant HT", "Taux TVA", "Base HT", "TVA"]);
      for (const month of result.report.months) {
        lines.push(["Flux mensuel", month.key, "Facturé net", euros(month.billed), euros(month.billedHt), "", "", ""]);
        lines.push(["Flux mensuel", month.key, "Encaissements confirmés", euros(month.collected), "", "", "", ""]);
      }
      for (const item of result.report.sales) lines.push(["Ventes par formule", "12 mois", item.label, euros(item.amount), euros(item.amountHt), "", "", ""]);
      for (const item of result.report.vat) lines.push(["TVA enregistrée", "12 mois", "", "", "", `${item.rate / 100}%`, euros(item.base), euros(item.amount)]);
      lines.push(["Encaissements prévus", "3 mois", "Échéances ouvertes", euros(result.report.nextThreeMonths), "", "", "", ""]);
      ["1 à 30 jours", "31 à 60 jours", "Plus de 60 jours"].forEach((label, index) => lines.push(["Impayés", "Situation", label, euros(result.report.aging[index]), "", "", "", ""]));
    }
    const csv = `\uFEFF${lines.map((line) => line.map(field).join(";")).join("\r\n")}\r\n`;
    const office = result.report.scope.selectedOffice ? `-${result.report.scope.selectedOffice.toLocaleLowerCase("fr").replace(/[^a-z0-9]+/g, "-")}` : "-perimetre-autorise";
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="autozen-${type}${office}.csv"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    unstable_rethrow(error);
    return new Response("Export comptable refusé. Vérifiez votre rôle, votre agence et la permission d’export.", { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" } });
  }
}
