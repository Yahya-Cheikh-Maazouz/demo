// « Télécharger en PDF » for a quote: the printable billing view, in the same order. Server only.

import { Document, Image, Page, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { DrawingPdf } from "@/features/eleves/lesson-report-pdf";
import { getSchoolLogo } from "@/lib/api/ecole";
import { formatVatRate, QUOTE_LICENCE_LABELS, toEuros } from "@/lib/billing-amounts";
import { CONTRACT_PAYMENT_METHOD_LABELS, EVALUATION_SUPPORT_LABELS, SPLIT_LABELS } from "@/lib/contract-rules";
import { formatCurrency, formatDate, formatDateShort, formatHours, formatTime, formatUtc } from "@/lib/format";
import { EVALUATOR_ROLE_LABELS } from "@/lib/paper-evaluation";
import { DEMO_DOCUMENT, fundingNames, hasQualiopi, isDay, QUOTE_SIGNER_LABELS, signatureProof } from "@/lib/quote-rules";
import { DANGER, INK, LINE, MUTED, STRONG, SUBTLE, SUCCESS, pdfFile, pictureOf, s, softOf, type Picture } from "@/lib/pdf-base";
import { getTenant, safeBrandColor } from "@/lib/tenant";
import type { ClientBillingDocument, QuoteDetails, QuoteSigner } from "@/lib/types";
import { KIND_LABEL, legalFooter, statusMetaOf } from "./meta";
import { sealWord } from "./quote-parts";

const DEFAULT_BRAND = "#0f766e";
const quantity = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const shortDay = (day: string) => (isDay(day) ? formatDateShort(`${day}T12:00:00Z`) : "date à renseigner");
const amount = (cents: number) => formatCurrency(toEuros(cents));
const border = `0.65pt solid ${LINE}`;
const cell = { paddingVertical: 2, paddingHorizontal: 3 };

function Header({ doc, name, initials, brand, logo }: { doc: ClientBillingDocument; name: string; initials: string; brand: string; logo: Picture | null }) {
  const issuer = doc.issuer;
  return (
    <View style={{ borderBottom: `1.25pt solid ${brand}`, paddingBottom: 5 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flex: 1 }}>
          {logo ? (
            // eslint-disable-next-line jsx-a11y/alt-text -- the school's name is beside the logo
            <Image src={logo} style={{ width: 42, height: 38, objectFit: "contain" }} />
          ) : (
            <View style={{ width: 38, height: 38, backgroundColor: brand, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: "#ffffff", fontWeight: 700, fontSize: 11 }}>{initials}</Text>
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={{ color: brand, fontSize: 13, fontWeight: 700 }}>{name}</Text>
            {issuer.legalName !== name ? <Text style={s.small}>{issuer.legalName}</Text> : null}
          </View>
        </View>
        <View style={{ width: 230, alignItems: "flex-end" }}>
          <Text style={[s.small, s.bold]}>{issuer.legalName}</Text>
          <Text style={[s.small, { textAlign: "right" }]}>{issuer.address.line1}, {issuer.address.postalCode} {issuer.address.city}</Text>
          <Text style={[s.small, { textAlign: "right" }]}>Tél. : {issuer.phone} · {issuer.email}</Text>
          <Text style={[s.small, s.bold]}>Agrément préfectoral : {issuer.approvalNumber}</Text>
        </View>
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginTop: 5 }}>
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 7 }}>
          <Text style={{ color: brand, fontSize: 17, fontWeight: 700 }}>{KIND_LABEL[doc.kind].toUpperCase()}</Text>
          <Text style={{ fontSize: 8, fontWeight: 700, color: doc.status === "refuse" ? DANGER : brand }}>{statusMetaOf(doc).label}</Text>
        </View>
        <Text style={{ fontSize: 9, fontWeight: 700 }}>N° {doc.number}</Text>
      </View>
      <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 13, marginTop: 2 }}>
        <Text style={s.small}><Text style={s.bold}>Émis le : </Text>{formatDateShort(doc.issuedAt)}</Text>
        {doc.validUntil ? <Text style={s.small}><Text style={s.bold}>Valable jusqu’au : </Text>{formatDateShort(doc.validUntil)}{doc.validityDays === null ? "" : ` (${doc.validityDays} jours)`}</Text> : null}
      </View>
    </View>
  );
}

