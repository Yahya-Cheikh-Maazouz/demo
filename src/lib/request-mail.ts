// The e-mail that asks for documents, laid out like « Liste (PDF) »: same head, same columns, same
// colours. It is made from the text of the message, the only thing typed and recorded: the numbered
// list becomes the table, an address alone on its line becomes the button. Inline styles only, a
// mailbox drops the rest. Shared by the server and the browser.

import { formatDateShort } from "@/lib/format";
import {
  askOf, PIECE_STATUS_LABELS, PIECES_TITLE, piecesHeading, PRIORITY_LABELS, publicPieceLabel,
  type DossierPiece, type PiecePriority, type StudentDossier,
} from "@/lib/student-dossier";

/** Always next to the word itself. */
export const PRIORITY_COLORS: Record<PiecePriority, string> = { critique: "#b91c1c", haute: "#b45309", conditionnelle: "#4a5c58" };
const MUTED = "#4a5c58";

const ADDRESS = /^https?:\/\/[^\s<>"]+$/;
const NUMBER = /^\d+\. /;
const esc = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function button(url: string, brand: string): string {
  const href = `href="${esc(url)}" target="_blank" rel="noopener noreferrer"`;
  const color = /^#[0-9a-f]{6}$/i.test(brand) ? brand : "#0f766e";
  return (
    `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 6px;border-collapse:separate"><tr><td style="border-radius:6px;background-color:${color}">` +
    `<a ${href} style="display:inline-block;padding:10px 18px;color:#ffffff;font-weight:bold;text-decoration:none">Déposer mes documents</a></td></tr></table>` +
    `<div style="font-size:12px;word-break:break-all"><a ${href} style="color:${MUTED};text-decoration:underline">${esc(url)}</a></div>`
  );
}

/** One block per line, as a mailbox writes them. */
const textHtml = (lines: string[], brand: string) =>
  lines.join("\n").trim() && lines.join("\n").trim().split("\n").map((line) => (ADDRESS.test(line.trim()) ? button(line.trim(), brand) : `<div>${esc(line) || "<br>"}</div>`)).join("");

/** Where the table goes: over the numbered list, or in a message without one (a reminder) before the link, else before the signature. */
function placeOf(lines: string[]): [from: number, to: number] {
  const from = lines.findIndex((line) => line.startsWith("1. "));
  if (from >= 0) {
    const rest = lines.slice(from).findIndex((line) => !NUMBER.test(line));
    return [from, rest < 0 ? lines.length : from + rest];
  }
  const link = lines.findIndex((line) => ADDRESS.test(line.trim()));
  const at = Math.max(1, link > 0 ? link - 1 : lines.length - 1);
  return [at, at];
}

const COLUMNS = ["N°", "Pièce", "Priorité", "Statut", "Reçu"];
const head = (label: string) =>
  `<th scope="col" align="left" style="padding:0 10px 6px 0;border-bottom:1px solid #c9d6d3;color:#64746f;font-size:11px;font-weight:bold;text-align:left;text-transform:uppercase">${label}</th>`;
const cell = (html: string, style = "") => `<td valign="top" style="padding:6px 10px 6px 0;border-bottom:1px solid #e1e9e7;vertical-align:top;${style}">${html}</td>`;

export type RequestMail = Pick<StudentDossier, "schoolName" | "profile" | "age" | "counts" | "pieces" | "brand">;

type Row = { label: string; detail: string; piece: DossierPiece | null };

/** The message around its list, and the list completed with the state of each document. */
function readRequest(message: string, d: RequestMail, asked: ReadonlyArray<string>) {
  const lines = message.trim().split("\n");
  const [from, to] = placeOf(lines);
  const pieces = d.pieces.filter((p) => asked.includes(p.id));
  const typed = lines.slice(from, to).map((line) => line.replace(NUMBER, ""));
  const rows: Row[] = pieces.map((piece) => {
    const ask = askOf(piece.id);
    // What was added by hand at the end of a line stays; « à corriger » is already the state.
    const added = typed.find((line) => line.startsWith(ask))?.slice(ask.length).replace(" (à corriger)", "") ?? "";
    return { label: publicPieceLabel(piece) + added, detail: piece.id === "doc-medical" ? "Vue avec l’agence" : piece.detail, piece };
  });
  const others: Row[] = typed.filter((line) => !pieces.some((p) => line.startsWith(askOf(p.id)))).map((label) => ({ label, detail: "", piece: null }));
  return { before: lines.slice(0, from), rows: [...rows, ...others], after: lines.slice(to), validated: `${d.counts.pieces.done} / ${d.counts.pieces.total} pièces validées.` };
}

/** `asked`: the documents of the message, by id. `date`: the day written in its head. */
export function requestMailHtml(message: string, d: RequestMail, asked: ReadonlyArray<string>, date: string): string {
  const { before, rows, after, validated } = readRequest(message, d, asked);
  const row = ({ label, detail, piece: p }: Row) =>
    [
      cell(`<strong>${esc(label)}</strong>${p ? `<div style="color:${MUTED};font-size:12px">${esc(detail)}</div>` : ""}`),
      ...(p
        ? [
            cell(PRIORITY_LABELS[p.priority], `white-space:nowrap;color:${PRIORITY_COLORS[p.priority]}`),
            cell(PIECE_STATUS_LABELS[p.status], "white-space:nowrap"), cell(p.receivedAt ? formatDateShort(p.receivedAt) : "", "white-space:nowrap"),
          ]
        : [cell(""), cell(""), cell("")]),
    ].join("");
  const table =
    `<div style="margin:14px 0"><div style="font-size:19px;font-weight:bold;line-height:1.3">${PIECES_TITLE}</div>` +
    `<div style="margin-top:4px;color:${MUTED};font-size:12px">${esc(piecesHeading(d, date))}</div><div style="margin-top:4px;font-weight:bold">À fournir uniquement</div>` +
    `<table cellpadding="0" cellspacing="0" width="100%" style="width:100%;margin-top:10px;border-collapse:collapse;font-size:14px;line-height:1.3"><thead><tr>${COLUMNS.map(head).join("")}</tr></thead>` +
    `<tbody>${rows.map((r, i) => `<tr>${cell(String(i + 1), "font-weight:bold")}${row(r)}</tr>`).join("")}</tbody></table>` +
    `<div style="margin-top:12px"><strong>${validated}</strong></div></div>`;
  return `<div style="max-width:680px;color:#11211e;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.45">${textHtml(before, d.brand)}${table}${textHtml(after, d.brand)}</div>`;
}

/** The same e-mail where no table can go: the address that opens a mailbox carries plain text only. */
export function requestMailText(message: string, d: RequestMail, asked: ReadonlyArray<string>, date: string): string {
  const { before, rows, after, validated } = readRequest(message, d, asked);
  const list = rows.map(({ label, detail, piece: p }, i) =>
    [`${i + 1}. ${label}`, detail, p && `Priorité : ${PRIORITY_LABELS[p.priority]} · Statut : ${PIECE_STATUS_LABELS[p.status]}${p.receivedAt ? ` · Reçu le ${formatDateShort(p.receivedAt)}` : ""}`].filter(Boolean).join("\n"),
  );
  return [before.join("\n").trim(), `${PIECES_TITLE.toUpperCase()}\n${piecesHeading(d, date)}`, "À FOURNIR UNIQUEMENT", ...list, validated, after.join("\n").trim()].filter(Boolean).join("\n\n");
}
