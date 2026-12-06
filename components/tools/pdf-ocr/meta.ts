import { ScanText } from "lucide-react";
import type { ToolMeta } from "@/lib/tools/types";

export const pdfOcrMeta: ToolMeta = {
  slug: "ocr-pdf",
  name: "OCR PDF",
  tagline: "Make scanned PDFs searchable and copyable.",
  category: "pdf",
  icon: ScanText,
  status: "live",
  runtime: "client",
  accept: { "application/pdf": [".pdf"] },
  maxFiles: 10,
  maxSizeMB: 200,
  seo: {
    title: "OCR PDF — Make Scanned PDFs Searchable (Greek, English & more)",
    description:
      "Turn scanned PDFs into searchable documents you can copy text from. Supports Greek, English and many other languages. The pages look exactly the same, and your files never leave your browser.",
    keywords: ["ocr pdf", "searchable pdf", "scanned pdf to text", "pdf ocr greek", "extract text from scanned pdf"],
    howTo: [
      "Drop one or more scanned PDFs.",
      "Pick the languages the document is written in.",
      "Click “Run OCR” and download the searchable PDF, plus a text file if you want one.",
    ],
    faq: [
      {
        q: "Will my PDF look different?",
        a: "No. The recognized text is added as an invisible layer on top of each page, so the pages look exactly the same, but you can now search, select and copy the text.",
      },
      {
        q: "Which languages are supported?",
        a: "Greek, English, German, French, Spanish, Italian, Portuguese, Dutch, Russian, Turkish and more. Choose every language that appears in the document. For text in only one language, choosing just that one gives the best accuracy.",
      },
      {
        q: "Is my document uploaded?",
        a: "No. Text recognition (Tesseract) runs in your browser. Only the language data is downloaded the first time (2–4 MB per language), then it’s saved in your browser.",
      },
      {
        q: "How accurate is it?",
        a: "Clean scans at 200–300 DPI usually come out very accurate. Blurry photos, handwriting and unusual fonts produce more mistakes.",
      },
    ],
  },
};
