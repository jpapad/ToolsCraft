"use client";

import { useState } from "react";
import { FileText, Languages } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ToolShell } from "@/components/shared/tool-shell";
import { cn } from "@/lib/utils";
import { pdfOcrMeta as meta } from "./meta";
import { pdfOcrProcessor, type OcrFormats, type OcrOptions } from "./processor";

const LANGUAGES = [
  { code: "ell", label: "Ελληνικά" },
  { code: "eng", label: "English" },
  { code: "deu", label: "Deutsch" },
  { code: "fra", label: "Français" },
  { code: "spa", label: "Español" },
  { code: "ita", label: "Italiano" },
  { code: "por", label: "Português" },
  { code: "nld", label: "Nederlands" },
  { code: "pol", label: "Polski" },
  { code: "ron", label: "Română" },
  { code: "tur", label: "Türkçe" },
  { code: "bul", label: "Български" },
  { code: "rus", label: "Русский" },
  { code: "ukr", label: "Українська" },
];

/**
 * Tesseract treats the first language as the main one. Putting non-Latin alphabets
 * (Greek, Cyrillic) first stops it from reading Greek words as look-alike Latin
 * letters (κόσμε → KOOUE), while Latin text is still recognized.
 */
const ORDER = ["ell", "bul", "rus", "ukr"];
const byPriority = (codes: string[]) =>
  [...codes].sort((a, b) => (ORDER.includes(b) ? 1 : 0) - (ORDER.includes(a) ? 1 : 0));

/** Greek speakers usually have Greek + English documents; everyone else starts with English. */
const defaultLanguages = () => (navigator.language?.toLowerCase().startsWith("el") ? ["ell", "eng"] : ["eng"]);

const FORMATS: { key: keyof OcrFormats; label: string; hint: string }[] = [
  { key: "pdf", label: "Searchable PDF", hint: "Looks the same, text can be searched and copied" },
  { key: "docx", label: "Word (.docx)", hint: "Editable, with headings and paragraphs" },
  { key: "md", label: "Markdown (.md)", hint: "For notes, wikis or AI tools" },
  { key: "txt", label: "Plain text (.txt)", hint: "Just the text" },
];

export default function PdfOcrTool() {
  const [o, setO] = useState<OcrOptions>(() => ({
    languages: defaultLanguages(),
    skipTextPages: true,
    formats: { pdf: true, docx: true, md: false, txt: false },
  }));
  const noFormat = !Object.values(o.formats).some(Boolean);
  const toggle = (code: string) =>
    setO((p) => ({
      ...p,
      languages: p.languages.includes(code) ? p.languages.filter((c) => c !== code) : [...p.languages, code],
    }));

  return (
    <ToolShell
      processor={pdfOcrProcessor}
      options={{ ...o, languages: byPriority(o.languages) }}
      accept={meta.accept}
      maxFiles={meta.maxFiles}
      maxSize={(meta.maxSizeMB ?? 200) * 1024 * 1024}
      concurrency={1}
      actionLabel="Run OCR"
      actionDisabled={!o.languages.length || noFormat}
      zipName="ocr-pdfs.zip"
      renderItemPreview={() => (
        <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-cat-pdf/10 text-cat-pdf">
          <FileText className="size-5" />
        </div>
      )}
      optionsPanel={
        <div className="space-y-5">
          <div className="space-y-2">
            <Label id="lang-label">Document language</Label>
            <div role="group" aria-labelledby="lang-label" className="flex flex-wrap gap-1.5">
              {LANGUAGES.map((l) => {
                const on = o.languages.includes(l.code);
                return (
                  <button
                    key={l.code}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(l.code)}
                    className={cn(
                      "rounded-md border px-2.5 py-1 text-sm transition-colors",
                      on ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted",
                    )}
                  >
                    {l.label}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">
              {!o.languages.length
                ? "Choose at least one language."
                : o.languages.includes("ell") && o.languages.length > 1
                  ? "Text in only Greek? Select just Ελληνικά for the best accuracy. Keep English for documents with emails, codes or English words."
                  : "Pick every language used in the document."}
            </p>
          </div>

          <div className="space-y-2 border-t pt-4">
            <Label id="format-label">Save as</Label>
            <div role="group" aria-labelledby="format-label" className="space-y-1.5">
              {FORMATS.map((f) => (
                <label
                  key={f.key}
                  className={cn(
                    "flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 transition-colors",
                    o.formats[f.key] ? "border-primary bg-primary/5" : "hover:bg-muted",
                  )}
                >
                  <Checkbox
                    checked={o.formats[f.key]}
                    onCheckedChange={(v) => setO((p) => ({ ...p, formats: { ...p.formats, [f.key]: v === true } }))}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="block text-sm font-medium">{f.label}</span>
                    <span className="block text-xs text-muted-foreground">{f.hint}</span>
                  </span>
                </label>
              ))}
            </div>
            {noFormat && <p className="text-xs text-destructive">Choose at least one format.</p>}
            <p className="text-xs text-muted-foreground">
              Word and Markdown keep the text and its structure, not the exact layout. Tables become plain paragraphs.
            </p>
          </div>

          <div className="flex items-center gap-2 border-t pt-4">
            <Switch id="skip" checked={o.skipTextPages} onCheckedChange={(skipTextPages) => setO((p) => ({ ...p, skipTextPages }))} />
            <Label htmlFor="skip">Use existing text where the PDF has it (faster)</Label>
          </div>

          <p className="flex gap-1.5 rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">
            <Languages className="mt-0.5 size-3.5 shrink-0" />
            The first run downloads each language’s data (2–4 MB), then it’s saved in your browser. OCR takes a few
            seconds per page.
          </p>
        </div>
      }
    />
  );
}
