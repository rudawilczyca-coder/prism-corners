import { describe, expect, it } from 'vitest';
import { cleanSignName, fitSignText, graphemes } from '../src/shared/sign-text';

// The name on the board by a lamp: how it is cleaned and fitted (pure; the browser only supplies the ruler).

/** A ruler: every character is 0.55 of the font size wide. */
const ruler = (text: string, size: number): number => graphemes(text).length * size * 0.55;
// A board face in canvas pixels, like the garden's: 450 × 128 of text room, sizes 32 … 83.
const BOX = { width: 450, height: 128, maxSize: 83, minSize: 32, lineHeight: 1.16, maxLines: 2 };
const fits = (lines: string[], size: number, box = BOX) => lines.every((l) => ruler(l, size) <= box.width + 1e-6);

describe('cleaning a name for the board', () => {
  it('keeps Polish letters, and composes accents written the long way', () => {
    expect(cleanSignName('Zażółć gęślą jaźń')).toBe('Zażółć gęślą jaźń');
    expect(cleanSignName('ĄĆĘŁŃÓŚŹŻ ąćęłńóśźż')).toBe('ĄĆĘŁŃÓŚŹŻ ąćęłńóśźż');
    const decomposed = 'Za\u0307z\u0307o\u0301łc\u0301'; // letters followed by combining dots and acutes
    expect(cleanSignName(decomposed)).toBe(decomposed.normalize('NFC'));
    expect(cleanSignName(decomposed)).toBe('Zȧżółć'.normalize('NFC'));
    expect(cleanSignName('z\u0307o\u0301')).toBe('żó');
    expect(graphemes('z\u0307o\u0301')).toHaveLength(2);
  });

  it('keeps other scripts and emoji as they are', () => {
    expect(cleanSignName('ことり')).toBe('ことり');
    expect(cleanSignName('Алёша')).toBe('Алёша');
    expect(cleanSignName('Mira 🌙')).toBe('Mira 🌙');
  });

  it('takes out what cannot be seen: controls, zero-width marks, direction overrides, line breaks', () => {
    expect(cleanSignName('Lu\u0000na\u0007')).toBe('Lu na');
    expect(cleanSignName('  Ember \n\t Rose  ')).toBe('Ember Rose');
    expect(cleanSignName('Ad\u200bam')).toBe('Ad am');
    expect(cleanSignName('\u202eevil\u202c name')).toBe('evil name');
    expect(cleanSignName('a\u2028b\u2029c')).toBe('a b c');
    expect(cleanSignName('\ufeffSol')).toBe('Sol');
    expect(cleanSignName('soft\u00adhyphen')).toBe('soft hyphen');
  });

  it('treats markup as the plain characters it is, and anything that is not a string as no name', () => {
    expect(cleanSignName('<img src=x onerror=alert(1)>')).toBe('<img src=x onerror=alert(1)>');
    expect(cleanSignName('&lt;b&gt; "quoted" \'single\'')).toBe('&lt;b&gt; "quoted" \'single\'');
    expect(cleanSignName(null)).toBe('');
    expect(cleanSignName(undefined)).toBe('');
    expect(cleanSignName(42)).toBe('');
    expect(cleanSignName({ toString: () => 'x' })).toBe('');
  });

  it('never keeps more than 80 characters', () => {
    expect(graphemes(cleanSignName('ż'.repeat(300)))).toHaveLength(80);
  });
});

