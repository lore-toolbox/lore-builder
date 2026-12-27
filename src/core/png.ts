/** Puts a character inside a PNG image, where SillyTavern looks for it: a tEXt chunk named "chara" (character-card-parser.js). */
import { crc32 } from "node:zlib";
import { LoreError } from "./card.js";

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** What an image can say besides its pixels: another character, the prompt that made it, where it was taken. */
const HIDDEN = ["tEXt", "zTXt", "iTXt", "eXIf", "tIME"];

interface Chunk { type: string; data: Buffer }

export function chunksOf(png: Buffer): Chunk[] {
  const damaged = () => new LoreError("This PNG image is damaged.");
  if (!png.subarray(0, 8).equals(SIGNATURE)) throw new LoreError("This is not a PNG image.");
  const chunks: Chunk[] = [];
  for (let at = 8; ;) {
    if (at + 12 > png.length) throw damaged();
    const end = at + 8 + png.readUInt32BE(at);
    if (end + 4 > png.length) throw damaged();
    const type = png.toString("latin1", at + 4, at + 8);
    chunks.push({ type, data: png.subarray(at + 8, end) });
    if (type === "IEND") break;
    at = end + 4;
  }
  if (chunks[0]!.type !== "IHDR") throw damaged();
  return chunks;
}

function assemble(chunks: Chunk[]): Buffer {
  return Buffer.concat([SIGNATURE, ...chunks.flatMap(({ type, data }) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]), size = Buffer.alloc(4), sum = Buffer.alloc(4);
    size.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return [size, body, sum];
  })]);
}

/** The most an image can measure, on a side and in all, so that a small file cannot fill the memory of the browser. */
const MAX_SIDE = 12_000, MAX_PIXELS = 60_000_000;

/** The character inside an image, as JSON. Undefined without one. The newer format wins, as in SillyTavern. */
export function characterIn(png: Buffer): string | undefined {
  const chunks = chunksOf(png), size = chunks[0]!.data;
  if (size.length < 8) throw new LoreError("This PNG image is damaged.");
  const width = size.readUInt32BE(0), height = size.readUInt32BE(4);
  if (width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS) throw new LoreError("This image is too large.");
  const texts = new Map(chunks.filter((c) => c.type === "tEXt").map(({ data }) => {
    const end = data.indexOf(0);
    return [data.toString("latin1", 0, Math.max(end, 0)).toLowerCase(), data.subarray(end + 1)] as const;
  }));
  const found = texts.get("ccv3") ?? texts.get("chara");
  return found && Buffer.from(found.toString("latin1"), "base64").toString("utf8");
}

export const isPng = (file: Buffer) => file.subarray(0, 8).equals(SIGNATURE);

/** The image without anything hidden in it. Refuses a file that is not a whole PNG. */
export const cleanPng = (png: Buffer) => assemble(chunksOf(png).filter((c) => !HIDDEN.includes(c.type)));

/** The image with a character file inside, in place of anything that was hidden in it. */
export function withCharacter(png: Buffer, json: string): Buffer {
  const chunks = chunksOf(cleanPng(png));
  chunks.splice(-1, 0, { type: "tEXt", data: Buffer.from(`chara\0${Buffer.from(json, "utf8").toString("base64")}`, "latin1") });
  return assemble(chunks);
}
