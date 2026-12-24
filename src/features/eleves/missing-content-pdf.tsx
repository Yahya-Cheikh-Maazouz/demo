// The deposits of the demo data have a name and a date but never had a content: their download says so
// rather than pretending. Server only.

import { Document, Page, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { formatDate } from "@/lib/format";
import { pdfFile, s } from "@/lib/pdf-base";
import type { PieceVersion } from "@/lib/types";

export async function missingContentPdf(label: string, version: PieceVersion): Promise<Response> {
  const file = await renderToBuffer(
    <Document title={label} language="fr">
      <Page size="A4" style={s.page}>
        <Text style={s.caption}>Document de démonstration</Text>
        <Text style={s.big}>{label}</Text>
        <View style={[s.section, s.box]}>
          <Text style={s.bold}>{version.fileName}</Text>
          <Text style={[s.muted, { marginTop: 4 }]}>Déposé{version.at ? ` le ${formatDate(version.at)}` : ""} par {version.by}</Text>
        </View>
        <Text style={s.section}>Ce dépôt fait partie des données d&apos;exemple : il n&apos;a pas de contenu d&apos;origine. Tout fichier déposé depuis l&apos;application se télécharge tel qu&apos;il a été envoyé.</Text>
      </Page>
    </Document>,
  );
  return pdfFile(file, version.fileName.replace(/\.\w+$/, ""));
}
