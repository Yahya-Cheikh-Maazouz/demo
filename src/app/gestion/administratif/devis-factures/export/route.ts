// CSV export of the quotes and invoices of a period, filtered exactly like the list (same query
// string). Semicolon-separated, UTF-8 with a BOM and decimal commas: it opens as is in Excel (fr).

import { unstable_rethrow } from "next/navigation";
import type { NextRequest } from "next/server";
import { exportFileName, KIND_LABEL, parseListParams, STATUS_META } from "@/features/administratif/devis/meta";
import { getBillingList } from "@/lib/api/gestion";
import { formatDateShort } from "@/lib/format";
import type { BillingDocument, BillingListQuery } from "@/lib/types";

const HEADER = ["Date", "Type", "Numéro", "Client", "Titre", "Statut", "Montant HT", "TVA", "Montant TTC", "Document lié", "Origine"];

const cents = (value: number) => (value / 100).toFixed(2).replace(".", ",");

/** Quotes a field, and neutralizes a formula (=, +, -, @) typed in a free text. */
function text(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function row(doc: BillingDocument): string {
  const linked = doc.quoteNumber ?? doc.invoiceNumber ?? doc.creditNoteNumber ?? "";
  return [
    formatDateShort(doc.issuedAt),
    KIND_LABEL[doc.kind],
    doc.number,
    text(doc.client.name),
    text(doc.title),
    STATUS_META[doc.status].label,
    cents(doc.totals.totalHt),
    cents(doc.totals.vat),
    cents(doc.totals.totalTtc),
    linked,
    doc.origin === "paiement" ? "Paiement" : "Administratif",
  ].join(";");
}

export async function GET(request: NextRequest) {
  const query = { ...parseListParams(Object.fromEntries(request.nextUrl.searchParams)), page: 0 };
  let documents: BillingDocument[];
  let normalized: BillingListQuery = query;
  try {
    const list = await getBillingList(query);
    documents = list.documents;
    normalized = list.query;
  } catch (error) {
    unstable_rethrow(error);
    return new Response("Vous n'avez pas accès aux devis et factures.", { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  const csv = `﻿${[HEADER.join(";"), ...documents.map(row)].join("\r\n")}\r\n`;
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exportFileName(normalized.unit, normalized.date)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