function ClientBox({ doc, brand }: { doc: ClientBillingDocument; brand: string }) {
  return (
    <View style={{ flex: 1, border: border, borderRadius: 5, padding: 6 }} wrap={false}>
      <Text style={[s.caption, { color: brand, marginBottom: 2 }]}>Élève / bénéficiaire</Text>
      <Text style={{ fontSize: 9, fontWeight: 700 }}>{doc.client.name}</Text>
      {doc.client.licence ? <Text style={s.small}>Permis envisagé : {QUOTE_LICENCE_LABELS[doc.client.licence]}</Text> : null}
      {doc.client.birthDate ? <Text style={s.small}>Date de naissance : {formatDateShort(`${doc.client.birthDate}T12:00:00Z`)}</Text> : null}
      {doc.client.address.split("\n").map((line, i) => <Text key={i} style={s.small}>{line}</Text>)}
      {doc.client.email ? <Text style={s.small}>{doc.client.email}</Text> : null}
      {doc.client.phone ? <Text style={s.small}>{doc.client.phone}</Text> : null}
      {doc.quote ? <Text style={s.small}>NEPH : {doc.quote.neph ?? "Dossier ANTS à faire"}</Text> : null}
    </View>
  );
}

function TrainingBox({ doc, quote, brand }: { doc: ClientBillingDocument; quote: QuoteDetails; brand: string }) {
  const e = quote.evaluation;
  const funding = [...fundingNames(quote), doc.cpfValidated && `validé le ${formatDateShort(doc.cpfValidated.at)}`].filter(Boolean).join(" · ");
  return (
    <View style={{ flex: 1, border: border, borderRadius: 5, padding: 6 }} wrap={false}>
      <Text style={[s.caption, { color: brand, marginBottom: 2 }]}>Évaluation préalable</Text>
      <Text style={{ fontSize: 9, fontWeight: 700 }}>{e ? `${formatHours(e.hours)} ${e.estimated ? "estimées" : "retenues"}` : "Heures à évaluer"}</Text>
      {e ? <Text style={s.small}>{[`Réalisée le ${shortDay(e.date)}${e.evaluator ? ` par ${e.evaluator}${e.role ? ` (${EVALUATOR_ROLE_LABELS[e.role].toLowerCase()})` : ""}` : ""}`, e.source === "papier" ? "report d'une fiche papier" : null, e.support && EVALUATION_SUPPORT_LABELS[e.support].toLowerCase()].filter(Boolean).join(", ")}</Text> : null}
      <Text style={s.small}>Financement : <Text style={s.bold}>{funding}</Text></Text>
      {quote.company ? <Text style={s.small}>{[quote.company.siret && `SIRET ${quote.company.siret}`, quote.company.address, quote.company.contact && `représentée par ${quote.company.contact}`].filter(Boolean).join(", ")}</Text> : null}
      {quote.companion ? <Text style={s.small}>Accompagnateur : <Text style={s.bold}>{quote.companion}</Text></Text> : null}
    </View>
  );
}

