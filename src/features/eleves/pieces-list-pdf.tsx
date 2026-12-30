// « Liste (PDF) » of the administrative file: the documents to hand in, for the office to print or
// give. The numbers, the states and the way to hand them in are those of the request. Server only.

import { Document, Page, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { formatDateShort } from "@/lib/format";
import { LINE, pdfFile, s, SUBTLE, SUCCESS } from "@/lib/pdf-base";
import { PRIORITY_COLORS } from "@/lib/request-mail";
import { isAwaited, PIECE_STATUS_LABELS, PIECES_TITLE, piecesHeading, PRIORITY_LABELS, type DossierPiece, type StudentDossier } from "@/lib/student-dossier";

const COLUMNS = { rank: { width: 20 }, label: { flex: 1 }, priority: { width: 80 }, status: { width: 80 }, received: { width: 80 } } as const;

function PieceLine({ piece: p, rank }: { piece: DossierPiece; rank?: number }) {
  const asked = p.need === "requis";
  return (
    <View style={[s.line, { paddingVertical: 7 }]} wrap={false}>
      <Text style={[s.bold, COLUMNS.rank]}>{rank}</Text>
      <View style={COLUMNS.label}>
        <Text style={asked ? s.bold : s.muted}>{p.label}</Text>
        <Text style={[s.small, { marginTop: 1 }]}>{p.detail}</Text>
      </View>
      <Text style={[COLUMNS.priority, { color: asked ? PRIORITY_COLORS[p.priority] : SUBTLE }]}>{PRIORITY_LABELS[p.priority]}</Text>
      <Text style={[COLUMNS.status, { color: !asked ? SUBTLE : p.status === "valide" ? SUCCESS : undefined }]}>
        {asked ? PIECE_STATUS_LABELS[p.status] : p.need === "non_requis" ? "Non requis" : "À déterminer"}
      </Text>
      <Text style={COLUMNS.received}>{!asked ? "—" : p.receivedAt ? formatDateShort(p.receivedAt) : ""}</Text>
    </View>
  );
}

export type PiecesListOptions = {
  /** « À fournir uniquement »: without what is being checked or already accepted. */
  awaitedOnly: boolean;
  /** The documents of one request, exactly. */
  only: string[] | null;
  /** On this computer only, the deposit link is worth nothing to the student: never mentioned. */
  local: boolean;
};

export async function piecesListPdf(d: StudentDossier, { awaitedOnly, only, local }: PiecesListOptions, now: Date): Promise<Response> {
  const shown = only ? d.pieces.filter((p) => only.includes(p.id)) : awaitedOnly ? d.pieces.filter(isAwaited) : d.pieces;
  const pieces = shown.filter((p) => p.need !== "non_requis");
  const others = shown.filter((p) => p.need === "non_requis");
  const { done, total, undecided } = d.counts.pieces;
  const office = `apporter à l’agence${d.office && ` (${d.office})`}`;
  const file = await renderToBuffer(
    <Document title={PIECES_TITLE} language="fr">
      <Page size="A4" style={s.page}>
        <Text style={s.big}>{PIECES_TITLE}</Text>
        <Text style={[s.muted, { marginTop: 5 }]}>{piecesHeading(d, now.toISOString())}</Text>
        {(awaitedOnly || only) && <Text style={[s.bold, { marginTop: 5 }]}>{only ? "Pièces de la demande" : "À fournir uniquement"}</Text>}
        <View style={s.section}>
          <View style={[s.line, { borderBottom: `1pt solid ${LINE}` }]} fixed>
            <Text style={[s.caption, COLUMNS.rank]}>N°</Text>
            <Text style={[s.caption, COLUMNS.label]}>Pièce</Text>
            <Text style={[s.caption, COLUMNS.priority]}>Priorité</Text>
            <Text style={[s.caption, COLUMNS.status]}>Statut</Text>
            <Text style={[s.caption, COLUMNS.received]}>Reçu</Text>
          </View>
          {pieces.map((p, i) => <PieceLine key={p.id} piece={p} rank={i + 1} />)}
          {pieces.length === 0 && <Text style={[s.muted, { padding: 6 }]}>Aucune pièce n’est attendue.</Text>}
        </View>
        {others.length > 0 && (
          <View style={s.section}>
            <Text style={[s.caption, { marginBottom: 3 }]}>Non requises pour ce dossier ({others.length})</Text>
            {others.map((p) => <PieceLine key={p.id} piece={p} />)}
          </View>
        )}
        <Text style={s.section}>
          <Text style={s.bold}>{done}/{total} pièces validées{d.counts.pieces.notRequired > 0 && ` • ${d.counts.pieces.notRequired} non requises`}. </Text>
          {undecided > 0 && "Certaines pièces restent à déterminer. "}
          {d.deposit && !local ? `Pièces à déposer avec le lien reçu, jusqu’au ${formatDateShort(d.deposit.expiresAt)} (photo ou PDF), ou à ${office}.` : d.portal ? `Pièces à déposer dans l’espace élève (photo ou PDF) ou à ${office}.` : `Pièces à ${office}.`}
        </Text>
        <Text style={s.pageNumber} fixed render={({ pageNumber, totalPages }) => `Page ${pageNumber} / ${totalPages}`} />
      </Page>
    </Document>,
  );
  return pdfFile(file, `pieces-${d.profile.name}`);
}