describe('fitting a name on the board', () => {
  it('sets a short name on one line at the largest size', () => {
    const f = fitSignText('Sable', ruler, BOX);
    expect(f).toEqual({ lines: ['Sable'], size: 83, truncated: false });
  });

  it('paints nothing for an empty name', () => {
    expect(fitSignText('', ruler, BOX).lines).toEqual([]);
    expect(fitSignText('   \n ', ruler, BOX).lines).toEqual([]);
    expect(fitSignText(null, ruler, BOX).lines).toEqual([]);
  });

  it('shrinks a longer name until it fits on one line', () => {
    const f = fitSignText('Zażółć gęślą', ruler, BOX); // 12 characters: 83 px would need 548 px
    expect(f.lines).toEqual(['Zażółć gęślą']);
    expect(f.size).toBeLessThan(83);
    expect(f.size).toBeGreaterThanOrEqual(BOX.height / (2 * 1.16)); // still larger than two lines could be
    expect(ruler(f.lines[0], f.size)).toBeLessThanOrEqual(BOX.width);
    expect(f.truncated).toBe(false);
  });

  it('breaks a long name onto two lines at the space that balances them, rather than shrinking it to a whisper', () => {
    const f = fitSignText('Zażółć gęślą jaźń i jeszcze', ruler, BOX);
    expect(f.lines).toHaveLength(2);
    expect(f.lines.join(' ')).toBe('Zażółć gęślą jaźń i jeszcze');
    expect(f.lines).toEqual(['Zażółć gęślą', 'jaźń i jeszcze']);
    expect(fits(f.lines, f.size)).toBe(true);
    expect(2 * f.size * 1.16).toBeLessThanOrEqual(BOX.height + 1e-6);
    expect(f.size).toBeGreaterThan(BOX.minSize);
    expect(f.truncated).toBe(false);
  });

  it('does not start the second line with a dash', () => {
    const f = fitSignText('Demo Corner – Naparstnica', ruler, BOX);
    expect(f.lines).toEqual(['Demo Corner –', 'Naparstnica']);
    expect(fits(f.lines, f.size)).toBe(true);
    expect(fitSignText('Ember & Ash of the North', ruler, BOX).lines[1].startsWith('&')).toBe(false);
  });

  it('never uses more than two lines, never overflows the board, and says so with an ellipsis when a name is too long', () => {
    const long = 'The Most Honourable Lantern-Keeper Of The Furthest Northern Grove, Third Of That Name';
    const f = fitSignText(long, ruler, BOX);
    expect(f.lines).toHaveLength(2);
    expect(f.size).toBe(BOX.minSize);
    expect(f.truncated).toBe(true);
    expect(f.lines[1].endsWith('…')).toBe(true);
    expect(f.lines[0].endsWith('…')).toBe(false);
    expect(fits(f.lines, f.size)).toBe(true);
    expect(long.startsWith(f.lines[0])).toBe(true); // the first line is the start of the name, broken at a space
    expect(long[f.lines[0].length]).toBe(' ');
  });

  it('breaks a single very long word where the board ends', () => {
    const word = 'Ż'.repeat(70);
    const f = fitSignText(word, ruler, BOX);
    expect(f.lines).toHaveLength(2);
    expect(fits(f.lines, f.size)).toBe(true);
    expect(f.lines[1].endsWith('…')).toBe(true);
    expect(f.truncated).toBe(true);
    const shorter = fitSignText('Ż'.repeat(40), ruler, BOX); // fits on two lines at the smallest size: no ellipsis
    expect(shorter.lines).toHaveLength(2);
    expect(shorter.lines.join('')).toBe('Ż'.repeat(40));
    expect(shorter.truncated).toBe(false);
    expect(fits(shorter.lines, shorter.size)).toBe(true);
  });

  it('keeps to one line when asked to', () => {
    const f = fitSignText('Zażółć gęślą jaźń i jeszcze trochę', ruler, { ...BOX, maxLines: 1 });
    expect(f.lines).toHaveLength(1);
    expect(f.lines[0].endsWith('…')).toBe(true);
    expect(fits(f.lines, f.size)).toBe(true);
  });

  it('fits whatever it is given: every length from 1 to 80, with and without spaces', () => {
    for (let n = 1; n <= 80; n++) {
      for (const name of ['ł'.repeat(n), Array.from({ length: n }, (_, i) => (i % 6 === 5 ? ' ' : 'ą')).join('')]) {
        const f = fitSignText(name, ruler, BOX);
        if (!cleanSignName(name)) continue;
        expect(f.lines.length, name).toBeGreaterThanOrEqual(1);
        expect(f.lines.length, name).toBeLessThanOrEqual(2);
        expect(fits(f.lines, f.size), `${n}: ${f.lines.join(' / ')} @${f.size}`).toBe(true);
        expect(f.lines.length * f.size * 1.16, name).toBeLessThanOrEqual(BOX.height + 1e-6);
        expect(f.size).toBeGreaterThanOrEqual(BOX.minSize - 1e-6);
        expect(f.size).toBeLessThanOrEqual(BOX.maxSize + 1e-6);
        if (!f.truncated) expect(f.lines.join(' ').replace(/ /g, '')).toBe(cleanSignName(name).replace(/ /g, ''));
      }
    }
  });

  it('cleans the name before it measures it', () => {
    const f = fitSignText('\u202eMi\u0000ra\n', ruler, BOX);
    expect(f.lines).toEqual(['Mi ra']);
  });
});
