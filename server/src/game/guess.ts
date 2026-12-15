/**
 * Guess comparison. Both the guess and the answer are normalised so that case,
 * accents, punctuation and spacing do not matter: "Ice-Cream!" matches "ice cream".
 */

/** Lower-cases, strips accents and reduces everything except letters and digits to single spaces. */
export function normalizeGuess(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Normalised form with spaces removed, used for comparison. */
function squash(text: string): string {
  return normalizeGuess(text).replace(/ /g, "");
}

export function isCorrectGuess(guess: string, answer: string): boolean {
  const g = squash(guess);
  return g.length > 0 && g === squash(answer);
}

/** True if the message contains the answer anywhere, e.g. "is it a cat?" for "cat". */
export function containsAnswer(message: string, answer: string): boolean {
  const a = squash(answer);
  return a.length > 0 && squash(message).includes(a);
}

/** One typo away (insert, delete or substitute) from an answer of at least 4 letters. */
export function isCloseGuess(guess: string, answer: string): boolean {
  const g = squash(guess);
  const a = squash(answer);
  if (a.length < 4 || g === a) return false;
  return withinOneEdit(g, a);
}

function withinOneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (a.length < b.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}
