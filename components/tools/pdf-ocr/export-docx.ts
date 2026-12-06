import { Document, HeadingLevel, Packer, Paragraph } from "docx";
import type { DocPage } from "./document";

/** Builds an editable Word document: real headings and paragraphs, one PDF page per Word page. */
export function buildDocx(pages: DocPage[], title: string): Document {
  const children = pages.flatMap((page, pageIndex) =>
    page.map(
      (block, i) =>
        new Paragraph({
          text: block.text,
          heading: block.kind === "heading" ? (block.level === 1 ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2) : undefined,
          // Start each PDF page on a new Word page, like the original.
          pageBreakBefore: pageIndex > 0 && i === 0,
          spacing: block.kind === "paragraph" ? { after: 160, line: 300 } : undefined,
        }),
    ),
  );

  return new Document({
    title,
    creator: "ToolsCraft",
    styles: { default: { document: { run: { font: "Calibri", size: 22 } } } },
    sections: [{ children: children.length ? children : [new Paragraph("")] }],
  });
}

export function docxToBlob(pages: DocPage[], title: string): Promise<Blob> {
  return Packer.toBlob(buildDocx(pages, title));
}
