/**
 * The pictures of the cards, as they are: a PNG, a JPEG or a WebP, whose pixels never change. What a file can say besides
 * its picture is left out, because a world can be shared: where a photo was taken, the prompt that made it, a small video.
 */
import { LoreError } from "./card.js";
import { cleanPng, isPng } from "./png.js";

export type ImageType = "png" | "jpg" | "webp";

const isJpeg = (file: Buffer) => file[0] === 0xff && file[1] === 0xd8 && file[2] === 0xff;
const isWebp = (file: Buffer) => file.toString("latin1", 0, 4) === "RIFF" && file.toString("latin1", 8, 12) === "WEBP";
const damaged = () => new LoreError("This image is damaged.");

/** How a camera was held, from 1 (straight) to 8. It is in the EXIF of a photo, and the picture would lie on its side without it. */
function turnOf(exif: Buffer): number {
  const tiff = exif.subarray(6), isLittle = tiff.toString("latin1", 0, 2) === "II";
  const two = (at: number) => (isLittle ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at)), four = (at: number) => (isLittle ? tiff.readUInt32LE(at) : tiff.readUInt32BE(at));
  try {
    const start = four(4);
    for (let i = 0; i < two(start); i++) if (two(start + 2 + i * 12) === 0x0112) return two(start + 10 + i * 12);
  } catch { /* cut short: as if it did not say */ }
  return 1;
}
/** An EXIF that only says how the camera was held. */
const exifWith = (turn: number) => Buffer.from([0xff, 0xe1, 0, 34, ...Buffer.from("Exif\0\0MM\0*", "latin1"), 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, turn, 0, 0, 0, 0, 0, 0]);

function cleanJpeg(file: Buffer): Buffer {
  const parts: Buffer[] = [file.subarray(0, 2)];
  let turn = 1, hasPicture = false;
  for (let at = 2; ;) {
    while (file[at] === 0xff && file[at + 1] === 0xff) at++; // padding
    const marker = file[at + 1];
    if (file[at] !== 0xff || marker === undefined) throw damaged();
    // Anything after the end is something else, such as the video of a "live" photo.
    if (marker === 0xd9) { parts.push(file.subarray(at, at + 2)); break; }
    if (at + 4 > file.length) throw damaged();
    let end = at + 2 + file.readUInt16BE(at + 2);
    if (end > file.length || end < at + 4) throw damaged();
    const says = (start: string) => file.toString("latin1", at + 4, at + 4 + start.length) === start;
    if (marker === 0xda) {
      hasPicture = true;
      // The picture itself goes on until the next marker: a zero follows any other 0xff, and D0 to D7 are only pauses.
      while (end < file.length && !(file[end] === 0xff && file[end + 1] !== 0 && file[end + 1] !== 0xff && !(file[end + 1]! >= 0xd0 && file[end + 1]! <= 0xd7))) end++;
      if (end >= file.length) throw damaged();
    }
    if (marker === 0xe1 && says("Exif\0\0")) turn = turnOf(file.subarray(at + 4, end));
    // Kept: how to read the colors.
    const isHidden = marker === 0xfe || (marker >= 0xe1 && marker <= 0xef && marker !== 0xee && !(marker === 0xe2 && says("ICC_PROFILE\0")));
    if (!isHidden) parts.push(file.subarray(at, end));
    at = end;
  }
  if (!hasPicture) throw damaged();
  if (turn > 1 && turn <= 8) parts.splice(1, 0, exifWith(turn));
  return Buffer.concat(parts);
}

function cleanWebp(file: Buffer): Buffer {
  const parts: Buffer[] = [], last = Math.min(file.length, 8 + file.readUInt32LE(4));
  let hasPicture = false;
  for (let at = 12; at + 8 <= last;) {
    const type = file.toString("latin1", at, at + 4), size = file.readUInt32LE(at + 4), end = at + 8 + size + (size % 2);
    if (at + 8 + size > file.length) throw damaged();
    if (["VP8 ", "VP8L", "ANMF"].includes(type)) hasPicture = true;
    if (type !== "EXIF" && type !== "XMP ") {
      const chunk = Buffer.from(file.subarray(at, end));
      if (type === "VP8X" && size > 0) chunk[8]! &= ~0x0c; // it says which of them are there
      parts.push(chunk);
    }
    at = end;
  }
  if (!hasPicture) throw damaged();
  const body = Buffer.concat(parts), head = Buffer.from("RIFF\0\0\0\0WEBP", "latin1");
  head.writeUInt32LE(body.length + 4, 4);
  return Buffer.concat([head, body]);
}

/** The same picture, without anything hidden in its file. Refuses what is not a whole PNG, JPEG or WebP. */
export function cleanImage(file: Buffer): { type: ImageType; image: Buffer } {
  if (isPng(file)) return { type: "png", image: cleanPng(file) };
  if (isJpeg(file)) return { type: "jpg", image: cleanJpeg(file) };
  if (isWebp(file)) return { type: "webp", image: cleanWebp(file) };
  throw new LoreError("Give the image as a PNG, a JPEG or a WebP.");
}
