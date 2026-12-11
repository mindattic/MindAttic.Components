/** A fuzzy match of a query against a text: higher scores are better, ranges are the matched [start, end) spans. */
export interface FuzzyMatch {
  readonly score: number;
  readonly ranges: readonly (readonly [number, number])[];
}

function isWordStart(text: string, index: number): boolean {
  if (index === 0) return true;
  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- index is a match position inside text and above 0.
  const before = text[index - 1]!;
  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- index is a match position inside text.
  const here = text[index]!;
  return /[\s\-_./:\\]/.test(before) || (before === before.toLowerCase() && here !== here.toLowerCase());
}

/**
 * Matches the query's characters, in order and ignoring case and spaces, against `text`. Undefined when they do not
 * all appear. Consecutive characters, word starts and an early first match score higher, so "op set" finds
 * "Open Settings" ahead of "Show Pinned Tabs".
 */
export function fuzzyMatch(query: string, text: string): FuzzyMatch | undefined {
  const needle = query.replace(/\s+/g, "").toLowerCase();
  if (needle === "") return { score: 0, ranges: [] };
  const haystack = text.toLowerCase();
  const fits = (from: number, start: number): boolean => {
    for (let i = start; i < needle.length; i++) {
      from = haystack.indexOf(needle.charAt(i), from);
      if (from < 0) return false;
      from++;
    }
    return true;
  };
  if (!fits(0, 0)) return undefined;
  const positions: number[] = [];
  let from = 0;
  for (let n = 0; n < needle.length; n++) {
    const char = needle.charAt(n);
    const first = haystack.indexOf(char, from);
    let found = first;
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- n > 0, so positions already holds entry n - 1.
    if (!(n > 0 && first === positions[n - 1]! + 1)) {
      for (let i = first; i >= 0; i = haystack.indexOf(char, i + 1)) {
        if (isWordStart(text, i) && fits(i + 1, n + 1)) {
          found = i;
          break;
        }
      }
    }
    positions.push(found);
    from = found + 1;
  }

  let score = 0;
  const ranges: [number, number][] = [];
  positions.forEach((position, index) => {
    const consecutive = index > 0 && positions[index - 1] === position - 1;
    score += 1 + (consecutive ? 5 : 0) + (isWordStart(text, position) ? 8 : 0);
    const last = ranges[ranges.length - 1];
    if (last?.[1] === position) last[1] = position + 1;
    else ranges.push([position, position + 1]);
  });
  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- the needle is not empty, so there is a first position.
  score -= positions[0]! * 0.5 + (text.length - needle.length) * 0.05;
  if (haystack.startsWith(needle)) score += 10;
  return { score, ranges };
}
