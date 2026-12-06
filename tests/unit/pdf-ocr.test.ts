import { degrees, PDFDocument, StandardFonts } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { addTextLayers, fixGreekLayer } from "@/components/tools/pdf-ocr/assemble";
import { toMonotonic, toMonotonicHex } from "@/lib/text/greek";

/** Stand-in for Tesseract's text-only page: same size as the rendered page, one word. */
async function textLayer(width: number, height: number, text: string) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.addPage([width, height]).drawText(text, { x: 20, y: height - 40, size: 12, font });
  return doc.save();
}

/** Extracts text the way PDF viewers do, with pdf.js. */
async function extractText(bytes: Uint8Array) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: bytes.slice(), standardFontDataUrl: "node_modules/pdfjs-dist/standard_fonts/" });
  const doc = await task.promise;
  const pages: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const content = await (await doc.getPage(i)).getTextContent();
    pages.push(content.items.map((it) => ("str" in it ? it.str : "")).join(" ").trim());
  }
  await task.destroy();
  return pages;
}

describe("addTextLayers", () => {
  it("makes scanned pages searchable without touching other pages", async () => {
    const original = await PDFDocument.create();
    original.addPage([595, 842]);
    original.addPage([595, 842]);
    const bytes = await addTextLayers(await original.save(), "scan.pdf", [
      { index: 1, pdf: await textLayer(595, 842, "Searchable second page") },
    ]);
    expect(await extractText(bytes)).toEqual(["", "Searchable second page"]);
  });

  it("handles rotated pages (layer sized to the visible page)", async () => {
    const original = await PDFDocument.create();
    original.addPage([595, 842]).setRotation(degrees(90));
    // Seen rotated, the page is 842 wide and 595 tall, so that's how it was rendered.
    const bytes = await addTextLayers(await original.save(), "scan.pdf", [
      { index: 0, pdf: await textLayer(842, 595, "Sideways scan") },
    ]);
    const out = await PDFDocument.load(bytes);
    expect(out.getPage(0).getRotation().angle).toBe(90);
    expect(await extractText(bytes)).toEqual(["Sideways scan"]);
  });
});

describe("modern Greek fix for OCR output", () => {
  it("maps polytonic letters to monotonic, one character each", () => {
    expect(toMonotonic("αυτὸ εἶναι ἑνα ἐγγραφο")).toBe("αυτό είναι ένα έγγραφο");
    expect(toMonotonic("Ἡ ῥοή ᾳ ΐ")).toBe("Ή ροή α ΐ");
    expect(toMonotonic("Hello, Καλημέρα!")).toBe("Hello, Καλημέρα!");
    expect(toMonotonic("ηµέρα")).toBe("ημέρα"); // micro sign → Greek mu
  });

  it("rewrites UTF-16 hex text without changing its length", () => {
    expect(toMonotonicHex("[ <1F1103BD03B10020> ] TJ <00410042>")).toBe("[ <03AD03BD03B10020> ] TJ <00410042>");
  });

  it("fixes a real Tesseract text layer", async () => {
    // Tesseract read "αυτό είναι ένα έγγραφο" as "αυτὸ εἶναι ἑνα ἐγγραφο".
    const layer = new Uint8Array(await readFile("tests/fixtures/tesseract-layer-greek.pdf"));
    expect((await extractText(layer))[0]).toMatch(/εἶναι/);
    const fixed = (await extractText(await fixGreekLayer(layer)))[0].replace(/\s+/g, " ");
    expect(fixed).toBe("αυτό είναι ένα έγγραφο");
  });
});
