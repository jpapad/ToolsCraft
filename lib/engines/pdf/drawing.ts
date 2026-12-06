import { popGraphicsState, pushGraphicsState, type PDFDocument, type PDFPage } from "pdf-lib";

/** Bottom-left corner that puts a w×h box, rotated `deg` counter-clockwise, centered on (cx, cy). */
export function centeredCorner(cx: number, cy: number, w: number, h: number, deg: number) {
  const r = (deg * Math.PI) / 180;
  return {
    x: cx - ((w / 2) * Math.cos(r) - (h / 2) * Math.sin(r)),
    y: cy - ((w / 2) * Math.sin(r) + (h / 2) * Math.cos(r)),
  };
}

/**
 * Wraps the page's existing content in save/restore (q … Q). Some PDFs leave the
 * coordinate system transformed at the end of their content, which would
 * otherwise shift or scale anything drawn on top.
 */
export function isolateExistingContent(doc: PDFDocument, page: PDFPage) {
  page.node.normalize();
  const start = doc.context.register(doc.context.contentStream([pushGraphicsState()]));
  const end = doc.context.register(doc.context.contentStream([popGraphicsState()]));
  page.node.wrapContentStreams(start, end);
}
