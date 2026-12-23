// « Télécharger la fiche (PDF) »: the evaluation sheet as a file, with the content and the order of
// BilanDocument (bilan-document.tsx, the same sheet on screen): change both together. Server only.

import { join } from "node:path";
import { Circle, Document, Font, Image, Page, StyleSheet, Svg, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { legalFooter } from "@/features/administratif/devis/meta";
import { getCertificationImage, getSchoolLogo } from "@/lib/api/ecole";
import { formatDate, formatDateShort, formatHours, formatPercent, formatTime } from "@/lib/format";
import { EXPERIENCE_DESCRIPTORS, GRID_DESCRIPTORS, GRID_DOMAINS, LEVEL_LABELS, QCM, formatGridScore, hoursRangeLabel, optionLabel, qcmFor } from "@/lib/school-grid";
import { getTenant, safeBrandColor } from "@/lib/tenant";
import type { EvaluationBilan, EvaluationValidation } from "@/lib/types";
import { GEARBOXES, GEARBOX_LABEL, experienceRows, generalRows } from "./grid/school-grid-report";
import { criterionNumber, rangeLabel } from "./meta";

const font = (file: string) => join(process.cwd(), "assets/fonts", file);
// shortcut: Latin letters only (accents, Turkish and Polish names included), add a font here for other alphabets.
Font.register({
  family: "Bricolage",
  fonts: [
    { src: font("BricolageGrotesque-Regular.ttf"), fontWeight: 400 },
    { src: font("BricolageGrotesque-Bold.ttf"), fontWeight: 700 },
  ],
});
// No English hyphenation; only an endless word is cut, so that it cannot leave the page.
Font.registerHyphenationCallback((word) => (word.length > 30 ? (word.match(/.{1,15}/gu) ?? [word]) : [word]));

// The colours of globals.css (@theme).
const INK = "#11211e", MUTED = "#4a5c58", SUBTLE = "#64746f", LINE = "#e1e9e7", STRONG = "#c9d6d3";
const SUCCESS = "#15803d", DANGER = "#b91c1c", INFO = "#1d4ed8";

// No lineHeight: with page numbers, react-pdf lays the pages out twice and applies it twice.
const s = StyleSheet.create({
  page: { fontFamily: "Bricolage", fontSize: 9, color: INK, paddingTop: 36, paddingBottom: 48, paddingHorizontal: 40 },
  bold: { fontWeight: 700 },
  muted: { color: MUTED },
  small: { fontSize: 8, color: MUTED },
  caption: { fontSize: 7, marginBottom: 2, fontWeight: 700, color: SUBTLE, textTransform: "uppercase" },
  h2: { fontSize: 13, fontWeight: 700 },
  section: { marginTop: 16 },
  row: { flexDirection: "row" },
  columns: { flexDirection: "row", gap: 12, marginTop: 8 },
  box: { border: `1pt solid ${LINE}`, borderRadius: 8, padding: 10 },
  half: { flex: 1 },
  line: { flexDirection: "row", borderBottom: `0.75pt solid ${LINE}`, paddingVertical: 4, paddingHorizontal: 6, gap: 8 },
  big: { fontSize: 17, fontWeight: 700 },
  pageNumber: { position: "absolute", bottom: 22, left: 40, right: 40, fontSize: 7, color: SUBTLE, textAlign: "center" },
});

type Picture = { data: Buffer; format: "png" | "jpg" };
type FileProps = { bilan: EvaluationBilan; schoolName: string; initials: string; brand: string; logo: Picture | null; labels: Map<string, Picture> };

/** The brand at 9 % on white, as --brand-soft. */
const softOf = (hex: string) => `#${[1, 3, 5].map((i) => Math.round(255 - (255 - parseInt(hex.slice(i, i + 2), 16)) * 0.09).toString(16).padStart(2, "0")).join("")}`;
const at = (iso: string) => `${formatDateShort(iso)} à ${formatTime(iso)}`;
const longAt = (iso: string) => `${formatDate(iso)} à ${formatTime(iso)}`;

function Facts({ title, rows }: { title: string; rows: Array<[string, string]> }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={s.caption}>{title}</Text>
      {rows.map(([label, value]) => (
        <View key={label} style={[s.row, { marginTop: 3 }]}>
          <Text style={[s.muted, { width: 82 }]}>{label}</Text>
          <Text style={[s.bold, { flex: 1 }]}>{value}</Text>
        </View>
      ))}
    </View>
  );
}

