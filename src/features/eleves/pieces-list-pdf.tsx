// « Liste (PDF) » of the administrative file: the documents to hand in, for the office to print or
// give. Server only.

import { Document, Page, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { formatDateShort } from "@/lib/format";
import { DANGER, LINE, MUTED, pdfFile, s, SUBTLE, SUCCESS } from "@/lib/pdf-base";
import { isAwaited, PIECE_STATUS_LABELS, PRIORITY_LABELS, type DossierPiece, type PiecePriority, type StudentDossier } from "@/lib/student-dossier";

const PRIORITY_COLORS: Record<PiecePriority, string> = { critique: DANGER, haute: "#b45309", conditionnelle: MUTED };
const COLUMNS = { label: { flex: 1 }, priority: { width: 80 }, status: { width: 80 }, received: { width: 80 } } as const;

function PieceLine({ piece: p }: { piece: DossierPiece }) {
  const asked = p.need === "requis";
  return (
    <View style={[s.line, { paddingVertical: 7 }]} wrap={false}>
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

/** `awaitedOnly`: « À fournir uniquement », without what is being checked or already accepted. */
export async function piecesListPdf(d: StudentDossier, awaitedOnly: boolean, now: Date): Promise<Response> {
  const pieces = awaitedOnly ? d.pieces.filter(isAwaited) : d.pieces;
  const { done, total, undecided } = d.counts.pieces;
  const age = d.age === null ? "âge à renseigner" : `${d.age} ans, ${d.age < 18 ? "mineur" : "majeur"}`;
  const file = await renderToBuffer(
    <Document title="Pièces obligatoires du dossier de permis" language="fr">
      <Page size="A4" style={s.page}>
        <Text style={s.big}>Pièces obligatoires du dossier de permis</Text>
        <Text style={[s.muted, { marginTop: 5 }]}>{d.schoolName.toUpperCase()} · Élève : {d.profile.name} ({age}) · Permis B · {formatDateShort(now.toISOString())}</Text>
        {awaitedOnly && <Text style={[s.bold, { marginTop: 5 }]}>À fournir uniquement</Text>}
        <View style={s.section}>
          <View style={[s.line, { borderBottom: `1pt solid ${LINE}` }]} fixed>
            <Text style={[s.caption, COLUMNS.label]}>Pièce</Text>
            <Text style={[s.caption, COLUMNS.priority]}>Priorité</Text>
            <Text style={[s.caption, COLUMNS.status]}>Statut</Text>
            <Text style={[s.caption, COLUMNS.received]}>Reçu</Text>
          </View>
          {pieces.map((p) => <PieceLine key={p.id} piece={p} />)}
          {pieces.length === 0 && <Text style={[s.muted, { padding: 6 }]}>Aucune pièce n’est attendue.</Text>}
        </View>
        <Text style={s.section}>
          <Text style={s.bold}>{done} / {total} pièces validées. </Text>
          {undecided > 0 && "Certaines pièces restent à déterminer. "}
          {d.portal ? "Les pièces peuvent être déposées dans l’espace élève (photo ou PDF) ou apportées à l’agence." : "Les pièces sont à apporter à l’agence."}
        </Text>
        <Text style={s.pageNumber} fixed render={({ pageNumber, totalPages }) => `Page ${pageNumber} / ${totalPages}`} />
      </Page>
    </Document>,
  );
  return pdfFile(file, `pieces-${d.profile.name}`);
}
