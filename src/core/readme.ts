/** The README files that this tool makes in a repo. A seal at the end tells them from the ones that someone wrote or changed. */
import { createHash } from "node:crypto";
import { languageName } from "./bot-language.js";
import { tagIcon } from "./bot-tags.js";
import type { LibraryImage } from "./library.js";
import { byWorld } from "./library-index.js";
import { CREDIT, FORMER_CREDIT, escapeHtml, plainMarkdown, TOOL } from "./page-format.js";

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

/** What a README made here says, without its seal. */
const unsealed = (text: string) => text.replace(/\r\n?/g, "\n").replace(/\n<!-- Made by Lore Builder from .+ -->\s*$/, "").trim();

const GUIDE = "https://lore-toolbox.github.io/lore-builder/";
const addressOf = (path: string) => path.split("/").map(encodeURIComponent).join("/");
const cardsOf = ({ cards }: LibraryImage) => (cards ? `${cards} card${cards === 1 ? "" : "s"}` : "");
const PER_ROW = 4, TAGS_IN_CELL = 5;
const withIcon = (tag: string) => `${tagIcon(tag)} ${tag}`.trim();

/** A bot as a README shows it. `path` is from the folder of its world, and `file` is its file in the world, if it is known. */
export interface ShownBot { image: LibraryImage; path: string; file?: string }
/** A world in the gallery. Without a folder, its images are only shown. */
export interface ShownWorld { name: string; folder?: string; bots: LibraryImage[] }

type Part = "get" | "about" | "others";
const between = (part: Part, bot: string, text: string) => [`<!-- ${[part, encodeURIComponent(bot)].filter(Boolean).join(" ")} -->`, ...(text ? [text] : []), `<!-- /${part} -->`].join("\n\n");
/** In the page of a world, the place of what depends on the bots of the repo. It is filled each time one of them changes. */
export const placeFor = (part: Part, bot: string) => between(part, bot, "");

/** `raw` gives the file itself, on GitHub: its page would come first. */
const getLine = ({ image, path }: ShownBot) => [`[**Download this bot**](${addressOf(path)}?raw=true)`, cardsOf(image)].filter(Boolean).join(" · ");
const aboutText = ({ creator, tags, language, scenario }: LibraryImage) => [
  ...(creator ? [`By ${plainMarkdown(creator)}`] : []), ...(tags?.length ? [`Tags: ${tags.map((t) => plainMarkdown(withIcon(t))).join(", ")}`] : []), ...(language !== undefined ? [`Language: ${languageName(language)}`] : []), ...(scenario ? [`**Scenario:** ${plainMarkdown(scenario)}`] : []),
].join("\n\n");
const HOW = `Each bot is one PNG, which holds the character and its cards. Take it with **Download this bot**, not from a picture of this page. If your browser shows the image, save it as it is. Then import it in SillyTavern or in [Lore Builder](${TOOL}). JanitorAI takes the character from this PNG, but not its cards: add it to the library of Lore Builder, whose download button gives you both.`;
const wholeBot = (bot: ShownBot, level: string) => [`${level} ${plainMarkdown(bot.image.name)}`, `![${plainMarkdown(bot.image.name)}](${addressOf(bot.path)})`, getLine(bot), aboutText(bot.image)].filter(Boolean);

/** The README of a world without a page: its bots. */
export const worldReadme = (name: string, bots: ShownBot[]) => sealed([`# ${plainMarkdown(name) || "Bots without a world"}`, bots.length ? HOW : `The whole world is in the folder **source**, to open it in [Lore Builder](${TOOL}).`, ...bots.flatMap((b) => wholeBot(b, "##"))].join("\n\n"), "library");

