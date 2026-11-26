import { describe, expect, it } from 'vitest';
import { cleanImage, sniff } from '../src/worker/images';
import { PNG_1PX, contains, jpegWithExif, webpWithExif } from './helpers';

describe('image checks (unit)', () => {
  it('recognises JPEG, PNG and WebP by their bytes, and nothing else', () => {
    expect(sniff(jpegWithExif())).toBe('image/jpeg');
    expect(sniff(PNG_1PX)).toBe('image/png');
    expect(sniff(webpWithExif())).toBe('image/webp');
    expect(sniff(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(sniff(new TextEncoder().encode('GIF89a..........'))).toBeNull();
    expect(sniff(new Uint8Array([0x25, 0x50, 0x44, 0x46]))).toBeNull(); // %PDF
  });

  it('strips EXIF, GPS and comments from a JPEG but keeps its orientation and size', () => {
    const src = jpegWithExif();
    expect(contains(src, 'GPS-SECRET')).toBe(true);
    const out = cleanImage(src)!;
    expect(out.mime).toBe('image/jpeg');
    expect(contains(out.bytes, 'GPS-SECRET')).toBe(false);
    expect(contains(out.bytes, 'COMMENT-SECRET')).toBe(false);
    expect(contains(out.bytes, 'JFIF')).toBe(true);
    // orientation 6 means the picture is shown rotated: width and height swap
    expect([out.w, out.h]).toEqual([30, 40]);
    // the minimal EXIF block we write back holds only the orientation
    const again = cleanImage(out.bytes)!;
    expect([again.w, again.h]).toEqual([30, 40]);
    expect(again.bytes.length).toBe(out.bytes.length);
  });

  it('strips EXIF and XMP chunks from a WebP and clears the header flags', () => {
    const out = cleanImage(webpWithExif())!;
    expect(out.mime).toBe('image/webp');
    expect([out.w, out.h]).toEqual([20, 10]);
    expect(contains(out.bytes, 'GPS-SECRET')).toBe(false);
    expect(contains(out.bytes, 'XMP-SECRET')).toBe(false);
    expect(out.bytes[20] & 0x0c).toBe(0);
    const riffSize = out.bytes[4] | (out.bytes[5] << 8) | (out.bytes[6] << 16) | (out.bytes[7] << 24);
    expect(riffSize).toBe(out.bytes.length - 8);
  });

  it('strips text chunks from a PNG and reads its size', () => {
    const text = new TextEncoder().encode('Comment\0PNG-SECRET');
    const chunk = new Uint8Array(12 + text.length);
    new DataView(chunk.buffer).setUint32(0, text.length);
    chunk.set(new TextEncoder().encode('tEXt'), 4);
    chunk.set(text, 8);
    const withText = new Uint8Array(PNG_1PX.length + chunk.length);
    withText.set(PNG_1PX.subarray(0, 33), 0); // signature + IHDR
    withText.set(chunk, 33);
    withText.set(PNG_1PX.subarray(33), 33 + chunk.length);
    expect(contains(withText, 'PNG-SECRET')).toBe(true);
    const out = cleanImage(withText)!;
    expect([out.w, out.h]).toEqual([1, 1]);
    expect(contains(out.bytes, 'PNG-SECRET')).toBe(false);
    expect(out.bytes.length).toBe(PNG_1PX.length);
  });

  it('rejects truncated or malformed files', () => {
    expect(cleanImage(jpegWithExif().subarray(0, 30))).toBeNull();
    expect(cleanImage(PNG_1PX.subarray(0, 40))).toBeNull();
    expect(cleanImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xff]))).toBeNull();
    expect(cleanImage(new Uint8Array(0))).toBeNull();
  });
});