function BilanPdf({ bilan, schoolName, initials, brand, logo, labels }: FileProps) {
  const { school, student, result, studentSignature, validation } = bilan;
  const studentName = `${student.firstName} ${student.lastName}`;
  return (
    <Document title={`Fiche d'évaluation de départ - ${studentName}`} author={schoolName} language="fr">
      <Page size="A4" style={s.page}>
        <View style={[s.row, { justifyContent: "space-between", gap: 16 }]}>
          <View style={{ flex: 1 }}>
            <Text style={s.caption}>Évaluation de départ</Text>
            <Text style={{ fontSize: 18, fontWeight: 700, marginTop: 2 }}>Fiche d&apos;évaluation de départ</Text>
            <Text style={[s.bold, s.muted, { marginTop: 4 }]}>{bilan.templateLabel}</Text>
            <Text style={[s.bold, { marginTop: 4, color: validation ? SUCCESS : INFO }]}>
              {validation ? "Signée et validée" : "Signée · validation de l'auto-école en attente"}
            </Text>
          </View>
          <View style={{ width: 170, textAlign: "right" }}>
            <Text style={[s.bold, { fontSize: 11 }]}>{schoolName}</Text>
            <Text style={s.muted}>{school.address.line1}</Text>
            <Text style={s.muted}>
              {school.address.postalCode} {school.address.city}
            </Text>
            <Text style={s.muted}>{school.email}</Text>
            <Text style={s.muted}>{school.phone}</Text>
            {school.approvalNumber ? <Text style={s.muted}>Agrément n° {school.approvalNumber}</Text> : null}
          </View>
          {logo ? (
            // eslint-disable-next-line jsx-a11y/alt-text -- a PDF image has no alt, the school's name is beside it
            <Image src={logo} style={{ maxWidth: 90, height: 44, objectFit: "contain" }} />
          ) : (
            <View style={{ width: 44, height: 44, borderRadius: 10, backgroundColor: brand, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: "#ffffff", fontSize: 14, fontWeight: 700 }}>{initials}</Text>
            </View>
          )}
        </View>

        <View style={[s.section, s.row, { gap: 20 }]}>
          <Facts
            title="Élève"
            rows={[
              ["Nom", studentName],
              ["Date de naissance", formatDateShort(student.birthDate)],
              ["Formation", `Permis ${student.licence}`],
              ["Agence", student.office],
              ["Inscription", formatDateShort(student.enrolledAt)],
            ]}
          />
          <Facts
            title="Évaluation"
            rows={[
              ["Questionnaire", `${bilan.criteriaCount} critères en ${result.dimensions.length} dimensions${bilan.withAccompaniment ? ", plus le volet accompagnement" : ""}`],
              ["Passée le", at(result.submittedAt)],
              ["Signée le", at(studentSignature.signedAt)],
              ["Validée le", validation ? at(validation.validatedAt) : "En attente du bilan pratique"],
              ["Profil global", `${formatPercent(result.percent)} · ${result.points} / ${result.maxPoints}`],
            ]}
          />
        </View>

        <View style={s.section} wrap={false}>
          <Text style={s.h2}>Synthèse des aptitudes</Text>
          <View style={[s.line, s.bold, { marginTop: 6, backgroundColor: brand, color: "#ffffff", borderRadius: 5 }]}>
            <Text style={{ flex: 1 }}>Dimension</Text>
            <Text style={{ width: 70, textAlign: "right" }}>Points</Text>
            <Text style={{ width: 70, textAlign: "right" }}>Résultat</Text>
          </View>
          {[
            ...result.dimensions,
            ...(result.accompaniment ? [{ ...result.accompaniment, id: "accompagnement", label: "Cadre de l'accompagnement (informatif, hors calcul des heures)" }] : []),
            { id: "total", label: "Profil global", points: result.points, maxPoints: result.maxPoints, percent: result.percent },
          ].map((d) => (
            <View key={d.id} style={[s.line, d.id === "total" ? { borderTop: `1.5pt solid ${STRONG}`, borderBottomWidth: 0 } : {}]}>
              <Text style={[s.bold, { flex: 1 }]}>{d.label}</Text>
              <Text style={{ width: 70, textAlign: "right" }}>
                {d.points} / {d.maxPoints}
              </Text>
              <Text style={[s.bold, { width: 70, textAlign: "right" }]}>{formatPercent(d.percent)}</Text>
            </View>
          ))}
          {result.accompaniment ? <Text style={[s.muted, { marginTop: 4 }]}>{result.accompaniment.summary}</Text> : null}
        </View>

        <View style={s.section} wrap={false}>
          <Text style={s.h2}>Volume de formation</Text>
          <View style={s.columns}>
            <View style={[s.box, s.half]}>
              <Text style={s.caption}>Volume prévisionnel</Text>
              <Text style={s.big}>{rangeLabel(result.range)}</Text>
              <Text>Forfait {formatHours(result.packageHours)} pré-sélectionné pour le devis.</Text>
              <Text style={s.small}>
                Plan suggéré : {result.plan.rhythm} · {result.plan.duration}.
                {result.legalMinimumHours !== null ? ` Minimum légal : ${formatHours(result.legalMinimumHours)}.` : ""}
              </Text>
            </View>
            <View style={[s.box, s.half, { borderColor: validation ? brand : STRONG }]}>
              <Text style={s.caption}>Volume retenu par l&apos;auto-école</Text>
              {validation ? <Text style={s.big}>{formatHours(validation.finalHours)}</Text> : null}
              <Text style={s.small}>
                {validation ? "Heures de conduite, base du devis et du contrat de formation." : "Fixé par l'auto-école après le bilan pratique (mise en situation au volant)."}
              </Text>
            </View>
          </View>
        </View>

        {result.attentionPoints.length > 0 ? (
          <View style={s.section} wrap={false}>
            <Text style={s.h2}>Points d&apos;attention pédagogiques</Text>
            {result.attentionPoints.map((point) => (
              <Text key={point} style={{ marginTop: 3 }}>
                • {point}
              </Text>
            ))}
          </View>
        ) : null}

        {validation ? (
          <SchoolGrid validation={validation} brand={brand} />
        ) : (
          <View style={s.section} wrap={false}>
            <Text style={s.h2}>Grille d&apos;évaluation de l&apos;auto-école</Text>
            <Text style={[s.muted, { marginTop: 4 }]}>
              En attente : un enseignant remplit avec l&apos;élève la grille de l&apos;auto-école (huit domaines, sept notes sur 4, total sur 28) et fixe le volume
              retenu.
            </Text>
          </View>
        )}

        <View style={[s.section, s.row, { gap: 12 }]} wrap={false}>
          <View style={[s.box, s.half, { borderColor: STRONG }]}>
            <Text style={s.bold}>L&apos;élève</Text>
            <Text style={[s.bold, { color: SUCCESS, marginTop: 3 }]}>
              Signée électroniquement par {studentSignature.name} le {longAt(studentSignature.signedAt)}
            </Text>
            <Text style={[s.muted, { marginTop: 3 }]}>« {studentSignature.acknowledgement} »</Text>
          </View>
          <View style={[s.box, s.half, { borderColor: STRONG }]}>
            <Text style={s.bold}>Pour l&apos;auto-école</Text>
            <Text style={[s.bold, { color: validation ? SUCCESS : INFO, marginTop: 3 }]}>
              {validation ? `Validée et signée par ${validation.validatedBy} le ${longAt(validation.validatedAt)}` : "Validation en attente du bilan pratique"}
            </Text>
            <Text style={[s.muted, { marginTop: 3 }]}>{schoolName}</Text>
          </View>
        </View>

        <View style={s.section} wrap={false}>
          <Text style={s.bold}>Document établi conformément à l&apos;article R. 213-3 du Code de la route.</Text>
          <Text style={[s.small, { marginTop: 2 }]}>
            L&apos;évaluation de départ, réalisée avant la conclusion du contrat, permet d&apos;estimer le volume de formation nécessaire. Le volume conseillé
            n&apos;oblige pas à souscrire le forfait correspondant : le contrat mentionne le volume évalué et le choix finalement retenu.
          </Text>
        </View>

        {validation ? <GridAnnex validation={validation} /> : null}
        {bilan.answers.length > 0 ? <AnswersAnnex bilan={bilan} /> : null}

        <View style={{ marginTop: 20, paddingTop: 8, borderTop: `0.75pt solid ${LINE}`, textAlign: "center", fontSize: 7, color: SUBTLE }} wrap={false}>
          {school.certifications.length > 0 ? (
            <View style={[s.row, { justifyContent: "center", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 5 }]}>
              {school.certifications.map((c) => {
                const picture = labels.get(c.id);
                return picture ? (
                  // eslint-disable-next-line jsx-a11y/alt-text -- a PDF image has no alt
                  <Image key={c.id} src={picture} style={{ height: 26, maxWidth: 80, objectFit: "contain" }} />
                ) : (
                  <Text key={c.id} style={{ border: `0.75pt solid ${STRONG}`, borderRadius: 7, paddingVertical: 2, paddingHorizontal: 6, color: MUTED }}>
                    {c.label}
                  </Text>
                );
              })}
            </View>
          ) : null}
          {[...legalFooter(school), `${school.email} · ${school.phone}`].map((line) => (
            <Text key={line}>{line}</Text>
          ))}
        </View>

        <Text style={s.pageNumber} fixed render={({ pageNumber, totalPages }) => `Fiche d'évaluation de départ · ${studentName} · page ${pageNumber} / ${totalPages}`} />
      </Page>
    </Document>
  );
}

