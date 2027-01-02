/** The styles of images that the user gave a name to, for all the worlds. A world keeps the text of its style, and needs none of them. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LoreError } from "./card.js";
import { type ImageStyle, styleIn } from "./image-prompt.js";
import { settingsFolder } from "./settings-folder.js";
import { writeAtomic } from "./universe.js";

const MAX_NAME = 40, MAX_STYLES = 50;
const nameIn = (name: unknown) => (typeof name === "string" ? name : "").replace(/[\s\p{Cc}]+/gu, " ").trim().slice(0, MAX_NAME).trim();

export class StyleList {
  constructor(private readonly file = join(settingsFolder(), "image-styles.json")) {}

  list(): ImageStyle[] {
    let read: unknown;
    try { read = JSON.parse(readFileSync(this.file, "utf8"))?.styles; } catch { /* missing or damaged: none */ }
    return (Array.isArray(read) ? read : []).map((s) => ({ name: nameIn(s?.name), style: styleIn(s?.style) })).filter((s) => s.name && s.style);
  }
  private write(styles: ImageStyle[]): ImageStyle[] { writeAtomic(this.file, `${JSON.stringify({ styles }, null, 2)}\n`); return styles; }

  /** Keeps a style, in place of `was` if it is a change. Another one with this name, or the same one under another name, goes too. */
  save(name: unknown, style: unknown, was?: unknown): ImageStyle[] {
    const added = { name: nameIn(name), style: styleIn(style) }, low = added.name.toLowerCase();
    if (!added.style) throw new LoreError("Describe the style first.");
    if (!added.name) throw new LoreError("Give this style a name.");
    const others = this.list().filter((s) => s.name.toLowerCase() !== low && s.style !== added.style && s.style !== was);
    if (others.length >= MAX_STYLES) throw new LoreError("This list is full. Delete a style first.");
    return this.write([...others, added].sort((a, b) => a.name.localeCompare(b.name)));
  }

  remove(style: unknown): ImageStyle[] { return this.write(this.list().filter((s) => s.style !== style)); }
}
