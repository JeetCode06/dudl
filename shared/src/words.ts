import { containsProfanity } from "./profanity";

export const MIN_CUSTOM_WORDS = 3;
export const MAX_CUSTOM_WORDS = 500;
export const CUSTOM_WORD_MAX_LENGTH = 30;

/** Letters and digits, optionally separated by single spaces or hyphens: "ice cream", "yo-yo". */
const WORD_PATTERN = /^[a-z0-9]+(?:[ -][a-z0-9]+)*$/;

export interface ParsedWordList {
  /** Valid, de-duplicated words in their normalised form. */
  words: string[];
  /** Entries that were rejected, as typed. */
  invalid: string[];
}

/**
 * Parses a comma- or newline-separated word list. Words are lower-cased and
 * accents are removed so they can be matched by the guess checker. Entries
 * that cannot be matched, or that are profane, are reported as invalid.
 */
export function parseWordList(text: string): ParsedWordList {
  const words: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();

  for (const raw of text.split(/[,\n]/)) {
    const entry = raw.trim();
    if (!entry) continue;
    const word = entry
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/\s+/g, " ");
    if (word.length > CUSTOM_WORD_MAX_LENGTH || !WORD_PATTERN.test(word) || containsProfanity(word)) {
      invalid.push(entry);
      continue;
    }
    if (seen.has(word)) continue;
    seen.add(word);
    words.push(word);
  }
  return { words, invalid };
}
