// Copies runtime assets that must be served as plain files (WASM, fonts) into public/vendor.
// Runs automatically before dev/build and after install.
import { cpSync, mkdirSync, rmSync } from "node:fs";

const out = "public/vendor";
rmSync(out, { recursive: true, force: true });
mkdirSync(`${out}/qpdf`, { recursive: true });

cpSync("node_modules/@neslinesli93/qpdf-wasm/dist/qpdf.wasm", `${out}/qpdf/qpdf.wasm`);
for (const dir of ["standard_fonts", "cmaps", "wasm", "iccs"]) {
  cpSync(`node_modules/pdfjs-dist/${dir}`, `${out}/pdfjs/${dir}`, { recursive: true });
}
// Tesseract OCR: its web worker and the LSTM WASM builds (it picks SIMD/relaxed-SIMD at runtime).
mkdirSync(`${out}/tesseract`, { recursive: true });
cpSync("node_modules/tesseract.js/dist/worker.min.js", `${out}/tesseract/worker.min.js`);
for (const variant of ["", "-simd", "-relaxedsimd"]) {
  const file = `tesseract-core${variant}-lstm.wasm.js`;
  cpSync(`node_modules/tesseract.js-core/${file}`, `${out}/tesseract/${file}`);
}

console.log("vendor assets copied to", out);
