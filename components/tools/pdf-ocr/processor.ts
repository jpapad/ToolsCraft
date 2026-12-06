"use client";

import { transfer } from "comlink";
import type { Worker as Tesseract } from "tesseract.js";
import { canvasToBlob, openPdf, renderPage } from "@/lib/engines/pdf/pdfjs";
import { withWorker } from "@/lib/workers/with-worker";
import type { ProcessedFile, Processor } from "@/lib/tools/types";
import { toMonotonic } from "@/lib/text/greek";
import type { TextLayer } from "./assemble";
import type { PdfOcrWorker } from "./worker";

export interface OcrOptions {
  /** Tesseract language codes, e.g. ["ell", "eng"]. */
  languages: string[];
  /** Leave pages that already contain real text as they are. */
  skipTextPages: boolean;
  /** Also download the recognized text as a .txt file. */
  exportText: boolean;
}

/** 300 DPI is what Tesseract is tuned for; the cap keeps huge pages within memory. */
const DPI = 300;
const MAX_SIDE_PX = 5000;
/** A page with fewer characters than this is treated as a scan. */
const MIN_TEXT_CHARS = 20;


async function createOcr(languages: string[], onProgress: (p: number) => void): Promise<Tesseract> {
  const { createWorker, OEM } = await import("tesseract.js");
  const base = `${location.origin}/vendor/tesseract`;
  // Engine code is served from our own site; language data (2–4 MB each) comes from
  // jsDelivr once and is then cached by the browser. Pages never leave the device.
  return createWorker(languages, OEM.LSTM_ONLY, {
    workerPath: `${base}/worker.min.js`,
    corePath: base,
    workerBlobURL: false,
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") onProgress(m.progress);
    },
  });
}

/** Rejects as soon as `signal` aborts, running `onAbort` first (to kill the engine). */
function abortable<T>(promise: Promise<T>, signal: AbortSignal, onAbort: () => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => {
      onAbort();
      reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
    };
    if (signal.aborted) return abort();
    signal.addEventListener("abort", abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

const isNetworkError = (msg: string) => /Failed to fetch|NetworkError|Load failed|404|traineddata/i.test(msg);

export const pdfOcrProcessor: Processor<OcrOptions> = {
  mode: "each",
  async run(file, opts, { signal, onProgress }) {
    if (!opts.languages.length) throw new Error("Choose at least one language.");
    const data = await file.arrayBuffer();
    const { doc, close } = await openPdf(data);
    const total = doc.numPages;
    let done = 0;
    const report = (pageProgress: number) => onProgress(Math.round(((done + pageProgress) / total) * 95));

    let ocr: Tesseract | null = null;
    const killOcr = () => void ocr?.terminate();
    const layers: TextLayer[] = [];
    const texts: string[] = [];

    try {
      try {
        ocr = await abortable(createOcr(opts.languages, report), signal, killOcr);
        await ocr.setParameters({ user_defined_dpi: String(DPI) });
      } catch (e) {
        if (signal.aborted) throw e;
        const msg = e instanceof Error ? e.message : String(e);
        throw new Error(
          isNetworkError(msg)
            ? "Couldn’t download the language data. Check your internet connection and try again."
            : "The OCR engine couldn’t start in this browser.",
        );
      }

      for (let i = 0; i < total; i++) {
        signal.throwIfAborted();
        const page = await doc.getPage(i + 1);

        if (opts.skipTextPages) {
          const content = await page.getTextContent();
          const existing = content.items.map((it) => ("str" in it ? it.str : "")).join(" ");
          if (existing.replace(/\s/g, "").length >= MIN_TEXT_CHARS) {
            texts.push(existing);
            page.cleanup();
            done++;
            report(0);
            continue;
          }
        }

        const base = page.getViewport({ scale: 1 });
        const scale = Math.min(DPI / 72, MAX_SIDE_PX / Math.max(base.width, base.height));
        const canvas = await renderPage(page, { scale });
        const image = await canvasToBlob(canvas, "image/png");
        canvas.width = canvas.height = 0;
        page.cleanup();

        const { data: result } = await abortable(
          ocr.recognize(image, { pdfTitle: file.name, pdfTextOnly: true }, { pdf: true, text: true }),
          signal,
          killOcr,
        );
        if (result.pdf) layers.push({ index: i, pdf: new Uint8Array(result.pdf) });
        texts.push(result.text ?? "");
        done++;
        report(0);
      }
    } finally {
      killOcr();
      await close();
    }

    // The Greek model often reads a modern accent as a polytonic one (έ → ἐ); fix that.
    const greek = opts.languages.includes("ell");

    if (!layers.length) {
      throw new Error("Every page already has selectable text, so there’s nothing to OCR.");
    }

    const bytes = await withWorker<PdfOcrWorker, Uint8Array>(
      () => new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }),
      signal,
      (api) =>
        api.assemble(
          transfer(data, [data]),
          file.name,
          transfer(layers, layers.map((l) => l.pdf.buffer as ArrayBuffer)),
          greek,
        ),
    );

    const base = file.name.replace(/\.pdf$/i, "");
    const outputs: ProcessedFile[] = [{ name: `${base}-ocr.pdf`, blob: new Blob([bytes as BlobPart], { type: "application/pdf" }) }];
    if (opts.exportText) {
      const text = texts.map((t, i) => `--- Page ${i + 1} ---\n\n${(greek ? toMonotonic(t) : t).trim()}`).join("\n\n");
      outputs.push({ name: `${base}-ocr.txt`, blob: new Blob([text], { type: "text/plain;charset=utf-8" }) });
    }
    onProgress(100);
    return outputs;
  },
};
