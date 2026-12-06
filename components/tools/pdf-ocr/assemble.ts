import { unzlibSync } from "fflate";
import { degrees, PDFArray, PDFDocument, PDFName, PDFRawStream, PDFRef } from "pdf-lib";
import { centeredCorner, isolateExistingContent } from "@/lib/engines/pdf/drawing";
import { loadPdf } from "@/lib/engines/pdf/load";
import { toMonotonicHex } from "@/lib/text/greek";

export interface TextLayer {
  /** 0-based page index in the original PDF. */
  index: number;
  /** A one-page, text-only PDF (invisible text) from Tesseract, sized like the rendered page. */
  pdf: Uint8Array;
}

/**
 * Rewrites the text in a Tesseract text layer (UTF-16 hex strings in the page's
 * content stream) to modern monotonic Greek. See lib/text/greek.ts.
 */
export async function fixGreekLayer(layer: Uint8Array): Promise<Uint8Array> {
  const doc = await PDFDocument.load(layer);
  const ctx = doc.context;
  let changed = false;
  for (const page of doc.getPages()) {
    const contents = page.node.get(PDFName.of("Contents"));
    const refs = contents instanceof PDFArray ? contents.asArray() : [contents];
    for (const ref of refs) {
      if (!(ref instanceof PDFRef)) continue;
      const stream = ctx.lookup(ref);
      if (!(stream instanceof PDFRawStream)) continue;
      const filter = stream.dict.get(PDFName.of("Filter"))?.toString();
      if (filter && filter !== "/FlateDecode") continue;
      const raw = filter ? unzlibSync(stream.contents) : stream.contents;
      const text = new TextDecoder("latin1").decode(raw);
      const fixed = toMonotonicHex(text);
      if (fixed === text) continue;
      ctx.assign(ref, ctx.flateStream(Uint8Array.from(fixed, (c) => c.charCodeAt(0))));
      changed = true;
    }
  }
  return changed ? doc.save() : layer;
}

/**
 * Lays each invisible OCR text layer over its original page. The page's own content
 * is kept exactly as it was, so quality doesn't change; the text just becomes
 * selectable and searchable.
 */
export async function addTextLayers(
  original: ArrayBuffer | Uint8Array,
  name: string,
  layers: TextLayer[],
  { monotonicGreek = false }: { monotonicGreek?: boolean } = {},
  onProgress?: (pct: number) => void,
): Promise<Uint8Array> {
  const doc = await loadPdf(original, name);
  const pages = doc.getPages();

  for (const [i, layer] of layers.entries()) {
    const page = pages[layer.index];
    const [overlay] = await doc.embedPdf(monotonicGreek ? await fixGreekLayer(layer.pdf) : layer.pdf, [0]);
    isolateExistingContent(doc, page);

    // The page was rendered as the reader sees it (with its /Rotate applied), so the
    // layer is upright in that view. Turn it back into the page's own coordinates.
    const box = page.getCropBox();
    const rotation = page.getRotation().angle % 360;
    const sideways = rotation % 180 !== 0;
    const width = sideways ? box.height : box.width;
    const height = sideways ? box.width : box.height;
    const corner = centeredCorner(box.x + box.width / 2, box.y + box.height / 2, width, height, rotation);
    page.drawPage(overlay, { ...corner, width, height, rotate: degrees(rotation) });

    onProgress?.(Math.round(((i + 1) / layers.length) * 100));
  }

  doc.setProducer("ToolsCraft");
  return doc.save({ useObjectStreams: true });
}
