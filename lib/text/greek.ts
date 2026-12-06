const ACCENTS = /[\u0300\u0301\u0313\u0314\u0342]/; // varia, oxia/tonos, psili, dasia, perispomeni
const DIAERESIS = "\u0308";

/**
 * Turns one polytonic Greek letter (Greek Extended block, U+1F00–U+1FFF) into its
 * modern (monotonic) form: any accent or breathing becomes a tonos, the iota
 * subscript goes away, the diaeresis stays. Always returns exactly one character.
 *
 * OCR models read a modern tonos as a breathing or circumflex surprisingly often
 * (έ → ἐ, εί → εἶ), so for modern documents this restores the intended letter.
 */
export function toMonotonicChar(ch: string): string {
  const cp = ch.codePointAt(0) ?? 0;
  // OCR often reads Greek μ as the look-alike micro sign (µ), which breaks search.
  if (cp === 0xb5) return "μ";
  if (cp < 0x1f00 || cp > 0x1fff) return ch;
  const [base, ...marks] = ch.normalize("NFD");
  if (!base || !/\p{Script=Greek}/u.test(base)) return ch;
  const rest = marks.join("");
  const withMarks = (base + (ACCENTS.test(rest) ? "\u0301" : "") + (rest.includes(DIAERESIS) ? DIAERESIS : "")).normalize("NFC");
  // Letters that can't carry a tonos (e.g. ῥ) keep just their base letter.
  return [...withMarks].length === 1 ? withMarks : base;
}

export function toMonotonic(text: string): string {
  return text.replace(/[\u00b5\u1f00-\u1fff]/g, toMonotonicChar);
}

/**
 * Applies `toMonotonic` to text written as UTF-16BE hex strings (<03B51F36…>),
 * the way Tesseract writes its PDF text layer. Lengths never change, so word
 * positions stay exactly where they were.
 */
export function toMonotonicHex(content: string): string {
  return content.replace(/<([0-9A-Fa-f]+)>/g, (match, hex: string) => {
    if (hex.length % 4) return match;
    let changed = false;
    let out = "";
    for (let i = 0; i < hex.length; i += 4) {
      const unit = parseInt(hex.slice(i, i + 4), 16);
      const fixed = toMonotonicChar(String.fromCharCode(unit)).charCodeAt(0);
      if (fixed !== unit) changed = true;
      out += fixed.toString(16).toUpperCase().padStart(4, "0");
    }
    return changed ? `<${out}>` : match;
  });
}
