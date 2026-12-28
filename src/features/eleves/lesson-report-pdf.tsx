// « Télécharger le bilan »: the lesson report signed twice, as a file. Server only.

import { Circle, Document, Ellipse, G, Image, Line, Page, Path, Polygon, Polyline, Rect, Svg, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { Children, cloneElement, Fragment, isValidElement, type ElementType, type ReactElement, type ReactNode } from "react";
import { legalFooter } from "@/features/administratif/devis/meta";
import { SCHEMA_VIEWBOX, SchemaBackground } from "@/features/schemas/schema-backgrounds";
import { SchemaStrokes } from "@/features/schemas/schema-preview";
import { getSchoolLogo } from "@/lib/api/ecole";
import type { LessonReportDocument } from "@/lib/api/lecons";
import { formatDate, formatDuration, formatTime } from "@/lib/format";
import { appreciationOf, type LessonSignature } from "@/lib/lesson-file";
import { DANGER, INFO, INK, LINE, MUTED, STRONG, SUBTLE, SUCCESS, pdfFile, pictureOf, s, softOf, type Picture } from "@/lib/pdf-base";
import { getTenant, safeBrandColor } from "@/lib/tenant";
import type { FieldSignature } from "@/lib/types";

const WARNING = "#b45309";
const stamp = (iso: string) => `${formatDate(iso)} à ${formatTime(iso)}`;
const SOURCES: Record<LessonSignature["source"], string> = { tablette: "sur la tablette du moniteur", espace: "depuis son espace", emargement: "à l'émargement" };
const TONES = { success: SUCCESS, warning: WARNING, danger: DANGER };

const SVG_TAGS: Record<string, ElementType> = { g: G, rect: Rect, circle: Circle, ellipse: Ellipse, line: Line, path: Path, polyline: Polyline, polygon: Polygon };

/** The drawings of the screens (hook-free functions and SVG tags) as react-pdf elements, the colours of globals.css in clear. */
function toPdf(node: ReactNode, colors: Record<string, string>): ReactNode {
  if (Array.isArray(node)) return Children.toArray(node).map((child, i) => { const drawn = toPdf(child, colors); return isValidElement(drawn) ? cloneElement(drawn, { key: i }) : null; });
  if (!isValidElement<{ children?: ReactNode }>(node)) return null;
  const { type, props } = node as ReactElement<{ children?: ReactNode }>;
  if (typeof type === "function") return toPdf((type as (p: unknown) => ReactNode)(props), colors);
  const { children, ...rest } = props;
  if ((type as unknown) === Fragment) return <G>{toPdf(children, colors)}</G>;
  const Tag = SVG_TAGS[type] as ElementType | undefined;
  if (!Tag) return null;
  const attributes = Object.fromEntries(Object.entries(rest).filter(([key]) => !key.startsWith("aria-")).map(([key, value]) => [key, typeof value === "string" ? value.replace(/var\(--color-([\w-]+)\)/g, (_, name: string) => colors[name] ?? INK) : value]));
  return <Tag {...attributes}>{toPdf(children, colors)}</Tag>;
}

/** A handwritten signature, as drawn. */
export function DrawingPdf({ drawing }: { drawing: FieldSignature }) {
  if (drawing.format === "png") {
    // eslint-disable-next-line jsx-a11y/alt-text -- a PDF image has no alt, the name is above it
    return <Image src={drawing.dataUrl} style={{ width: 150, height: 50, objectFit: "contain", marginTop: 6 }} />;
  }
  return (
    <Svg viewBox="0 0 300 100" style={{ width: 150, height: 50, marginTop: 6 }}>
      {drawing.strokes.map((stroke, i) => stroke.length === 1
        ? <Circle key={i} cx={stroke[0][0] * 300} cy={stroke[0][1] * 100} r={1.5} fill={INK} />
        : <Polyline key={i} points={stroke.map(([x, y]) => `${x * 300},${y * 100}`).join(" ")} fill="none" stroke={INK} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />)}
    </Svg>
  );
}

function Signature({ who, signature, drawing }: { who: string; signature: LessonSignature; drawing: FieldSignature | null }) {
  return (
    <View style={[s.box, s.half, { borderColor: STRONG }]}>
      <Text style={s.caption}>{who}</Text>
      <Text style={s.bold}>{signature.name}</Text>
      <Text style={{ marginTop: 2, color: SUCCESS }}>Signé le {stamp(signature.at)}, {SOURCES[signature.source]}</Text>
      {drawing ? <DrawingPdf drawing={drawing} /> : null}
    </View>
  );
}

function ReportPdf({ report: { sheet, signatures, school }, schoolName, brand, logo }: { report: LessonReportDocument; schoolName: string; brand: string; logo: Picture | null }) {
  const colors: Record<string, string> = {
    subtle: "#eef3f2", line: LINE, "line-strong": STRONG, surface: "#ffffff", ink: INK, "ink-subtle": SUBTLE, "ink-muted": MUTED,
    brand, "brand-soft": softOf(brand), info: INFO, success: SUCCESS, danger: DANGER, warning: WARNING, gold: "#c9a227",
  };
  const when = `${formatDate(sheet.start)}, de ${formatTime(sheet.start)} à ${formatTime(sheet.end)}`;
  return (
    <Document title={`Bilan de leçon - ${sheet.studentName}`} author={schoolName} language="fr">
      <Page size="A4" style={s.page}>
        <View style={[s.row, { justifyContent: "space-between", gap: 16 }]}>
          <View style={{ flex: 1 }}>
            <Text style={s.caption}>Bilan de leçon</Text>
            <Text style={{ fontSize: 18, fontWeight: 700, marginTop: 2 }}>{sheet.title}</Text>
            <Text style={[s.bold, s.muted, { marginTop: 4 }]}>{when}</Text>
          </View>
          <View style={{ width: 170, textAlign: "right" }}>
            <Text style={[s.bold, { fontSize: 11 }]}>{schoolName}</Text>
            <Text style={s.muted}>{school.address.line1}</Text>
            <Text style={s.muted}>{school.address.postalCode} {school.address.city}</Text>
          </View>
          {logo ? (
            // eslint-disable-next-line jsx-a11y/alt-text -- a PDF image has no alt, the school's name is beside it
            <Image src={logo} style={{ maxWidth: 90, height: 44, objectFit: "contain" }} />
          ) : null}
        </View>

        <View style={[s.section, s.box, s.row, { gap: 16 }]}>
          {([["Élève", sheet.studentName], ["Moniteur", sheet.instructor], ["Durée", formatDuration(sheet.durationHours)], ["Véhicule", sheet.vehicle ?? "Non renseigné"]] as const).map(([label, value]) => (
            <View key={label} style={{ flex: 1 }}><Text style={s.caption}>{label}</Text><Text style={s.bold}>{value}</Text></View>
          ))}
        </View>

        <View style={s.section}>
          <Text style={s.h2}>Compétences travaillées</Text>
          {sheet.skills.length === 0 ? <Text style={[s.muted, { marginTop: 4 }]}>Aucune compétence évaluée pendant cette séance.</Text> : sheet.skills.map((skill, i) => {
            const mark = skill.percent === null ? null : appreciationOf(skill.percent);
            return (
              <View key={i} style={s.line} wrap={false}>
                <Text style={[s.bold, { width: 22, color: brand }]}>{skill.code}</Text>
                <Text style={{ flex: 1 }}>{skill.label}</Text>
                <Text style={[s.bold, { width: 36, textAlign: "right" }]}>{skill.percent === null ? "—" : `${skill.percent} %`}</Text>
                <Text style={[s.bold, { width: 80, textAlign: "right", color: mark ? TONES[mark.tone] : MUTED }]}>{mark?.label ?? "Travaillée"}</Text>
              </View>
            );
          })}
        </View>

        <View style={s.section}>
          <Text style={s.h2}>Bilan du moniteur</Text>
          <Text style={{ marginTop: 4 }}>{sheet.comment || "Aucun commentaire."}</Text>
          {sheet.author ? <Text style={[s.small, { marginTop: 3 }]}>Rédigé par {sheet.author}</Text> : null}
          {sheet.nextGoal ? <Text style={{ marginTop: 6 }}><Text style={s.bold}>Objectif de la prochaine leçon : </Text>{sheet.nextGoal}</Text> : null}
        </View>

        {sheet.schemas.length > 0 ? (
          <View style={s.section}>
            <Text style={s.h2} minPresenceAhead={150}>Schémas pédagogiques</Text>
            <View style={[s.row, { flexWrap: "wrap", gap: 12, marginTop: 6 }]}>
              {sheet.schemas.map((schema) => (
                <View key={schema.id} style={{ width: 250 }} wrap={false}>
                  <Svg viewBox={SCHEMA_VIEWBOX} style={{ width: 250, height: 156.25 }}>
                    {toPdf(<SchemaBackground templateId={schema.templateId} />, colors)}
                    {toPdf(<SchemaStrokes strokes={schema.strokes} />, colors)}
                  </Svg>
                  <Text style={[s.bold, { marginTop: 3 }]}>{schema.title}</Text>
                  {schema.afterSignature ? <Text style={s.small}>Ajouté après la signature</Text> : null}
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {sheet.additions.length > 0 ? (
          <View style={s.section}>
            <Text style={s.h2}>Compléments ajoutés après la signature</Text>
            {sheet.additions.map((a) => <Text key={a.at} style={{ marginTop: 4 }}><Text style={s.muted}>{stamp(a.at)}, {a.by} : </Text>{a.text}</Text>)}
          </View>
        ) : null}

        <View style={s.section} wrap={false}>
          <Text style={s.h2}>Présence et signatures</Text>
          <View style={s.columns}>
            {sheet.signatures.instructor ? <Signature who="Moniteur" signature={sheet.signatures.instructor} drawing={signatures.instructor} /> : null}
            {sheet.signatures.student ? <Signature who="Élève" signature={sheet.signatures.student} drawing={signatures.student} /> : null}
          </View>
          {sheet.publishedAt ? <Text style={[s.small, { marginTop: 6 }]}>Version signée publiée le {stamp(sheet.publishedAt)}.</Text> : null}
        </View>

        <View style={{ marginTop: 20, paddingTop: 8, borderTop: `0.75pt solid ${LINE}`, textAlign: "center", fontSize: 7, color: SUBTLE }} wrap={false}>
          {legalFooter(school).map((line) => <Text key={line}>{line}</Text>)}
        </View>
        <Text style={s.pageNumber} fixed render={({ pageNumber, totalPages }) => `Bilan de leçon · ${sheet.studentName} · ${formatDate(sheet.start)} · page ${pageNumber} / ${totalPages}`} />
      </Page>
    </Document>
  );
}

/** Both routes get the report from the API: null (404) while it is not signed twice, or for someone else's lesson. */
export async function lessonReportResponse(report: LessonReportDocument | null): Promise<Response> {
  if (!report) return new Response("Bilan introuvable, ou pas encore signé par le moniteur et par l'élève.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" } });
  const [tenant, logo] = await Promise.all([getTenant(), getSchoolLogo()]);
  const file = await renderToBuffer(<ReportPdf report={report} schoolName={tenant?.name ?? report.school.legalName} brand={(tenant && safeBrandColor(tenant.brandColor)) ?? "#0f766e"} logo={pictureOf(logo)} />);
  return pdfFile(file, `Bilan-lecon-${report.sheet.studentName}-${report.sheet.start.slice(0, 10)}`);
}
