// « Télécharger » of a training contract or of one amendment: a file with the content and the order
// of ContractDocument (contract-document.tsx, the same document on screen): change both together.
// Server only.

import { Document, Image, Page, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { Fragment, type ReactNode } from "react";
import { DrawingPdf } from "@/features/eleves/lesson-report-pdf";
import { bilanFileProps, BilanPages } from "@/features/evaluation/bilan-pdf";
import { getSchoolLogo } from "@/lib/api/ecole";
import { buildContractDocument, type ContractDocumentModel, type DocumentAmendment, type DocumentCertification, type DocumentInstalmentRow, type DocumentLineRow, type DocumentRow, type DocumentSignatureColumn, type DocumentTotalRow } from "@/lib/contract-document";
import { DANGER, MUTED, SUCCESS, pdfFile, pictureOf, s, type Picture } from "@/lib/pdf-base";
import { DEMO_DOCUMENT, DEMO_SIGNATURE } from "@/lib/quote-rules";
import type { ContractDetail } from "@/lib/types";
import { contractFileName } from "./meta";

// The colours of the printed page (CONTRACT_PRINT_CSS).
const RULE = "#c9d6d3", HEAD = "#105d55", LABEL = "#eef3f2";
const cell = { paddingVertical: 3, paddingHorizontal: 5 };
const row = { flexDirection: "row" as const, borderBottom: `0.75pt solid ${RULE}` };
const table = { marginTop: 5, borderTop: `0.75pt solid ${RULE}`, borderLeft: `0.75pt solid ${RULE}`, borderRight: `0.75pt solid ${RULE}` };

const Title = ({ children }: { children: ReactNode }) => (
  <Text style={{ marginTop: 11, backgroundColor: HEAD, color: "#ffffff", fontWeight: 700, paddingVertical: 4, paddingHorizontal: 7 }} minPresenceAhead={60}>{children}</Text>
);
const Sub = ({ children }: { children: ReactNode }) => <Text style={{ marginTop: 6, fontWeight: 700 }} minPresenceAhead={40}>{children}</Text>;
const P = ({ children }: { children: ReactNode }) => <Text style={{ marginTop: 4 }}>{children}</Text>;

/** Rows of cells whose widths add up to 100 %. The first row of `rows` is the header when `head`. */
function Table({ widths, rows, head, right = [] }: { widths: number[]; rows: string[][]; head?: boolean; right?: number[] }) {
  return (
    <View style={table}>
      {rows.map((cells, i) => (
        <View key={i} style={[row, head && i === 0 ? { backgroundColor: LABEL } : {}]} wrap={false}>
          {cells.map((text, j) => <Text key={j} style={[cell, { width: `${widths[j]}%`, textAlign: right.includes(j) ? "right" : "left", fontWeight: head && i === 0 ? 700 : 400 }]}>{text}</Text>)}
        </View>
      ))}
    </View>
  );
}

/** Two facts a line, as on screen: the contract holds on two pages. A last one alone takes the whole line. */
const Facts = ({ rows }: { rows: DocumentRow[] }) => (
  <View style={table}>
    {rows.map((_, i) => i % 2 === 1 ? null : (
      <View key={i} style={row} wrap={false}>
        {rows.slice(i, i + 2).map((r, j, pair) => (
          <Fragment key={j}>
            <Text style={[cell, { width: "17%", backgroundColor: LABEL, fontWeight: 700 }]}>{r.label}</Text>
            <Text style={[cell, { width: pair.length === 2 ? "33%" : "83%", fontWeight: r.emphasis ? 700 : 400 }]}>{r.lines.join("\n") || "—"}</Text>
          </Fragment>
        ))}
      </View>
    ))}
  </View>
);

/** Titled cells side by side: summary, boxes of article 2, signatures. */
const Cells = ({ items }: { items: Array<{ title: string; body: ReactNode }> }) => (
  <View style={[table, row]} wrap={false}>
    {items.map(({ title, body }, i) => (
      <View key={title} style={{ flex: 1, borderLeft: i > 0 ? `0.75pt solid ${RULE}` : undefined }}>
        <Text style={[cell, { backgroundColor: LABEL, fontWeight: 700, fontSize: 8 }]}>{title}</Text>
        <View style={cell}>{body}</View>
      </View>
    ))}
  </View>
);

const Lines = ({ rows }: { rows: DocumentLineRow[] }) => (
  <Table head widths={[11, 41, 13, 13, 8, 14]} right={[3, 4, 5]} rows={[["Code", "Désignation des prestations", "Qté", "Prix unit. HT", "TVA", "Total TTC"], ...rows.map((r) => [r.code, r.label, r.quantity, r.unitPriceHt, r.vatRate, r.totalTtc])]} />
);
const Totals = ({ rows }: { rows: DocumentTotalRow[] }) => rows.length === 0 ? null : (
  <View style={[table, { width: "45%", marginLeft: "auto" }]} wrap={false}>
    {rows.map((r) => (
      <View key={r.label} style={[row, { justifyContent: "space-between", backgroundColor: r.emphasis ? LABEL : undefined }]}>
        <Text style={[cell, { fontWeight: r.emphasis ? 700 : 400 }]}>{r.label}</Text><Text style={[cell, s.bold]}>{r.value}</Text>
      </View>
    ))}
  </View>
);
const Schedule = ({ rows }: { rows: DocumentInstalmentRow[] }) => rows.length === 0 ? <P>Échéancier à définir.</P> : (
  <Table head widths={[11, 17, 17, 55]} rows={[["Échéance", "Statut", "Montant", "Date / mode"], ...rows.map((r) => [r.instalment, r.status, r.amount, r.lines.join("\n")])]} />
);

const Signatures = ({ columns }: { columns: DocumentSignatureColumn[] }) => (
  <Cells items={columns.map((c) => ({
    title: c.heading,
    body: <>
      <Text style={s.bold}>{c.name || "À renseigner"}</Text>
      {c.lines.map((line) => <Text key={line} style={s.small}>{line}</Text>)}
      {c.mention ? <Text style={{ fontSize: 8, marginTop: 3 }}>{c.mention}</Text> : null}
      {c.drawing ? <DrawingPdf drawing={c.drawing} /> : <Text style={{ color: MUTED, marginTop: 14, marginBottom: 14 }}>En attente de signature</Text>}
      {c.signedAt ? <Text style={[s.small, { marginTop: 3 }]}>{c.signedAt}</Text> : null}
    </>,
  }))} />
);

const Seal = ({ seal, reference }: { seal: DocumentCertification | null; reference: string }) => (
  <View style={{ marginTop: 8, border: `0.75pt solid ${RULE}`, padding: 6 }} wrap={false}>
    <Text style={s.bold}>{seal?.title ?? `Certification numérique et scellement d'intégrité — ${reference}`}</Text>
    {seal ? <>
      <Text style={{ marginTop: 3 }}>Empreinte SHA-256 :</Text>
      <Text style={{ fontSize: 8 }}>{seal.sha256.slice(0, 32)}{"\n"}{seal.sha256.slice(32)}</Text>
      <Text style={[s.small, { marginTop: 3 }]}>{seal.device}</Text>
      <Text style={s.small}>{seal.sealedAt}</Text>
      <Text style={{ fontSize: 8, fontWeight: 700, color: seal.verified ? SUCCESS : DANGER }}>{seal.verification}</Text>
      <Text style={s.small}>{DEMO_SIGNATURE}</Text>
    </> : <Text style={[s.small, { marginTop: 3 }]}>Le document sera scellé à la dernière signature.</Text>}
  </View>
);

const Watermark = ({ text }: { text: string }) => (
  <View fixed style={{ position: "absolute", top: 340, left: 0, right: 0, alignItems: "center" }}>
    <Text style={{ fontSize: 88, fontWeight: 700, color: "#11211e", opacity: 0.07, transform: "rotate(-28deg)" }}>{text.toUpperCase()}</Text>
  </View>
);

const Numbers = ({ title }: { title: string }) => <Text style={s.pageNumber} fixed render={({ pageNumber, totalPages }) => `${DEMO_DOCUMENT} · ${title} · page ${pageNumber} / ${totalPages}`} />;

function ContractPages({ model: m, watermark, logo }: { model: ContractDocumentModel; watermark: string | null; logo: Picture | null }) {
  return (
    <Page size="A4" style={[s.page, { fontSize: 8, paddingTop: 28, paddingBottom: 40 }]}>
      {watermark ? <Watermark text={watermark} /> : null}
      <View style={{ borderBottom: `1.5pt solid ${HEAD}`, paddingBottom: 5 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
          <View style={{ flex: 1 }}>
            {logo ? (
              // eslint-disable-next-line jsx-a11y/alt-text -- a PDF image has no alt, the school's name is below it
              <Image src={logo} style={{ height: 40, maxWidth: 150, objectFit: "contain", objectPosition: "left", alignSelf: "flex-start", marginBottom: 5 }} />
            ) : null}
            <Text style={s.small}>{m.legalHeader.toUpperCase()}</Text>
            <Text style={{ fontSize: 15, fontWeight: 700, marginTop: 3 }}>{m.title.toUpperCase()}</Text>
            <View style={{ marginTop: 4 }}>{m.schoolLines.map((line) => <Text key={line} style={s.small}>{line}</Text>)}</View>
          </View>
          <View style={{ width: 170, border: `1pt solid ${HEAD}`, borderRadius: 5, paddingVertical: 5, paddingHorizontal: 7 }}>
            {[["Réf. contrat", m.summary.reference], ["Statut", m.summary.status], ["Validité", m.summary.validity.join(" · ")]].map(([label, value]) => (
              <Text key={label} style={{ fontSize: 8 }}><Text style={s.bold}>{label} : </Text>{value}</Text>
            ))}
          </View>
        </View>
        <Text style={[s.bold, { marginTop: 4 }]}>{m.subtitle}</Text>
      </View>

      <Title>{m.article1.title}</Title>
      <Sub>{m.article1.school.title}</Sub>
      <Facts rows={m.article1.school.rows} />
      <Sub>{m.article1.candidate.title}</Sub>
      <Facts rows={m.article1.candidate.rows} />

      <Title>{m.article2.title}</Title>
      <P>{m.article2.paragraph}</P>
      <Cells items={m.article2.boxes.map((box) => ({ title: box.title, body: <Text>{box.lines.join("\n")}</Text> }))} />
      <P>{m.article2.forecast}</P>

      <Title>{m.article3.title}</Title>
      {m.article3.rows.length > 0 ? <Lines rows={m.article3.rows} /> : <P>Formule à choisir.</P>}
      {m.article3.unitPrices ? <P>{m.article3.unitPrices}</P> : null}
      <Totals rows={m.article3.totals} />

      <Title>{m.article4.title}</Title>
      <Schedule rows={m.article4.rows} />
      <Text style={[s.small, { marginTop: 3 }]}>{m.article4.note}</Text>

      <Title>{m.article5.title}</Title>
      <Sub>{m.article5.cancellation.title}</Sub>
      <P>{m.article5.cancellation.text}</P>
      <Sub>{m.article5.validity.title}</Sub>
      <P>{m.article5.validity.text}</P>

      <Title>{m.article6.title}</Title>
      <P>{m.article6.text}</P>
      {m.specialConditions ? <><Title>{m.specialConditions.title}</Title><P>{m.specialConditions.text}</P></> : null}

      <Title>{m.signatures.title}</Title>
      <Signatures columns={m.signatures.columns} />
      <Seal seal={m.certification} reference={m.summary.reference} />
      <Numbers title={`Contrat ${m.summary.reference}`} />
    </Page>
  );
}

function AmendmentPage({ amendment: a, contract }: { amendment: DocumentAmendment; contract: string }) {
  return (
    <Page size="A4" style={s.page}>
      <Title>{a.title}</Title>
      <Facts rows={[{ label: "Référence", lines: [a.reference], emphasis: true }, { label: "Statut", lines: [a.status] }, { label: "Objet", lines: [a.reason, `Avenant au contrat ${contract}, dont les autres clauses restent inchangées.`] }]} />
      {a.rows.length > 0 ? <><Lines rows={a.rows} /><Totals rows={a.totals} /></> : null}
      {a.schedule.length > 0 ? <><Sub>{a.scheduleTitle}</Sub><Schedule rows={a.schedule} /></> : null}
      <Sub>Signatures</Sub>
      <Signatures columns={a.signatures} />
      <Seal seal={a.certification} reference={a.reference} />
      <Numbers title={`Avenant ${a.reference}`} />
    </Page>
  );
}

/** The contract alone, its annex (`annex`) or one amendment (by reference). Null: no such annex, or an amendment with no document yet. */
export async function contractPdfResponse(detail: ContractDetail, amendmentReference: string | null, annex = false): Promise<Response | null> {
  const model = buildContractDocument(detail.contract, detail.now);
  const { reference } = model.summary;
  if (amendmentReference) {
    const amendment = model.amendments.find((a) => a.reference === amendmentReference);
    if (!amendment) return null;
    return pdfFile(await renderToBuffer(<Document title={amendment.title} author={model.summary.establishment[0]} language="fr"><AmendmentPage amendment={amendment} contract={reference} /></Document>), `Avenant ${amendment.reference}`);
  }
  if (annex) {
    if (!model.annex) return null;
    const sheet = await bilanFileProps(model.annex.sheet);
    return pdfFile(await renderToBuffer(<Document title={`${contractFileName(reference)} - annexe`} author={model.summary.establishment[0]} language="fr"><BilanPages {...sheet} /></Document>), `${contractFileName(reference)} - annexe évaluation`);
  }
  const logo = await getSchoolLogo();
  const file = await renderToBuffer(
    <Document title={contractFileName(reference)} author={model.summary.establishment[0]} language="fr">
      <ContractPages model={model} watermark={model.watermark} logo={pictureOf(logo)} />
    </Document>,
  );
  return pdfFile(file, contractFileName(reference));
}