/** SchoolGridReport: the score out of 28, the level, both ranges, the 7 domains and the QCM by theme. */
function SchoolGrid({ validation, brand }: { validation: EvaluationValidation; brand: string }) {
  const { result, grid } = validation;
  const { qcm } = result;
  const around = 2 * Math.PI * 52;
  return (
    <>
      <View style={s.section} wrap={false}>
        <Text style={s.h2}>Grille d&apos;évaluation de l&apos;auto-école</Text>
        <Text style={{ marginTop: 4 }}>
          <Text style={s.bold}>
            {formatHours(validation.finalHours)} retenues en boîte {validation.gearbox}
          </Text>
          , validées par {grid.decision.validator}. Décision du candidat : {validation.candidateDecision.toLowerCase()} (le {formatDate(validation.decisionDate)}).
        </Text>
        {validation.exceptionReason ? (
          <Text style={{ marginTop: 2 }}>
            <Text style={s.bold}>Exception au minimum réglementaire : </Text>
            {validation.exceptionReason}
          </Text>
        ) : null}
        <View style={[s.row, { marginTop: 8, gap: 16, alignItems: "center" }]}>
          <View style={{ width: 84, height: 84, alignItems: "center", justifyContent: "center" }}>
            <Svg viewBox="0 0 120 120" style={{ position: "absolute", width: 84, height: 84 }}>
              <Circle cx="60" cy="60" r="52" fill="none" strokeWidth={10} stroke={LINE} />
              <Circle cx="60" cy="60" r="52" fill="none" strokeWidth={10} stroke={brand} strokeDasharray={`${(result.total / result.max) * around} ${around}`} transform="rotate(-90 60 60)" />
            </Svg>
            <Text style={{ fontSize: 18, fontWeight: 700 }}>{formatGridScore(result.total)}</Text>
            <Text style={{ fontSize: 7, color: MUTED }}>sur {result.max} points</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.caption}>Restitution pédagogique</Text>
            <Text style={s.big}>Niveau {LEVEL_LABELS[result.level]}</Text>
            <Text style={s.muted}>
              {qcm.correct}/{qcm.count} {qcm.correct > 1 ? "réponses justes" : "réponse juste"}. Le score et le niveau restent identiques quelle que soit la boîte envisagée.
            </Text>
            {result.strengths.length > 0 ? (
              <Text style={{ marginTop: 3 }}>
                <Text style={s.muted}>Points forts : </Text>
                <Text style={[s.bold, { color: SUCCESS }]}>{result.strengths.join(" · ")}</Text>
              </Text>
            ) : null}
          </View>
        </View>
        <View style={s.columns}>
          {GEARBOXES.map((gearbox) => {
            const chosen = grid.general.plannedGearbox === gearbox;
            return (
              <View key={gearbox} style={[s.box, s.half, chosen ? { borderColor: brand, backgroundColor: softOf(brand) } : {}]}>
                <Text style={[s.caption, chosen ? { color: brand } : {}]}>{chosen ? "Choix envisagé" : "Estimation"}</Text>
                <Text style={[s.bold, { marginTop: 2 }]}>{GEARBOX_LABEL[gearbox]}</Text>
                <Text style={s.big}>{hoursRangeLabel(result.hours[gearbox])}</Text>
                <Text style={s.small}>Volume prévisionnel avant validation du moniteur.</Text>
              </View>
            );
          })}
        </View>
        <Text style={[s.small, { marginTop: 6 }]}>
          Volume prévisionnel, non contractuel : il peut être ajusté selon l&apos;implication et la régularité de l&apos;élève.
        </Text>
      </View>

      <View style={[s.box, { marginTop: 10 }]} wrap={false}>
        <Text style={s.caption}>Scores par domaine · Lecture sur 4</Text>
        {result.domains.map((domain) => (
          <View key={domain.id} style={[s.row, { marginTop: 4, gap: 10, alignItems: "center" }]}>
            <Text style={[s.bold, { width: 140 }]}>{domain.label}</Text>
            <View style={{ flex: 1, height: 5, borderRadius: 2.5, backgroundColor: LINE }}>
              <View style={{ width: `${(domain.score / 4) * 100}%`, height: 5, borderRadius: 2.5, backgroundColor: brand }} />
            </View>
            <Text style={[s.bold, { width: 32, textAlign: "right" }]}>{formatGridScore(domain.score)}/4</Text>
          </View>
        ))}
      </View>

      <View style={[s.box, { marginTop: 10 }]} wrap={false}>
        <Text style={s.caption}>
          Détail du QCM · {qcm.correct} {qcm.correct > 1 ? "bonnes réponses" : "bonne réponse"} sur {qcm.count}
        </Text>
        <View style={[s.row, { marginTop: 6, gap: 8 }]}>
          {qcm.themes.map((theme) => (
            <View key={theme.label} style={{ flex: 1, borderRadius: 6, padding: 6, alignItems: "center", backgroundColor: softOf(brand) }}>
              <Text style={{ fontSize: 7, color: MUTED }}>{theme.label}</Text>
              <Text style={{ fontSize: 12, fontWeight: 700, color: brand }}>
                {theme.correct} / {theme.count}
              </Text>
            </View>
          ))}
        </View>
      </View>
    </>
  );
}

