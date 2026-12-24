// What every generated PDF shares: the font, the colours, the styles, the pictures and the HTTP
// answer. Server only.

import { join } from "node:path";
import { Font, StyleSheet } from "@react-pdf/renderer";
import type { getSchoolLogo } from "@/lib/api/ecole";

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
export const INK = "#11211e", MUTED = "#4a5c58", SUBTLE = "#64746f", LINE = "#e1e9e7", STRONG = "#c9d6d3";
export const SUCCESS = "#15803d", DANGER = "#b91c1c", INFO = "#1d4ed8";

// No lineHeight: with page numbers, react-pdf lays the pages out twice and applies it twice.
export const s = StyleSheet.create({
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

export type Picture = { data: Buffer; format: "png" | "jpg" };
/** The brand at 9 % on white, as --brand-soft. */
export const softOf = (hex: string) => `#${[1, 3, 5].map((i) => Math.round(255 - (255 - parseInt(hex.slice(i, i + 2), 16)) * 0.09).toString(16).padStart(2, "0")).join("")}`;

/** shortcut: a PDF takes PNG and JPEG only, a WebP logo falls back to the initials; convert it at upload if a school needs it. */
export function pictureOf(image: Awaited<ReturnType<typeof getSchoolLogo>>): Picture | null {
  const format = image && ({ "image/png": "png", "image/jpeg": "jpg" } as const)[image.contentType];
  return format ? { data: Buffer.from(image.bytes), format } : null;
}

/** A PDF to download, never cached. `title` becomes the file name, without accents. */
export function pdfFile(file: Buffer, title: string): Response {
  const name = title.normalize("NFD").replace(/\p{M}/gu, "").replace(/\W+/g, "-");
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${name}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
