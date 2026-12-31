// The one rule of every search field and drop-down list. Pure: browser, server and tests.

/** Lower case, without accents; apostrophes, hyphens and punctuation count as spaces. */
export const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .replace(/[^\p{L}\p{N}@]+/gu, " ")
    .trim();

/** Every typed word is somewhere in the text, in any order: « durand ju » finds « Jules Durand ». */
export function matchesWords(text: string, query: string): boolean {
  const folded = fold(text);
  // « 0612 » finds « 06 12 », « 35h » finds « 35 h ».
  const joined = folded.replaceAll(" ", "");
  return fold(query)
    .split(" ")
    .every((word) => folded.includes(word) || (/\d/.test(word) && joined.includes(word)));
}

/** What matches, the names that start with the typed words first. */
export function searchIn<T>(items: readonly T[], query: string, textOf: (item: T) => string): T[] {
  const found = items.filter((item) => matchesWords(textOf(item), query));
  const words = fold(query).split(" ");
  const starts = (item: T) => words.every((word) => ` ${fold(textOf(item))}`.includes(` ${word}`));
  return [...found.filter(starts), ...found.filter((item) => !starts(item))];
}
