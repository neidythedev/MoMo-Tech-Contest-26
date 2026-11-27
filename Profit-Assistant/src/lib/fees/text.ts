const COMBINING_MARKS = /[̀-ͯ]/g;

/** Normalize Vietnamese text for matching: lowercase, letters/digits only, accents removed by default. */
export function normalizeVi(text: string, keepDiacritics = false): string {
  const lowered = text.normalize("NFC").toLowerCase();
  const base = keepDiacritics
    ? lowered
    : lowered.normalize("NFD").replace(COMBINING_MARKS, "").replace(/đ/g, "d");
  return base.replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function tokenize(text: string, keepDiacritics = false): string[] {
  const normalized = normalizeVi(text, keepDiacritics);
  return normalized === "" ? [] : normalized.split(" ");
}

/** Whether the text was typed with Vietnamese accents (then "bi" must not match "bị"). */
export function hasDiacritics(text: string): boolean {
  return normalizeVi(text, true) !== normalizeVi(text);
}