function Lines({ doc, brand }: { doc: ClientBillingDocument; brand: string }) {
  const widths = [40, 7, 14, 14, 12, 13];
  const header = ["Désignation", "Qté", "PU HT", "Total HT", "TVA", "Total TTC"];
  return (
    <View style={{ marginTop: 5, borderTop: `0.8pt solid ${STRONG}`, borderLeft: border, borderRight: border }}>
      <View fixed style={{ flexDirection: "row", backgroundColor: brand, borderBottom: `0.8pt solid ${brand}` }}>
        {header.map((label, i) => <Text key={label} style={[cell, { width: `${widths[i]}%`, color: "#ffffff", fontSize: 8, fontWeight: 700, textAlign: i ? "right" : "left" }]}>{label}</Text>)}
      </View>
      {doc.lines.map((line, i) => (
        <View key={i} style={{ flexDirection: "row", borderBottom: border, alignItems: "flex-start" }} wrap={false}>
          <Text style={[cell, { width: "40%", fontSize: 8 }]}>{line.label}{line.added ? <Text style={{ color: SUBTLE, fontSize: 8 }}> supplément</Text> : null}</Text>
          <Text style={[cell, { width: "7%", fontSize: 8, textAlign: "right" }]}>{quantity.format(line.quantity)}</Text>
          <Text style={[cell, { width: "14%", fontSize: 8, textAlign: "right" }]}>{amount(line.unitPriceHt)}</Text>
          <Text style={[cell, { width: "14%", fontSize: 8, textAlign: "right" }]}>{amount(line.totalHt)}</Text>
          <Text style={[cell, { width: "12%", fontSize: 8, textAlign: "right" }]}>{amount(line.vat)} <Text style={{ color: SUBTLE, fontSize: 8 }}>{formatVatRate(line.vatRate)}</Text></Text>
          <Text style={[cell, { width: "13%", fontSize: 8, textAlign: "right", fontWeight: 700 }]}>{line.offered ? "Offert" : amount(line.totalTtc)}</Text>
        </View>
      ))}
      <View style={{ flexDirection: "row", borderBottom: `1pt solid ${STRONG}`, backgroundColor: softOf(brand) }} wrap={false}>
        <Text style={[cell, { width: "61%", fontSize: 8, fontWeight: 700 }]}>Total</Text>
        <Text style={[cell, { width: "14%", fontSize: 8, fontWeight: 700, textAlign: "right" }]}>{amount(doc.totals.totalHt)}</Text>
        <Text style={[cell, { width: "12%", fontSize: 8, fontWeight: 700, textAlign: "right" }]}>{amount(doc.totals.vat)}</Text>
        <Text style={[cell, { width: "13%", fontSize: 8, fontWeight: 700, textAlign: "right" }]}>{amount(doc.totals.totalTtc)}</Text>
      </View>
    </View>
  );
}

function Totals({ doc, brand }: { doc: ClientBillingDocument; brand: string }) {
  const { totals } = doc;
  const multipleRates = totals.vatByRate.length > 1;
  const rows: Array<[string, string, boolean]> = [["Total HT", amount(totals.totalHt), false]];
  if (totals.vatByRate.length === 0) rows.push(["TVA", amount(0), false]);
  else totals.vatByRate.forEach((v) => rows.push([`TVA ${formatVatRate(v.rate)}${multipleRates ? ` sur ${amount(v.base)}` : ""}`, amount(v.vat), false]));
  if (multipleRates) rows.push(["Total TVA", amount(totals.vat), false]);
  rows.push(["Total TTC", amount(totals.totalTtc), true]);
  return (
    <View style={{ width: "42%", marginLeft: "auto", border: border, borderRadius: 5 }} wrap={false}>
      {rows.map(([label, value, emphasis]) => (
        <View key={label} style={{ flexDirection: "row", justifyContent: "space-between", borderBottom: border, backgroundColor: emphasis ? softOf(brand) : undefined, paddingVertical: 2, paddingHorizontal: 5 }} wrap={false}>
          <Text style={{ fontSize: emphasis ? 9 : 7.8, fontWeight: emphasis ? 700 : 400, color: emphasis ? INK : MUTED, flex: 1 }}>{label}</Text>
          <Text style={{ fontSize: emphasis ? 9 : 7.8, fontWeight: 700, textAlign: "right" }}>{value}</Text>
        </View>
      ))}
    </View>
  );
}

