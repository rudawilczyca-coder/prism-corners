// Server-side image checks. The browser already re-encodes pictures through a canvas
// (which drops EXIF/GPS), but we never trust that: here we
//   1. accept only JPEG / PNG / WebP by magic bytes (the declared type is ignored),
//   2. read the dimensions from the file itself,
//   3. strip metadata containers again (EXIF, XMP, IPTC, text chunks), keeping only
//      JPEG orientation so pictures sent without JavaScript are not turned sideways.

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_IMAGE_SIDE = 6000;

export interface CleanImage {
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
  ext: 'jpg' | 'png' | 'webp';
  bytes: Uint8Array;
  w: number;
  h: number;
}

export function sniff(b: Uint8Array): CleanImage['mime'] | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (
    b.length >= 8 &&
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
    b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a
  )
    return 'image/png';
  if (b.length >= 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return 'image/webp';
  return null;
}

/** Returns a cleaned image, or null if the bytes are not a well-formed JPEG/PNG/WebP. */
export function cleanImage(input: Uint8Array): CleanImage | null {
  const mime = sniff(input);
  try {
    if (mime === 'image/jpeg') return cleanJpeg(input);
    if (mime === 'image/png') return cleanPng(input);
    if (mime === 'image/webp') return cleanWebp(input);
  } catch {
    return null;
  }
  return null;
}

function ascii(b: Uint8Array, off: number, n: number): string {
  let s = '';
  for (let i = 0; i < n; i++) s += String.fromCharCode(b[off + i]);
  return s;
}

function concat(parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

// ---------- JPEG ----------

function cleanJpeg(b: Uint8Array): CleanImage | null {
  const parts: Uint8Array[] = [b.subarray(0, 2)];
  let w = 0;
  let h = 0;
  let orientation = 1;
  let i = 2;
  let sawScan = false;
  const kept: Uint8Array[] = [];
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker === 0xff) {
      i++; // fill byte
      continue;
    }
    if (marker === 0xda) {
      // Start of scan: the rest is entropy-coded image data.
      kept.push(b.subarray(i));
      sawScan = true;
      break;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      kept.push(b.subarray(i, i + 2));
      i += 2;
      continue;
    }
    const segLen = (b[i + 2] << 8) | b[i + 3];
    if (segLen < 2 || i + 2 + segLen > b.length) return null;
    const seg = b.subarray(i, i + 2 + segLen);
    const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof && segLen >= 7) {
      h = (b[i + 5] << 8) | b[i + 6];
      w = (b[i + 7] << 8) | b[i + 8];
    }
    const isApp = marker >= 0xe0 && marker <= 0xef;
    const isComment = marker === 0xfe;
    if (marker === 0xe1 && segLen >= 8 && ascii(b, i + 4, 4) === 'Exif') {
      orientation = readExifOrientation(b.subarray(i + 10, i + 2 + segLen)) || orientation;
    }
    // Keep JFIF (APP0), ICC profile (APP2) and Adobe colour info (APP14). Drop everything else in APPn + comments.
    const keep = !isComment && (!isApp || marker === 0xe0 || marker === 0xe2 || marker === 0xee);
    if (keep) kept.push(seg);
    i += 2 + segLen;
  }
  if (!sawScan || !w || !h) return null;
  if (orientation >= 2 && orientation <= 8) parts.push(orientationSegment(orientation));
  parts.push(...kept);
  if (orientation >= 5 && orientation <= 8) [w, h] = [h, w];
  return { mime: 'image/jpeg', ext: 'jpg', bytes: concat(parts), w, h };
}

/** Reads only the Orientation tag (0x0112) from IFD0 of a TIFF block. */
function readExifOrientation(t: Uint8Array): number {
  if (t.length < 14) return 0;
  const le = t[0] === 0x49 && t[1] === 0x49;
  const be = t[0] === 0x4d && t[1] === 0x4d;
  if (!le && !be) return 0;
  const u16 = (o: number) => (le ? t[o] | (t[o + 1] << 8) : (t[o] << 8) | t[o + 1]);
  const u32 = (o: number) =>
    le
      ? (t[o] | (t[o + 1] << 8) | (t[o + 2] << 16) | (t[o + 3] << 24)) >>> 0
      : ((t[o] << 24) | (t[o + 1] << 16) | (t[o + 2] << 8) | t[o + 3]) >>> 0;
  const ifd = u32(4);
  if (ifd + 2 > t.length) return 0;
  const n = u16(ifd);
  for (let k = 0; k < n; k++) {
    const e = ifd + 2 + k * 12;
    if (e + 12 > t.length) return 0;
    if (u16(e) === 0x0112) {
      const v = u16(e + 8);
      return v >= 1 && v <= 8 ? v : 0;
    }
  }
  return 0;
}

