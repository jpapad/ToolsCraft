import JSZip from "jszip";
import { Packer } from "docx";
import { describe, expect, it } from "vitest";
import {
  joinLines,
  structureExistingText,
  structurePage,
  toMarkdown,
  toPlainText,
  type OcrLine,
} from "@/components/tools/pdf-ocr/document";
import { buildDocx } from "@/components/tools/pdf-ocr/export-docx";
import { toMonotonic } from "@/lib/text/greek";

const line = (text: string, height: number): OcrLine => ({ text, bbox: { y0: 0, y1: height }, rowAttributes: { rowHeight: height } });

describe("OCR document structure", () => {
  it("joins lines and repairs words hyphenated at line ends", () => {
    expect(joinLines(["This is a docu-", "ment that wraps", "  across lines."])).toBe("This is a document that wraps across lines.");
    expect(joinLines(["Ref. ABC-", "123"])).toBe("Ref. ABC- 123"); // not a broken word: next line isn't lowercase
  });

  it("finds headings by type size and fixes polytonic Greek", () => {
    const page = structurePage(
      [
        { paragraphs: [{ lines: [line("ΣΥΜΒΑΣΗ ΜΙΣΘΩΣΗΣ", 60)] }] },
        { paragraphs: [{ lines: [line("Άρθρο 1", 40)] }] },
        { paragraphs: [{ lines: [line("Ο μισθωτής εἶναι υπεύθυνος για", 30), line("τη συντήρηση.", 30)] }] },
        { paragraphs: [{ lines: [line("   ", 30)] }] },
        { paragraphs: [{ lines: [line("Δεύτερη παράγραφος.", 30)] }] },
      ],
      toMonotonic,
    );
    expect(page).toEqual([
      { kind: "heading", level: 1, text: "ΣΥΜΒΑΣΗ ΜΙΣΘΩΣΗΣ" },
      { kind: "heading", level: 2, text: "Άρθρο 1" },
      { kind: "paragraph", text: "Ο μισθωτής είναι υπεύθυνος για τη συντήρηση." },
      { kind: "paragraph", text: "Δεύτερη παράγραφος." },
    ]);
  });

  it("splits out a heading that Tesseract glued into a paragraph", () => {
    const page = structurePage([
      { paragraphs: [{ lines: [line("Body text of article one ends here.", 50), line("Άρθρο 2 – Μίσθωμα", 72)] }] },
      { paragraphs: [{ lines: [line("Το μίσθωμα ορίζεται σε 750 ευρώ.", 50)] }] },
    ]);
    expect(page).toEqual([
      { kind: "paragraph", text: "Body text of article one ends here." },
      { kind: "heading", level: 2, text: "Άρθρο 2 – Μίσθωμα" },
      { kind: "paragraph", text: "Το μίσθωμα ορίζεται σε 750 ευρώ." },
    ]);
  });

  it("rejoins a paragraph split in the middle of a sentence", () => {
    const page = structurePage([
      { paragraphs: [{ lines: [line("Το μίσθωμα καταβάλλεται", 50)] }, { lines: [line("μέχρι την πέμπτη ημέρα.", 50)] }] },
      { paragraphs: [{ lines: [line("Νέα παράγραφος.", 50)] }] },
    ]);
    expect(page.map((b) => b.text)).toEqual(["Το μίσθωμα καταβάλλεται μέχρι την πέμπτη ημέρα.", "Νέα παράγραφος."]);
  });

  it("splits existing PDF text into paragraphs at larger gaps", () => {
    const page = structureExistingText([
      { str: "First line", y: 700, height: 12, hasEOL: true },
      { str: "continues here.", y: 686, height: 12, hasEOL: true },
      { str: "New paragraph.", y: 650, height: 12, hasEOL: true },
    ]);
    expect(page.map((b) => b.text)).toEqual(["First line continues here.", "New paragraph."]);
  });

  it("renders Markdown and plain text", () => {
    const pages = [
      [
        { kind: "heading" as const, level: 1 as const, text: "Title" },
        { kind: "paragraph" as const, text: "1. Not a list, *not* bold" },
      ],
      [{ kind: "paragraph" as const, text: "Page two." }],
    ];
    expect(toMarkdown(pages)).toBe("# Title\n\n\\1. Not a list, \\*not\\* bold\n\n---\n\nPage two.\n");
    expect(toPlainText(pages)).toBe("--- Page 1 ---\n\nTitle\n\n1. Not a list, *not* bold\n\n--- Page 2 ---\n\nPage two.\n");
  });

  it("builds a Word document with real headings and a page break per PDF page", async () => {
    const doc = buildDocx(
      [[{ kind: "heading", level: 1, text: "Σύμβαση" }, { kind: "paragraph", text: "Κείμενο πρώτης σελίδας." }], [{ kind: "paragraph", text: "Δεύτερη σελίδα." }]],
      "contract",
    );
    const zip = await JSZip.loadAsync(await Packer.toBuffer(doc));
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).toContain('<w:pStyle w:val="Heading1"/>');
    expect(xml).toContain("Κείμενο πρώτης σελίδας.");
    expect(xml.match(/<w:pageBreakBefore\/>/g)).toHaveLength(1);
  });
});
