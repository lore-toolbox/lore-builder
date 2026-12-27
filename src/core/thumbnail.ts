/** A small JPEG of a PNG image, made without any other program: people look at a library without downloading its images. */
import { inflateSync } from "node:zlib";
import { chunksOf } from "./png.js";

const WIDTH = 300, MAX_HEIGHT = 600, QUALITY = 80, MAX_PIXELS = 40_000_000;

interface Pixels { width: number; height: number; /** Red, green and blue, on white. */ rgb: Uint8Array }

/** Undefined for the rare kinds that are not read here: interlaced, or too large. */
function readPng(png: Buffer): { width: number; height: number; row: (into: Uint8Array) => void } | undefined {
  const chunks = chunksOf(png), head = chunks[0]!.data;
  if (head.length < 13) return undefined;
  const width = head.readUInt32BE(0), height = head.readUInt32BE(4), depth = head[8]!, type = head[9]!, channels = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[type];
  if (!width || !height || width * height > MAX_PIXELS || !channels || head[12] !== 0 || ![1, 2, 4, 8, 16].includes(depth) || (depth < 8 && channels > 1)) return undefined;
  const size = Math.ceil(width * channels * depth / 8), step = Math.max(1, channels * depth / 8), palette = chunks.find((c) => c.type === "PLTE")?.data, clear = type === 3 ? chunks.find((c) => c.type === "tRNS")?.data : undefined;
  if (type === 3 && !palette) return undefined;
  const data = inflateSync(Buffer.concat(chunks.filter((c) => c.type === "IDAT").map((c) => c.data)), { maxOutputLength: (size + 1) * height + 1 });
  if (data.length < (size + 1) * height) return undefined;
  let line = new Uint8Array(size), above = new Uint8Array(size), at = 0;
  const wide = depth === 16 ? 2 : 1, max = (1 << Math.min(depth, 8)) - 1;
  return {
    width, height,
    row(into) {
      const filter = data[at++]!;
      [line, above] = [above, line];
      for (let i = 0; i < size; i++) {
        const left = i >= step ? line[i - step]! : 0, up = above[i]!, corner = i >= step ? above[i - step]! : 0;
        let guess = 0;
        if (filter === 1) guess = left;
        else if (filter === 2) guess = up;
        else if (filter === 3) guess = (left + up) >> 1;
        else if (filter === 4) {
          const p = left + up - corner, a = Math.abs(p - left), b = Math.abs(p - up), c = Math.abs(p - corner);
          guess = a <= b && a <= c ? left : b <= c ? up : corner;
        }
        line[i] = data[at++]! + guess;
      }
      for (let x = 0; x < width; x++) {
        let r: number, g: number, b: number, alpha = 255;
        if (channels === 1) {
          const v = depth >= 8 ? line[x * wide]! : (line[(x * depth) >> 3]! >> (8 - depth - ((x * depth) & 7))) & max;
          if (type === 3) { r = palette![v * 3] ?? 0; g = palette![v * 3 + 1] ?? 0; b = palette![v * 3 + 2] ?? 0; alpha = clear?.[v] ?? 255; }
          else r = g = b = depth >= 8 ? v : v * 255 / max;
        } else {
          const i = x * channels * wide;
          r = line[i]!;
          if (channels === 2) { g = b = r; alpha = line[i + wide]!; }
          else { g = line[i + wide]!; b = line[i + 2 * wide]!; if (channels === 4) alpha = line[i + 3 * wide]!; }
        }
        const white = 255 - alpha;
        into[x * 3] = (r * alpha) / 255 + white;
        into[x * 3 + 1] = (g * alpha) / 255 + white;
        into[x * 3 + 2] = (b * alpha) / 255 + white;
      }
    },
  };
}

/** Each pixel is the average of those that it stands for. A small image keeps its size. */
function shrink({ width, height, row }: NonNullable<ReturnType<typeof readPng>>): Pixels {
  const scale = Math.min(1, WIDTH / width, MAX_HEIGHT / height), w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
  const rgb = new Uint8Array(w * h * 3), line = new Uint8Array(width * 3), sums = new Float64Array(w * 3), counts = new Float64Array(w);
  for (let y = 0, to = 0; y < height; y++) {
    row(line);
    for (let x = 0; x < width; x++) {
      const at = Math.floor((x * w) / width);
      for (let c = 0; c < 3; c++) sums[at * 3 + c]! += line[x * 3 + c]!;
      counts[at]!++;
    }
    if (Math.floor(((y + 1) * h) / height) > to) {
      for (let i = 0; i < w * 3; i++) rgb[to * w * 3 + i] = Math.round(sums[i]! / counts[Math.floor(i / 3)]!);
      sums.fill(0); counts.fill(0); to++;
    }
  }
  return { width: w, height: h, rgb };
}

// The tables that the standard gives as examples (ITU T.81, annex K), as nearly every JPEG has them.
const bytes = (hex: string) => Uint8Array.from(Buffer.from(hex, "hex"));
const QUANT = ["100b0c0e0c0a100e0d0e1211101318281a181616183123251d283a333d3c3933383740485c4e404457453738506d51575f626768673e4d71797064785c656763",
  "1112121815182f1a1a2f634238426363636363636363636363636363636363636363636363636363636363636363636363636363636363636363636363636363"].map(bytes);