/** A minimal EXIF APP1 segment carrying nothing but the orientation. */
function orientationSegment(orientation: number): Uint8Array {
  // prettier-ignore
  return new Uint8Array([
    0xff, 0xe1, 0x00, 0x22,                         // APP1, length 34
    0x45, 0x78, 0x69, 0x66, 0x00, 0x00,             // "Exif\0\0"
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, // TIFF header, big-endian, IFD0 at 8
    0x00, 0x01,                                     // one entry
    0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, // Orientation, SHORT, count 1
    0x00, orientation, 0x00, 0x00,                  // value
    0x00, 0x00, 0x00, 0x00,                         // no next IFD
  ]);
}

// ---------- PNG ----------

const PNG_DROP = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);

function cleanPng(b: Uint8Array): CleanImage | null {
  const parts: Uint8Array[] = [b.subarray(0, 8)];
  let i = 8;
  let w = 0;
  let h = 0;
  let sawEnd = false;
  while (i + 12 <= b.length) {
    const length = ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
    const type = ascii(b, i + 4, 4);
    const end = i + 12 + length;
    if (end > b.length) return null;
    if (type === 'IHDR' && length >= 8) {
      w = ((b[i + 8] << 24) | (b[i + 9] << 16) | (b[i + 10] << 8) | b[i + 11]) >>> 0;
      h = ((b[i + 12] << 24) | (b[i + 13] << 16) | (b[i + 14] << 8) | b[i + 15]) >>> 0;
    }
    if (!PNG_DROP.has(type)) parts.push(b.subarray(i, end));
    i = end;
    if (type === 'IEND') {
      sawEnd = true;
      break; // anything after IEND is dropped
    }
  }
  if (!sawEnd || !w || !h) return null;
  return { mime: 'image/png', ext: 'png', bytes: concat(parts), w, h };
}

// ---------- WebP ----------

function cleanWebp(b: Uint8Array): CleanImage | null {
  const chunks: Uint8Array[] = [];
  let i = 12;
  let w = 0;
  let h = 0;
  while (i + 8 <= b.length) {
    const fourcc = ascii(b, i, 4);
    const size = (b[i + 4] | (b[i + 5] << 8) | (b[i + 6] << 16) | (b[i + 7] << 24)) >>> 0;
    const padded = size + (size & 1);
    const dataStart = i + 8;
    if (dataStart + size > b.length) return null;
    const end = Math.min(dataStart + padded, b.length);
    if (fourcc === 'EXIF' || fourcc === 'XMP ') {
      i = end;
      continue;
    }
    let chunk = b.subarray(i, end);
    if (fourcc === 'VP8X' && size >= 10) {
      chunk = chunk.slice();
      chunk[8] &= ~0x0c; // clear the "has EXIF" (0x08) and "has XMP" (0x04) flags
      w = 1 + (b[dataStart + 4] | (b[dataStart + 5] << 8) | (b[dataStart + 6] << 16));
      h = 1 + (b[dataStart + 7] | (b[dataStart + 8] << 8) | (b[dataStart + 9] << 16));
    } else if (fourcc === 'VP8 ' && size >= 10 && !w) {
      if (b[dataStart + 3] === 0x9d && b[dataStart + 4] === 0x01 && b[dataStart + 5] === 0x2a) {
        w = (b[dataStart + 6] | (b[dataStart + 7] << 8)) & 0x3fff;
        h = (b[dataStart + 8] | (b[dataStart + 9] << 8)) & 0x3fff;
      }
    } else if (fourcc === 'VP8L' && size >= 5 && !w && b[dataStart] === 0x2f) {
      const bits =
        (b[dataStart + 1] | (b[dataStart + 2] << 8) | (b[dataStart + 3] << 16) | (b[dataStart + 4] << 24)) >>> 0;
      w = 1 + (bits & 0x3fff);
      h = 1 + ((bits >>> 14) & 0x3fff);
    }
    if (chunk.length & 1) chunk = concat([chunk, new Uint8Array(1)]);
    chunks.push(chunk);
    i = end;
  }
  if (!w || !h || chunks.length === 0) return null;
  const body = concat(chunks);
  const header = new Uint8Array(12);
  header.set(b.subarray(0, 4), 0);
  const riffSize = body.length + 4;
  header[4] = riffSize & 0xff;
  header[5] = (riffSize >>> 8) & 0xff;
  header[6] = (riffSize >>> 16) & 0xff;
  header[7] = (riffSize >>> 24) & 0xff;
  header.set(b.subarray(8, 12), 8);
  return { mime: 'image/webp', ext: 'webp', bytes: concat([header, body]), w, h };
}
