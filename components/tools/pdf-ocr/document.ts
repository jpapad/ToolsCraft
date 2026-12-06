/**
 * A simple, format-neutral model of a recognized document (headings and paragraphs,
 * page by page), built from Tesseract's layout output. Word, Markdown and plain-text
 * exports are all rendered from it, so they agree with each other.
 */

export type DocBlock = { kind: "heading"; level: 1 | 2; text: string } | { kind: "paragraph"; text: string };
export type DocPage = DocBlock[];

/** The parts of Tesseract's `blocks` output we use. */
export interface OcrLine {
  text: string;
  bbox: { y0: number; y1: number };
  rowAttributes?: { rowHeight: number };
}
export interface OcrParagraph {
  lines: OcrLine[];
}
export interface OcrBlock {
  paragraphs: OcrParagraph[];
}

const lineHeight = (l: OcrLine) => l.rowAttributes?.rowHeight || l.bbox.y1 - l.bbox.y0;
const hasContent = (s: string) => /[\p{L}\p{N}]/u.test(s);

function median(values: number[]) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/**
 * Joins a paragraph's lines into running text. A word broken with a hyphen at the
 * end of a line ("docu-" + "ment") is put back together.
 */
export function joinLines(lines: string[]): string {
  let out = "";
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (!out) out = line;
    else if (/\p{L}-$/u.test(out) && /^\p{Ll}/u.test(line)) out = out.slice(0, -1) + line;
    else out += " " + line;
  }
  return out.replace(/\s+/g, " ");
}

/** Ends like a finished sentence or line item, so the next line starts something new. */
const endsSentence = (s: string) => /[.!?;:·»"”)\]…]$/.test(s.trim());
const startsLowercase = (s: string) => /^\p{Ll}/u.test(s.trim());

/**
 * Turns one page of Tesseract blocks into headings and paragraphs.
 * - A short run of lines set in noticeably larger type than the body becomes a
 *   heading, even when Tesseract glued it into a paragraph.
 * - A paragraph that stops mid-sentence and is followed by one starting in lowercase
 *   is joined back together.
 */
export function structurePage(blocks: OcrBlock[], fixText: (s: string) => string = (s) => s): DocPage {
  const paragraphs = blocks.flatMap((b) => b.paragraphs).filter((p) => p.lines.some((l) => hasContent(l.text)));
  const body = median(paragraphs.flatMap((p) => p.lines.filter((l) => hasContent(l.text)).map(lineHeight)));
  const levelOf = (height: number): 0 | 1 | 2 => (!body ? 0 : height >= body * 1.6 ? 1 : height >= body * 1.25 ? 2 : 0);

  // Split each paragraph wherever the type size changes between heading and body.
  const runs: { level: 0 | 1 | 2; lines: string[] }[] = [];
  for (const p of paragraphs) {
    let run: { level: 0 | 1 | 2; lines: string[] } | null = null;
    for (const l of p.lines) {
      if (!hasContent(l.text)) continue;
      const level = levelOf(lineHeight(l));
      if (!run || run.level !== level) {
        run = { level, lines: [] };
        runs.push(run);
      }
      run.lines.push(l.text);
    }
  }

  const page: DocPage = [];
  for (const run of runs) {
    const text = fixText(joinLines(run.lines));
    const isHeading = run.level > 0 && run.lines.length <= 3 && text.length <= 120;
    const prev = page[page.length - 1];
    if (!isHeading && prev?.kind === "paragraph" && !endsSentence(prev.text) && startsLowercase(text)) {
      prev.text = joinLines([prev.text, text]);
    } else if (isHeading) {
      page.push({ kind: "heading", level: run.level as 1 | 2, text });
    } else {
      page.push({ kind: "paragraph", text });
    }
  }
  return page;
}

/** Text that already exists in a PDF page (from pdf.js), split into paragraphs at larger gaps. */
export interface PdfTextItem {
  str: string;
  /** Baseline y in PDF units (pdf.js `transform[5]`). */
  y: number;
  height: number;
  hasEOL: boolean;
}

export function structureExistingText(items: PdfTextItem[]): DocPage {
  const lines: { text: string; y: number; height: number }[] = [];
  let current = { text: "", y: 0, height: 0 };
  for (const item of items) {
    if (!current.text) current = { text: "", y: item.y, height: item.height };
    current.text += item.str;
    current.height = Math.max(current.height, item.height);
    if (item.hasEOL) {
      lines.push(current);
      current = { text: "", y: 0, height: 0 };
    }
  }
  if (current.text) lines.push(current);

  const page: DocPage = [];
  let para: string[] = [];
  const flush = () => {
    const text = joinLines(para);
    if (hasContent(text)) page.push({ kind: "paragraph", text });
    para = [];
  };
  lines.forEach((line, i) => {
    const prev = lines[i - 1];
    // A gap of more than ~1.5 lines starts a new paragraph.
    if (prev && Math.abs(prev.y - line.y) > Math.max(prev.height, line.height) * 1.5) flush();
    para.push(line.text);
  });
  flush();
  return page;
}

/** Escapes characters that would otherwise turn plain text into Markdown syntax. */
function escapeMarkdown(text: string) {
  return text
    .replace(/([\\`*_[\]<>|])/g, "\\$1")
    .replace(/^(#{1,6}\s|[-+]\s|\d+\.\s|>)/, (m) => "\\" + m);
}

export function toMarkdown(pages: DocPage[]): string {
  return pages
    .map((page) =>
      page
        .map((b) => (b.kind === "heading" ? `${"#".repeat(b.level)} ${escapeMarkdown(b.text)}` : escapeMarkdown(b.text)))
        .join("\n\n"),
    )
    .filter(Boolean)
    .join("\n\n---\n\n")
    .concat("\n");
}

export function toPlainText(pages: DocPage[]): string {
  return pages
    .map((page, i) => `--- Page ${i + 1} ---\n\n${page.map((b) => b.text).join("\n\n")}`)
    .join("\n\n")
    .concat("\n");
}