/** The places for the bots in the page of version 0.7.0, which had none: under the name of each one. */
function withPlaces(text: string, bots: ShownBot[]): string {
  const parts = text.split("\n\n"), last = parts.length - 1;
  if (parts[last] === FORMER_CREDIT) parts[last] = CREDIT;
  for (const { image, file } of bots) {
    // A card can have the name of its bot. The bots come last.
    const at = file === undefined ? -1 : parts.lastIndexOf(`### ${plainMarkdown(image.name)}`);
    if (at < 0) continue;
    let end = at + 1;
    while (end < parts.length && !/^#{1,3} /.test(parts[end]!) && !(parts[end] === CREDIT && end === parts.length - 1)) end++;
    parts.splice(end, 0, placeFor("about", file!));
    parts.splice(at + (parts[at + 1]?.startsWith("![") ? 2 : 1), 0, placeFor("get", file!));
  }
  parts.splice(parts.at(-1) === CREDIT ? parts.length - 1 : parts.length, 0, placeFor("others", ""));
  return parts.join("\n\n");
}

/** The page of a world with the bots that are in the repo now: a link to get each one, and those that the page does not show. */
export function pageWithBots(readme: string, bots: ShownBot[]): string {
  const text = unsealed(readme), shown = new Set<ShownBot>();
  const filled = (/^<!-- others -->$/m.test(text) ? text : withPlaces(text, bots)).replace(/<!-- (get|about) (\S+) -->[\s\S]*?<!-- \/\1 -->/g, (_, part: Part, at: string) => {
    const bot = bots.find((b) => b.file !== undefined && encodeURIComponent(b.file) === at);
    if (bot) shown.add(bot);
    return between(part, "", bot ? (part === "get" ? getLine(bot) : aboutText(bot.image)) : "").replace(`<!-- ${part} -->`, () => `<!-- ${part} ${at} -->`);
  });
  const others = bots.filter((b) => !shown.has(b));
  return sealed(filled.replace(/<!-- others -->[\s\S]*?<!-- \/others -->/, () => between("others", "", bots.length ? [...(others.length ? ["## Bots of this world", ...others.flatMap((b) => wholeBot(b, "###"))] : []), HOW].join("\n\n") : "")), "page");
}

/** The place of a title in a page, as GitHub names it. */
const anchorOf = (title: string) => title.toLowerCase().replace(/[^\p{L}\p{N}\p{M}_ -]/gu, "").replace(/ /g, "-");

/** The README at the root of a library: all its bots, by world. `smallOf` gives the small picture of an image. */
export function galleryReadme(worlds: ShownWorld[], smallOf: (path: string) => string | undefined = () => undefined): string {
  // As in the page: with only one, there is nothing to tell apart.
  const hasLanguages = new Set(worlds.flatMap((w) => w.bots.flatMap((b) => b.language ?? []))).size > 1;
  const cell = (image: LibraryImage, folder: string | undefined) => {
    const to = folder === undefined ? addressOf(image.path) : `${addressOf(folder)}#${encodeURIComponent(anchorOf(image.name))}`, about = cardsOf(image);
    return `<td align="center" valign="top" width="180"><a href="${escapeHtml(to)}"><img src="${escapeHtml(addressOf(smallOf(image.path) ?? image.path))}" alt="${escapeHtml(image.name)}" width="160"></a><br><strong>${escapeHtml(image.name)}</strong>${about ? `<br>${escapeHtml(about)}` : ""}${image.tags?.length ? `<br><sub>${escapeHtml(image.tags.slice(0, TAGS_IN_CELL).map(withIcon).join(", "))}${image.tags.length > TAGS_IN_CELL ? "…" : ""}</sub>` : ""}${hasLanguages && image.language !== undefined ? `<br><sub>${escapeHtml(languageName(image.language))}</sub>` : ""}</td>`;
  };
  const tables = [...worlds].sort((a, b) => Number(!a.name) - Number(!b.name) || a.name.localeCompare(b.name, "en") || (a.folder ?? "").localeCompare(b.folder ?? "", "en")).flatMap(({ name, folder, bots }) => {
    const shown = [...bots].sort(byWorld), rows = Array.from({ length: Math.ceil(shown.length / PER_ROW) }, (_, i) => `<tr>\n${shown.slice(i * PER_ROW, (i + 1) * PER_ROW).map((b) => cell(b, folder)).join("\n")}\n</tr>`);
    const title = plainMarkdown(name) || "Without a world";
    return [`## ${folder === undefined ? title : `[${title}](${addressOf(folder)})`}`, ...(rows.length ? [`<table>\n${rows.join("\n")}\n</table>`] : [])];
  });
  return sealed([
    "# Library", "Each image is a bot, often with its world. Click one, or the name of its world, to read about it and to download it.", ...tables,
    `To see them all in a grid, paste the address of this repo in [Lore Builder](${TOOL}), under **Get a world from a link**. It is free: [try it in your browser](${GUIDE}demo/), or [read its guide](${GUIDE}).`,
  ].join("\n\n"), "library");
}
