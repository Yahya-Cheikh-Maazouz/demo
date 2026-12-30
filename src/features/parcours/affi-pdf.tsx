// « Télécharger le PDF » of the attestation de fin de formation initiale: a demonstration layout,
// drawn from the kept version only. Server only.

import { Document, Image, Page, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { getSchoolLogo } from "@/lib/api/ecole";
import { formatDate, formatTime } from "@/lib/format";
import type { AffiDocument } from "@/lib/mock/parcours";
import { DANGER, STRONG, pdfFile, pictureOf, s, type Picture } from "@/lib/pdf-base";
import { AFFI_DEMO_MARK, affiLines } from "./training-meta";

function AffiPdf({ document: { affi, subject }, logo }: { document: AffiDocument; logo: Picture | null }) {
  const version = affi.version ?? 1;
  const instructor = `${affi.instructor.firstName} ${affi.instructor.lastName}`;
  return (
    <Document title={`AFFI de démonstration - ${subject.studentName}`} author={subject.school.name} language="fr">
      <Page size="A4" style={s.page}>
        <Text style={{ border: `1pt solid ${DANGER}`, borderRadius: 6, padding: 6, textAlign: "center", fontWeight: 700, color: DANGER }}>{AFFI_DEMO_MARK}</Text>
        <View style={[s.row, s.section, { justifyContent: "space-between", gap: 16 }]}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 18, fontWeight: 700 }}>Attestation de fin de formation initiale</Text>
            <Text style={[s.muted, { marginTop: 4 }]}>Version {version}, générée le {formatDate(affi.validatedAt)} à {formatTime(affi.validatedAt)}</Text>
          </View>
          {logo ? (
            // eslint-disable-next-line jsx-a11y/alt-text -- a PDF image has no alt, the school's name is below
            <Image src={logo} style={{ maxWidth: 90, height: 44, objectFit: "contain" }} />
          ) : null}
        </View>
        <View style={s.section}>
          {affiLines(subject, affi.prerequisites).map(([label, value]) => (
            <View key={label} style={s.line} wrap={false}>
              <Text style={[s.muted, { width: 170 }]}>{label}</Text>
              <Text style={[s.bold, { flex: 1 }]}>{value}</Text>
            </View>
          ))}
        </View>
        <Text style={s.section}>Je certifie que {subject.studentName} a terminé sa formation initiale. Cette attestation ne remplace pas le rendez-vous préalable avec un accompagnateur.</Text>
        <View style={[s.section, s.box, { width: 260, borderColor: STRONG }]} wrap={false}>
          <Text style={s.caption}>Enseignant</Text>
          <Text style={s.bold}>{instructor}</Text>
          {affi.signatureDataUrl.startsWith("data:image/png") ? (
            // eslint-disable-next-line jsx-a11y/alt-text -- a PDF image has no alt, the name is above it
            <Image src={affi.signatureDataUrl} style={{ width: 150, height: 50, objectFit: "contain", marginTop: 6 }} />
          ) : (
            // The demo data's signature is an SVG drawing, which a PDF image cannot take.
            <Text style={s.small}>Signature des données de démonstration</Text>
          )}
        </View>
        <Text style={s.pageNumber} fixed render={({ pageNumber, totalPages }) => `${AFFI_DEMO_MARK} · ${subject.studentName} · version ${version} · page ${pageNumber} / ${totalPages}`} />
      </Page>
    </Document>
  );
}

/** `?version=2`; null without it (the current one), NaN when it is not a number (nothing is found). */
export const versionOf = (request: Request) => {
  const value = new URL(request.url).searchParams.get("version");
  return value === null ? null : Number(value);
};

/** Null (404): no such version, or another student's attestation. */
export async function affiResponse(found: AffiDocument | null): Promise<Response> {
  if (!found) return new Response("Attestation introuvable.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" } });
  const file = await renderToBuffer(<AffiPdf document={found} logo={pictureOf(await getSchoolLogo())} />);
  return pdfFile(file, `AFFI-demonstration-${found.subject.studentName}-v${found.affi.version ?? 1}`);
}
