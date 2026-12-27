/** The drawing that stands for a bot without an image: a file must have one to hold a character. It is never the image of a bot. */
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { chunksOf } from "./png.js";

let drawing: Buffer | undefined, known: Buffer | undefined;
export const noImage = () => drawing ??= readFileSync(new URL("../../web/no-image.png", import.meta.url));

/** The colors of an image, row by row. Undefined if it is not of the same size and kind as the drawing. */
export function colorsOf(png: Buffer): Buffer | undefined {
  const chunks = chunksOf(png), head = chunks[0]!.data, size = chunksOf(noImage())[0]!.data;
  const channels = { 2: 3, 6: 4 }[head[9]!];
  if (!head.subarray(0, 9).equals(size.subarray(0, 9)) || !channels || head[12] !== 0) return undefined;
  const width = head.readUInt32BE(0), height = head.readUInt32BE(4), row = width * channels, total = (row + 1) * height;
  let raw: Buffer;
  try { raw = inflateSync(Buffer.concat(chunks.filter((c) => c.type === "IDAT").map((c) => c.data)), { maxOutputLength: total }); } catch { return undefined; }
  if (raw.length !== total) return undefined;
  const all = Buffer.alloc(row * height), colors = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (row + 1)]!;
    for (let x = 0; x < row; x++) {
      const at = y * row + x, left = x < channels ? 0 : all[at - channels]!, up = y ? all[at - row]! : 0, corner = y && x >= channels ? all[at - row - channels]! : 0;
      const p = left + up - corner, a = Math.abs(p - left), b = Math.abs(p - up), c = Math.abs(p - corner);
      const guess = filter === 1 ? left : filter === 2 ? up : filter === 3 ? (left + up) >> 1 : filter === 4 ? (a <= b && a <= c ? left : b <= c ? up : corner) : 0;
      all[at] = raw[y * (row + 1) + 1 + x]! + guess;
    }
  }
  for (let i = 0; i < width * height; i++) all.copy(colors, i * 3, i * channels, i * channels + 3);
  return colors;
}

/** Whether an image is this drawing. SillyTavern writes the images again, so the files differ, but not the colors. */
export function isNoImage(png: Buffer): boolean {
  const colors = colorsOf(png);
  return colors !== undefined && colors.equals(known ??= colorsOf(noImage())!);
}