const HUFFMAN = ["00010501010101010100000000000000000102030405060708090a0b",
  "0002010303020403050504040000017d01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9fa",
  "00030101010101010101010000000000000102030405060708090a0b",
  "00020102040403040705040400010277000102031104052131061241510761711322328108144291a1b1c109233352f0156272d10a162434e125f11718191a262728292a35363738393a434445464748494a535455565758595a636465666768696a737475767778797a82838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae2e3e4e5e6e7e8e9eaf2f3f4f5f6f7f8f9fa"].map(bytes);
/** The place in a block of its values, from the coarsest to the finest. */
const ZIGZAG = Array.from({ length: 64 }, (_, i) => i).sort((a, b) => {
  const da = (a >> 3) + (a & 7), db = (b >> 3) + (b & 7);
  return da - db || (da & 1 ? (a >> 3) - (b >> 3) : (b >> 3) - (a >> 3));
});
const COS = Array.from({ length: 64 }, (_, i) => Math.cos(((2 * (i & 7) + 1) * (i >> 3) * Math.PI) / 16) * ((i >> 3) ? 0.5 : Math.SQRT1_2 / 2));

/** The code of each value, by its value. */
function codesOf(table: Uint8Array): [code: number, length: number][] {
  const codes: [number, number][] = [];
  for (let length = 1, code = 0, at = 16; length <= 16; length++, code <<= 1) for (let n = table[length - 1]!; n > 0; n--) codes[table[at++]!] = [code++, length];
  return codes;
}

function jpegOf({ width, height, rgb }: Pixels): Buffer {
  const quant = QUANT.map((t) => t.map((q) => Math.min(255, Math.max(1, Math.floor((q * (200 - 2 * QUALITY) + 50) / 100)))));
  const codes = HUFFMAN.map(codesOf), out: number[] = [0xff, 0xd8];
  const part = (marker: number, ...content: number[]) => { out.push(0xff, marker, (content.length + 2) >> 8, (content.length + 2) & 255, ...content); };
  part(0xe0, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0);
  quant.forEach((t, i) => part(0xdb, i, ...t));
  part(0xc0, 8, height >> 8, height & 255, width >> 8, width & 255, 3, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1);
  HUFFMAN.forEach((t, i) => part(0xc4, ((i & 1) << 4) | (i >> 1), ...t));
  part(0xda, 3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0);

  let waiting = 0, count = 0;
  const put = ([value, length]: readonly [number, number]) => {
    for (let i = length - 1; i >= 0; i--) {
      waiting = (waiting << 1) | ((value >> i) & 1);
      if (++count === 8) { out.push(waiting); if (waiting === 255) out.push(0); waiting = count = 0; }
    }
  };
  const block = new Float64Array(64), half = new Float64Array(64), last = [0, 0, 0];
  const bits = (v: number): [number, number] => { const length = 32 - Math.clz32(Math.abs(v)); return [v < 0 ? v + (1 << length) - 1 : v, length]; };
  for (let top = 0; top < height; top += 8) for (let left = 0; left < width; left += 8) for (let c = 0; c < 3; c++) {
    for (let i = 0; i < 64; i++) {
      const at = (Math.min(height - 1, top + (i >> 3)) * width + Math.min(width - 1, left + (i & 7))) * 3, r = rgb[at]!, g = rgb[at + 1]!, b = rgb[at + 2]!;
      block[i] = c === 0 ? 0.299 * r + 0.587 * g + 0.114 * b - 128 : c === 1 ? -0.168736 * r - 0.331264 * g + 0.5 * b : 0.5 * r - 0.418688 * g - 0.081312 * b;
    }
    for (let y = 0; y < 8; y++) for (let u = 0; u < 8; u++) { let sum = 0; for (let x = 0; x < 8; x++) sum += block[y * 8 + x]! * COS[u * 8 + x]!; half[y * 8 + u] = sum; }
    const values = ZIGZAG.map((place, i) => {
      const v = place >> 3, u = place & 7;
      let sum = 0;
      for (let y = 0; y < 8; y++) sum += half[y * 8 + u]! * COS[v * 8 + y]!;
      return Math.round(sum / quant[c ? 1 : 0]![i]!);
    });
    const dc = codes[c ? 2 : 0]!, ac = codes[c ? 3 : 1]!, step = bits(values[0]! - last[c]!);
    last[c] = values[0]!;
    put(dc[step[1]]!); put(step);
    let zeros = 0;
    for (let i = 1; i < 64; i++) {
      if (!values[i]) { zeros++; continue; }
      for (; zeros > 15; zeros -= 16) put(ac[0xf0]!);
      const value = bits(values[i]!);
      put(ac[(zeros << 4) | value[1]]!); put(value);
      zeros = 0;
    }
    if (zeros) put(ac[0]!);
  }
  if (count) put([(1 << (8 - count)) - 1, 8 - count]);
  out.push(0xff, 0xd9);
  return Buffer.from(out);
}

export const isJpeg = (file: Buffer) => file[0] === 0xff && file[1] === 0xd8 && file[2] === 0xff;

/** Always the same for the same image. Undefined if this kind of PNG cannot be read here. */
export function thumbnailOf(png: Buffer): Buffer | undefined {
  try { const image = readPng(png); return image && jpegOf(shrink(image)); }
  catch { return undefined; } // damaged
}