function Schedule({ quote }: { quote: QuoteDetails }) {
  const { split, method, instalments } = quote.payment;
  return (
    <View>
      <Text style={{ fontSize: 8, fontWeight: 700 }}>Échéancier prévu : {SPLIT_LABELS[split]}{method && `, ${CONTRACT_PAYMENT_METHOD_LABELS[method].toLowerCase()}`}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 1 }}>
        {instalments.map((item, i) => (
          <View key={i} style={{ width: "50%", flexDirection: "row", justifyContent: "space-between", borderBottom: border, paddingVertical: 1, paddingRight: 7 }} wrap={false}>
            <Text style={s.small}>{shortDay(item.dueDate)}</Text><Text style={[s.small, s.bold]}>{amount(item.amount)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function TotalsAndDetails({ doc, brand }: { doc: ClientBillingDocument; brand: string }) {
  const exempt = doc.totals.vat === 0 && !doc.issuer.vatNumber;
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12, marginTop: 5 }}>
      <View style={{ flex: 1, gap: 3 }}>
        {doc.quote ? <Schedule quote={doc.quote} /> : null}
        {doc.quote?.remoteSale ? <Text style={s.small}>Vente à distance : le mode de conclusion et la rétractation sont précisés au contrat.</Text> : null}
        {doc.note ? <Text style={s.small}>{doc.note}</Text> : null}
        {exempt ? <Text style={s.small}>TVA non applicable, article 293 B du Code général des impôts.</Text> : null}
      </View>
      <Totals doc={doc} brand={brand} />
    </View>
  );
}

function RealisticCost({ doc, brand }: { doc: ClientBillingDocument; brand: string }) {
  const extras = doc.quote?.extras;
  if (!extras?.length) return null;
  const rows = [{ label: "Ce devis", amount: doc.totals.totalTtc }, ...extras];
  const priced = extras.every((item) => item.amount !== null);
  return (
    <View style={{ marginTop: 5, padding: 5, backgroundColor: softOf(brand), borderRadius: 4 }} wrap={false}>
      <Text style={{ fontSize: 8, fontWeight: 700 }}>Le coût total réaliste</Text>
      {rows.map((item) => <View key={item.label} style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 1 }}><Text style={{ fontSize: 7.5, flex: 1 }}>{item.label}</Text><Text style={{ fontSize: 7.5, fontWeight: 700 }}>{item.amount === null ? "tarif à préciser" : amount(item.amount)}</Text></View>)}
      {priced ? <View style={{ flexDirection: "row", justifyContent: "space-between", borderTop: border, marginTop: 2, paddingTop: 2 }}><Text style={{ fontSize: 7.5, fontWeight: 700 }}>Total estimé</Text><Text style={{ fontSize: 7.5, fontWeight: 700 }}>{amount(rows.reduce((sum, item) => sum + (item.amount ?? 0), 0))}</Text></View> : null}
      <Text style={[s.small, { marginTop: 2 }]}>Estimation donnée pour information. Seul le total de ce devis vous engage.</Text>
    </View>
  );
}

function Acceptance({ doc, brand }: { doc: ClientBillingDocument; brand: string }) {
  const declared = doc.signature?.method === "agence";
  const signers: QuoteSigner[] = doc.signers ?? [{ role: "eleve", name: doc.signature?.signedBy ?? doc.client.name, phone: null, signature: doc.signature }];
  return (
    <View style={{ marginTop: 6, border: `0.75pt solid ${STRONG}`, borderRadius: 5, padding: 6 }}>
      <Text style={{ fontSize: 9, fontWeight: 700, color: brand }}>Lu et approuvé, bon pour accord</Text>
      {doc.refusal ? <Text style={{ marginTop: 2, color: DANGER, fontSize: 7.8, fontWeight: 700 }}>Refusé le {formatDate(doc.refusal.at)}{doc.refusal.reason ? `. Motif : ${doc.refusal.reason}` : ""}</Text> : null}
      {declared ? (
        <Text style={{ marginTop: 3, fontSize: 7.8 }}><Text style={{ fontWeight: 700 }}>Déclaré signé sur papier le {formatDate(doc.signature!.signedAt)} par {doc.signature!.signedBy}</Text>{doc.signature!.declaredBy ? `, enregistré par ${doc.signature!.declaredBy}` : ""}. Ce n&apos;est pas une signature électronique : l’original papier fait foi.</Text>
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 8, rowGap: 4, marginTop: 3 }}>
          {signers.map((signer) => (
            <View key={signer.role} style={{ width: signers.length > 2 ? "32%" : signers.length > 1 ? "49%" : "100%", border: border, borderRadius: 3, padding: 4 }} wrap={false}>
              <Text style={{ fontSize: 8, fontWeight: 700 }}><Text style={{ color: MUTED, fontWeight: 400 }}>{QUOTE_SIGNER_LABELS[signer.role]} : </Text>{signer.name}</Text>
              {signer.signature ? <>
                {signer.signature.drawing ? <DrawingPdf drawing={signer.signature.drawing} /> : null}
                <Text style={{ fontSize: 7.5, color: SUCCESS, marginTop: 2 }}>{signatureProof(signer.signature)}</Text>
              </> : <>
                <Text style={{ fontSize: 7.5, color: MUTED, marginTop: 2 }}>Date et signature, « Lu et approuvé, bon pour accord » :</Text>
                <View style={{ borderBottom: `0.7pt dotted ${STRONG}`, marginTop: 13, marginBottom: 2 }} />
              </>}
            </View>
          ))}
        </View>
      )}
      {doc.seal ? <View style={{ borderTop: border, marginTop: 4, paddingTop: 3 }} wrap={false}>
        <Text style={{ fontSize: 7.5, color: doc.seal.verified ? MUTED : DANGER }}>{sealWord(doc)} le {formatDate(doc.seal.sealedAt)} à {formatTime(doc.seal.sealedAt)} (Paris), {formatUtc(doc.seal.sealedAt)}. {doc.seal.verified ? "Le contenu est identique à celui qui a été signé." : "Le contenu ne correspond plus à celui qui a été signé."}</Text>
        <Text style={{ fontSize: 7, marginTop: 1 }}>SHA-256 {doc.seal.sha256}</Text>
      </View> : null}
    </View>
  );
}

