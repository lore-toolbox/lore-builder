/** The README files that this tool makes in a repo. A seal at the end tells them from the ones that someone wrote or changed. */
import { createHash } from "node:crypto";
import { tagIcon } from "./bot-tags.js";
import type { LibraryImage } from "./library.js";
import { byWorld } from "./library-index.js";
import { escapeHtml, plainMarkdown, TOOL } from "./page-format.js";

export const README = "README.md";
/** What a README is made from. One of a kind never takes the place of another. */
export type ReadmeKind = "page" | "library";
const SOURCES: Record<ReadmeKind, string> = { page: "the page of the world", library: "the images of this repo" };

const sum = (text: string) => createHash("sha256").update(text.trim()).digest("hex").slice(0, 16);
export const sealed = (text: string, kind: ReadmeKind) =>
  `${text.trim()}\n\n<!-- Made by Lore Builder from ${SOURCES[kind]}. If you change this file, Lore Builder leaves it as it is. ${sum(text)} -->\n`;

/** Whether a README was made here, and nobody changed it since. */
export function isOurReadme(text: string, kind: ReadmeKind): boolean {
  const lines = text.replace(/\r\n?/g, "\n"), m = /\n<!-- Made by Lore Builder from (.+)\. If you change this file, .* ([0-9a-f]{16}) -->\s*$/.exec(lines);
  return m !== null && m[1] === SOURCES[kind] && sum(lines.slice(0, m.index)) === m[2];
}

const addressOf = (path: string) => path.split("/").map(encodeURIComponent).join("/");
const inside = ({ world, cards }: LibraryImage) => [world, cards && `${cards} card${cards === 1 ? "" : "s"}`].filter(Boolean).join(", ");
const PER_ROW = 4, TAGS_IN_CELL = 5;

/** The page of a world, and the paths of the images that hold this world. */
export interface WorldPage { name: string; folder: string; images: Set<string> }

const withIcon = (tag: string) => `${tagIcon(tag)} ${tag}`.trim();

/** One for each image that has its own folder, and one at the root with all of them. `folderOf` gives the folder of an image, and `smallOf` its small picture. */
export function libraryReadmes(images: LibraryImage[], folderOf: (path: string) => string | undefined, smallOf: (path: string) => string | undefined = () => undefined, pages: WorldPage[] = []): Map<string, string> {
  const files = new Map<string, string>();
  if (!images.length && !pages.length) return files;
  for (const image of images) {
    const folder = folderOf(image.path), about = inside(image);
    if (folder === undefined) continue;
    files.set(`${folder}/${README}`, sealed([
      `# ${plainMarkdown(image.name)}`,
      `![${plainMarkdown(image.name)}](${addressOf(image.path.slice(folder.length + 1))})`,
      ...(about ? [`**${plainMarkdown(about)}**`] : []), ...(image.creator ? [`By ${plainMarkdown(image.creator)}`] : []),
      ...(image.tags?.length ? [`Tags: ${image.tags.map((t) => plainMarkdown(withIcon(t))).join(", ")}`] : []),
      ...(image.scenario ? [plainMarkdown(image.scenario)] : []),
      `The image holds the bot${image.hasTree ? " and its world" : image.cards ? " and its lorebook" : ""}. Download the PNG itself, not a copy of what the screen shows, then import it in SillyTavern or in [Lore Builder](${TOOL}).`,
    ].join("\n\n"), "library"));
  }
  const cell = (image: LibraryImage) => {
    const folder = folderOf(image.path), to = addressOf(folder ?? image.path), about = inside({ ...image, world: "" }); // the world is above
    return `<td align="center" valign="top" width="180"><a href="${escapeHtml(to)}"><img src="${escapeHtml(addressOf(smallOf(image.path) ?? image.path))}" alt="${escapeHtml(image.name)}" width="160"></a><br><strong>${escapeHtml(image.name)}</strong>${about ? `<br>${escapeHtml(about)}` : ""}${image.tags?.length ? `<br><sub>${escapeHtml(image.tags.slice(0, TAGS_IN_CELL).map(withIcon).join(", "))}${image.tags.length > TAGS_IN_CELL ? "…" : ""}</sub>` : ""}</td>`;
  };
  // Two worlds can have the same name: the one with a page has a title of its own.
  const worlds = new Map<string, { world: string; page?: WorldPage; bots: LibraryImage[] }>();
  for (const image of [...images].sort(byWorld)) {
    const { world, path } = image, page = pages.find((p) => p.images.has(path)), key = JSON.stringify([world, page?.folder]);
    worlds.set(key, { world, ...(page && { page }), bots: [...(worlds.get(key)?.bots ?? []), image] });
  }
  const groups = [...worlds.values(), ...pages.filter((p) => !images.some((i) => p.images.has(i.path))).map((page) => ({ world: page.name, page, bots: [] as LibraryImage[] }))]
    .sort((a, b) => Number(!a.world) - Number(!b.world) || a.world.localeCompare(b.world, "en"));
  const tables = groups.flatMap(({ world, page, bots }) => {
    if (page) world ||= page.name;
    const rows = Array.from({ length: Math.ceil(bots.length / PER_ROW) }, (_, i) => `<tr>\n${bots.slice(i * PER_ROW, (i + 1) * PER_ROW).map(cell).join("\n")}\n</tr>`);
    const title = page ? [`## [${plainMarkdown(world)}](${addressOf(page.folder)})`] : world ? [`## ${plainMarkdown(world)}`] : groups.length > 1 ? ["## Without a world"] : [];
    return [...title, ...(bots.length ? [`<table>\n${rows.join("\n")}\n</table>`] : [])];
  });
  files.set(README, sealed([
    "# Library", `Each image holds a bot, often with its world. Click one to open it.${pages.length ? " The name of a world with a link opens its page." : ""}`, ...tables,
    `To get them all in a grid, paste the address of this repo in [Lore Builder](${TOOL}), under **Get a world from a link**.`,
  ].join("\n\n"), "library"));
  return files;
}
