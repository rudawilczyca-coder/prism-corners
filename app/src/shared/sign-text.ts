// Fitting a companion's name onto the board by its lamp. Pure: no DOM, no canvas. The caller supplies a
// way to measure text (a canvas in the browser, a ruler made of numbers in the tests).
//
// The name is treated as text and nothing else. It is drawn with fillText, never parsed, and anything that
// is not printable (control characters, zero-width characters, the bidirectional overrides people use to
// disguise text) is taken out first.

export interface SignFit {
  /** One or two lines, ready to draw. Empty when there is no name to paint. */
  lines: string[];
  /** Font size, in the same units as the box. */
  size: number;
  /** The name did not fit even at the smallest size, and ends in an ellipsis. */
  truncated: boolean;
}

export type Measure = (text: string, size: number) => number;

export interface SignBox {
  width: number;
  height: number;
  /** Largest and smallest font size to try. */
  maxSize: number;
  minSize: number;
  /** Line height as a multiple of the font size (default 1.18). */
  lineHeight?: number;
  /** 1 or 2 (default 2). */
  maxLines?: number;
}

const ELLIPSIS = '…';
const MAX_CHARS = 80; // the Worker allows a name 80 characters

/** Whole characters as a reader sees them (a letter with its accents, an emoji with its modifiers). */
export function graphemes(s: string): string[] {
  const Seg = (Intl as any)?.Segmenter;
  if (typeof Seg === 'function') {
    const out: string[] = [];
    for (const g of new Seg(undefined, { granularity: 'grapheme' }).segment(s)) out.push(g.segment);
    return out;
  }
  return Array.from(s);
}

/** A name as plain text for painting: composed (NFC), one line, nothing invisible, at most 80 characters. */
export function cleanSignName(name: unknown): string {
  if (typeof name !== 'string') return '';
  let s = name;
  try {
    s = s.normalize('NFC');
  } catch {}
  s = s
    // C0 and C1 controls, soft hyphen, zero-width and joiner marks, bidi embeddings / overrides / isolates,
    // line and paragraph separators, the BOM, the "tag" characters, the replacement specials
    .replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]|\udb40[\udc00-\udc7f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const g = graphemes(s);
  return g.length > MAX_CHARS ? g.slice(0, MAX_CHARS).join('').trim() : s;
}

/** A word that is only a dash, a dot, a slash or the like: it belongs at the end of a line, not at the start of the next. */
const isJoiner = (word: string): boolean => /^[-–—−·•|/&+~:;,.]+$/.test(word);

/**
 * The two-line split at a space that leaves the longer line shortest, or null when there is no space to
 * split at. Between two splits that are as good, the one that does not start the second line with a dash wins.
 */
function bestBreak(words: string[], measure: Measure, size: number): [string, string] | null {
  if (words.length < 2) return null;
  let best: [string, string] | null = null;
  let bestScore = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ');
    const b = words.slice(i).join(' ');
    const score = Math.max(measure(a, size), measure(b, size)) + (isJoiner(words[i]) ? size * 0.75 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = [a, b];
    }
  }
  return best;
}

/** As many whole characters of `text` as fit in `width`, and what is left over. */
function take(text: string, measure: Measure, size: number, width: number): [string, string] {
  const g = graphemes(text);
  let n = g.length;
  while (n > 1 && measure(g.slice(0, n).join('').trimEnd(), size) > width) n--;
  return [g.slice(0, n).join('').trimEnd(), g.slice(n).join('').trimStart()];
}

/**
 * Chooses the lines and the font size for a name on a board `width` by `height`.
 * Largest size first: one line if it fits, otherwise two (split at the space that balances them best).
 * A name that fits nowhere is set at the smallest size on the allowed lines and ends in an ellipsis.
 */
export function fitSignText(name: unknown, measure: Measure, box: SignBox): SignFit {
  const text = cleanSignName(name);
  const lh = box.lineHeight ?? 1.18;
  const maxLines = Math.max(1, Math.min(2, box.maxLines ?? 2));
  const minSize = Math.max(1, Math.min(box.minSize, box.maxSize));
  if (!text) return { lines: [], size: minSize, truncated: false };
  const words = text.split(' ');
  const oneMax = Math.min(box.maxSize, box.height / lh);
  const twoMax = Math.min(box.maxSize, box.height / (2 * lh));
  for (let size = oneMax; size >= minSize - 1e-9; size = size > minSize && size * 0.94 < minSize ? minSize : size * 0.94) {
    if (measure(text, size) <= box.width) return { lines: [text], size, truncated: false };
    if (maxLines >= 2 && size <= twoMax + 1e-9) {
      const two = bestBreak(words, measure, size);
      if (two && measure(two[0], size) <= box.width && measure(two[1], size) <= box.width) return { lines: two, size, truncated: false };
    }
    if (size <= minSize) break;
  }
  // It does not fit. Smallest size, as much as there is room for, and an ellipsis to say there was more.
  const size = Math.min(minSize, maxLines >= 2 ? Math.max(twoMax, 1) : oneMax);
  const lines: string[] = [];
  let rest = text;
  for (let i = 0; i < maxLines && rest; i++) {
    const last = i === maxLines - 1;
    if (measure(rest, size) <= box.width) {
      lines.push(rest);
      rest = '';
      break;
    }
    if (!last) {
      // Break at a space when the first word fits; a single very long word is broken where the board ends.
      let line = '';
      const ws = rest.split(' ');
      let used = 0;
      for (let k = 1; k <= ws.length; k++) {
        const cand = ws.slice(0, k).join(' ');
        if (measure(cand, size) > box.width) break;
        line = cand;
        used = k;
      }
      if (used) rest = ws.slice(used).join(' ');
      else [line, rest] = take(rest, measure, size, box.width);
      lines.push(line);
    } else {
      const g = graphemes(rest);
      let n = g.length;
      while (n > 0 && measure(g.slice(0, n).join('').trimEnd() + ELLIPSIS, size) > box.width) n--;
      lines.push(g.slice(0, n).join('').trimEnd() + ELLIPSIS);
      rest = 'x';
    }
  }
  return { lines, size, truncated: rest !== '' };
}