function Footer({ doc, brand }: { doc: ClientBillingDocument; brand: string }) {
  const certifications = doc.quote && !doc.quote.qualiopi ? doc.issuer.certifications.filter((item) => !hasQualiopi({ certifications: [item] })) : doc.issuer.certifications;
  return (
    <View style={{ marginTop: 6, paddingTop: 4, borderTop: `0.7pt solid ${LINE}`, alignItems: "center" }}>
      {certifications.length ? <Text style={{ fontSize: 7.5, color: brand, fontWeight: 700, textAlign: "center" }}>{certifications.map((item) => item.label).join(" · ")}</Text> : null}
      {doc.quote?.mentions?.map((line, i) => <Text key={i} style={{ fontSize: 7, color: MUTED, textAlign: "center", marginTop: 1 }}>{line}</Text>)}
      {doc.issuer.footerText ? <Text style={{ fontSize: 7, color: MUTED, textAlign: "center", marginTop: 1 }}>{doc.issuer.footerText}</Text> : null}
      {legalFooter(doc.issuer).map((line, i) => <Text key={i} style={{ fontSize: 7, color: SUBTLE, textAlign: "center", marginTop: 1 }}>{line}</Text>)}
      <Text style={{ fontSize: 7, color: SUBTLE, textAlign: "center", marginTop: 1 }}>{doc.issuer.email} · {doc.issuer.phone}</Text>
    </View>
  );
}

function QuotePage({ doc, name, initials, brand, logo }: { doc: ClientBillingDocument; name: string; initials: string; brand: string; logo: Picture | null }) {
  return (
    <Page size="A4" style={[s.page, { paddingHorizontal: 28, paddingTop: 20, paddingBottom: 36, fontSize: 8 }]}>
      <Header doc={doc} name={name} initials={initials} brand={brand} logo={logo} />
      <View style={{ flexDirection: "row", gap: 7, marginTop: 5 }} wrap={false}>
        <ClientBox doc={doc} brand={brand} />
        {doc.quote ? <TrainingBox doc={doc} quote={doc.quote} brand={brand} /> : null}
      </View>
      <Text style={{ marginTop: 6, fontSize: 11, fontWeight: 700 }}>{doc.title}</Text>
      <Lines doc={doc} brand={brand} />
      <TotalsAndDetails doc={doc} brand={brand} />
      <RealisticCost doc={doc} brand={brand} />
      <Acceptance doc={doc} brand={brand} />
      <Footer doc={doc} brand={brand} />
      <Text style={s.pageNumber} fixed render={({ pageNumber, totalPages }) => `${DEMO_DOCUMENT} · Page ${pageNumber} / ${totalPages}`} />
    </Page>
  );
}

export async function quotePdf(doc: ClientBillingDocument): Promise<Response> {
  const [tenant, logo] = await Promise.all([getTenant(), getSchoolLogo()]);
  const name = doc.school?.name ?? tenant?.name ?? doc.issuer.legalName;
  const initials = doc.school?.initials ?? tenant?.logoInitials ?? "";
  const brand = (tenant && safeBrandColor(tenant.brandColor)) ?? DEFAULT_BRAND;
  const file = await renderToBuffer(
    <Document title={`${KIND_LABEL[doc.kind]} ${doc.number}`} author={name} language="fr">
      <QuotePage doc={doc} name={name} initials={initials} brand={brand} logo={pictureOf(logo)} />
    </Document>,
  );
  return pdfFile(file, `Devis-${doc.number}`);
}
