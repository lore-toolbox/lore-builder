/** Reads a .charx: a character card V3 in a zip, with its pictures next to it. In the browser, so that the other pictures are neither unpacked nor sent. */
import { unzip } from "./zip.js";

export const isCharx = (name: string) => /\.charx$/i.test(name);

/** `image` is the main picture, of any kind. `left` counts the pictures and the other files that the card lists, and that stay out. */
export interface Charx { card: Blob; image?: Blob; left: number }

const MAX_CARD = 8_000_000, MAX_PICTURE = 30_000_000;
const text = (v: unknown) => (typeof v === "string" ? v : "");
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export async function readCharx(file: Blob): Promise<Charx> {
  const wrong = () => new Error("This .charx file is damaged, or has no character inside.");
  let card: Blob | undefined, raw: unknown;
  try {
    card = (await unzip(file, (path) => path === "card.json", MAX_CARD))[0]?.data;
    raw = JSON.parse((await card!.text()).replace(/^\uFEFF/, ""));
  } catch { throw wrong(); }
  const data = isObject(raw) && isObject(raw.data) ? raw.data : undefined;
  if (!card || !data) throw wrong();
  const assets = (Array.isArray(data.assets) ? data.assets : []).filter(isObject), icons = assets.filter((a) => a.type === "icon");
  const icon = icons.find((a) => a.name === "main") ?? icons[0], image = icon && await pictureAt(file, text(icon.uri));
  return { card, ...(image && { image }), left: assets.length - (image ? 1 : 0) };
}

/** A picture of the file. One that is only an address is not fetched: opening a file must not tell anyone. */
async function pictureAt(file: Blob, uri: string): Promise<Blob | undefined> {
  // The standard has the word with one d.
  const path = /^embedd?ed:\/\/(.+)$/s.exec(uri)?.[1], inside = /^data:image\/[\w.+-]+;base64,(.+)$/s.exec(uri)?.[1];
  try {
    if (path) return (await unzip(file, (p) => p === path, MAX_PICTURE))[0]?.data;
    if (inside) return new Blob([Uint8Array.from(atob(inside), (c) => c.charCodeAt(0))]);
  } catch { /* the character is worth more than its picture */ }
  return undefined;
}