/** SchoolGridDetail: every answer of the locked grid, domain by domain. */
function GridAnnex({ validation }: { validation: EvaluationValidation }) {
  const { grid, result } = validation;
  return (
    <View break>
      <Text style={s.h2}>Annexe · Détail de la grille</Text>
      {GRID_DOMAINS.map((domain) => (
        <View key={domain.id} style={{ marginTop: 10 }} wrap={false}>
          <Text style={[s.bold, { fontSize: 10 }]}>
            {domain.number}. {domain.label}
          </Text>
          <View style={[s.row, { flexWrap: "wrap" }]}>
            {(domain.id === "general" ? generalRows(grid.general) : domain.id === "experience" ? experienceRows(grid.experience) : [])
              .filter(([, value]) => value)
              .map(([label, value]) => (
                <Text key={label} style={{ width: "50%", marginTop: 2, paddingRight: 8 }}>
                  <Text style={s.muted}>{label} : </Text>
                  <Text style={s.bold}>{value}</Text>
                </Text>
              ))}
          </View>
          {domain.id === "theorie"
            ? qcmFor(result.qcm.count < QCM.length).map((q) => {
                const right = grid.qcm[q.id] === q.answer;
                return (
                  <View key={q.id} style={s.line}>
                    <Text style={{ flex: 3 }}>
                      {q.number}. {q.question}
                    </Text>
                    <Text style={[s.bold, { flex: 2 }]}>{optionLabel(q.choices, grid.qcm[q.id] ?? "")}</Text>
                    <Text style={[s.bold, { width: 30, textAlign: "right", color: right ? SUCCESS : DANGER }]}>{right ? "Juste" : "Faux"}</Text>
                  </View>
                );
              })
            : null}
          {domain.items.map((item) => (
            <View key={item.id} style={s.line}>
              <Text style={{ flex: 3 }}>{item.label}</Text>
              <Text style={[s.small, { flex: 3 }]}>{(domain.id === "experience" ? EXPERIENCE_DESCRIPTORS : GRID_DESCRIPTORS)[grid.scores[item.id]]}</Text>
              <Text style={[s.bold, { width: 30, textAlign: "right" }]}>{grid.scores[item.id]} / 4</Text>
            </View>
          ))}
          {domain.notes && grid.notes[domain.id] ? (
            <Text style={{ marginTop: 4 }}>
              <Text style={s.bold}>{domain.notes.label} : </Text>
              {grid.notes[domain.id]}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

/** « Réponses de l'élève »: each criterion of the path with the level chosen. */
function AnswersAnnex({ bilan }: { bilan: EvaluationBilan }) {
  const byCriterion = new Map(bilan.answers.map((answer) => [answer.criterionId, answer]));
  const maxLevel = Math.max(0, ...bilan.levels.map((level) => level.points));
  return (
    <View break>
      <Text style={s.h2}>Annexe · Réponses de l&apos;élève</Text>
      <Text style={s.muted}>Auto-évaluation en ligne, réponses verrouillées à l&apos;envoi du questionnaire.</Text>
      {bilan.steps.map((step, index) => (
        <View key={step.id} style={{ marginTop: 10 }} wrap={false}>
          <Text style={[s.bold, { fontSize: 10 }]}>
            Étape {index + 1} · {step.stepTitle}
            {step.scored ? "" : " (hors score)"}
          </Text>
          {step.criteria.map((criterion) => {
            const answer = byCriterion.get(criterion.id);
            return (
              <View key={criterion.id} style={s.line}>
                <Text style={[s.bold, { width: 16, color: SUBTLE }]}>{criterionNumber(criterion.number)}</Text>
                <Text style={{ flex: 1 }}>{criterion.label}</Text>
                <Text style={{ width: 140, textAlign: "right" }}>
                  <Text style={s.bold}>{answer?.levelLabel ?? "Sans réponse"}</Text>
                  {answer ? ` (${answer.points}/${maxLevel})` : ""}
                </Text>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** shortcut: a PDF takes PNG and JPEG only, a WebP logo falls back to the initials; convert it at upload if a school needs it. */
function pictureOf(image: Awaited<ReturnType<typeof getSchoolLogo>>): Picture | null {
  const format = image && ({ "image/png": "png", "image/jpeg": "jpg" } as const)[image.contentType];
  return format ? { data: Buffer.from(image.bytes), format } : null;
}

/** The file of a sheet the caller may read (both routes get it from the API); 404 before the student's signature. */
export async function bilanPdfResponse(bilan: EvaluationBilan | null): Promise<Response> {
  if (!bilan) return new Response("Fiche d'évaluation introuvable.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" } });
  const [tenant, logo, labels] = await Promise.all([
    getTenant(),
    getSchoolLogo(),
    Promise.all(bilan.school.certifications.filter((c) => c.imageUrl).map(async (c) => [c.id, pictureOf(await getCertificationImage(c.id))] as const)),
  ]);
  const file = await renderToBuffer(
    <BilanPdf
      bilan={bilan}
      schoolName={tenant?.name ?? bilan.school.legalName}
      initials={tenant?.logoInitials ?? ""}
      brand={(tenant && safeBrandColor(tenant.brandColor)) ?? "#0f766e"}
      logo={pictureOf(logo)}
      labels={new Map(labels.filter((entry): entry is readonly [string, Picture] => entry[1] !== null))}
    />,
  );
  const name = `${bilan.student.firstName} ${bilan.student.lastName}`.normalize("NFD").replace(/\p{M}/gu, "").replace(/\W+/g, "-");
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="Fiche-evaluation-depart-${name}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
