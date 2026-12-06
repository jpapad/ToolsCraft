import { expose, transfer } from "comlink";
import { addTextLayers, type TextLayer } from "./assemble";

const api = {
  async assemble(original: ArrayBuffer, name: string, layers: TextLayer[], monotonicGreek: boolean) {
    const bytes = await addTextLayers(original, name, layers, { monotonicGreek });
    return transfer(bytes, [bytes.buffer as ArrayBuffer]);
  },
};

export type PdfOcrWorker = typeof api;
expose(api);
