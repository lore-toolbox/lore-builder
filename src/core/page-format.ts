/** The page that presents a world to readers, in HTML or Markdown. Shared with the page of the tool, for its preview. */
import { LIST } from "./sections.js";

/** `true`: the author adds it later, a text keeps its place. A text: the name of a file in page/. For a bot, `true` is its own image if it has one. */
export type Picture = true | string;
export interface PageItem {
  /** The path of a card, or else the file of a bot. */
  card?: string; bot?: string;
  /** Written for the readers. Without it, the short description of the card, or the creator's notes of the bot. */
  text?: string;
  picture?: Picture;
}
/** What the author chose. Nothing goes in the page otherwise. */
export interface PageChoices {
  title?: string; intro?: string; picture?: Picture;
  items: PageItem[];
  /** The headings that the author changed, by their usual name. */
  headings?: Record<string, string>;
  /** Whether to leave out the link to this tool. */
  noCredit?: boolean;
  /** Whether the world has the page as its README, once published with git. */
  readme?: boolean;
}

/** What the page can take from the world. */
export interface PageSource {
  name: string;
  cards: { path: string; name: string; summary: string; label: string }[];
  bots: { file: string; name: string; notes: string; hasImage: boolean }[];
}

export type Block =
  | { kind: "title" | "heading" | "name"; text: string }
  | { kind: "text"; text: string }
  /** `file`: in page/, or the one of a bot. Without any, it is still to be added. */
  | { kind: "picture"; alt: string; file?: string; bot?: string }
  /** Where the README of a library speaks of a bot: a link to get it, what it is, and the bots that the page does not show. */
  | { kind: "bots"; part: "get" | "about" | "others"; bot: string }
  | { kind: "credit" };

export const BOTS_HEADING = "Who you chat with";
const OTHERS_HEADING = "More";
export const TOOL = "https://github.com/lore-toolbox/lore-builder";

/** A text of the world as readers should see it: without the lists of cards nor the placeholders of the chat. */
export const forReaders = (text: string, bot = "") => text.replace(new RegExp(LIST, "gi"), "")
  .replace(/\{\{char\}\}/gi, () => bot || "the character").replace(/\{\{user\}\}/gi, "you").replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();

/** An item with what it stands for. Undefined once the card or the bot is gone. */
export function resolve(item: PageItem, { cards, bots }: PageSource): { name: string; heading: string; usual: string; hasImage: boolean } | undefined {
  if (item.bot !== undefined) {
    const bot = bots.find((b) => b.file === item.bot);
    return bot && { name: bot.name, heading: BOTS_HEADING, usual: forReaders(bot.notes, bot.name), hasImage: bot.hasImage };
  }
  const card = cards.find((c) => c.path === item.card);
  return card && { name: card.name, heading: card.label === "Others" ? OTHERS_HEADING : card.label, usual: forReaders(card.summary), hasImage: false };
}

/** The usual names of the headings of the page, in order. */
export const headingsOf = ({ items }: PageChoices, source: PageSource) => [...new Set(items.flatMap((i) => resolve(i, source)?.heading ?? []))];

export function pageBlocks(choices: PageChoices, source: PageSource): Block[] {
  const title = choices.title?.trim() || source.name, blocks: Block[] = [{ kind: "title", text: title }];
  const add = (text: string | undefined) => { if (text?.trim()) blocks.push({ kind: "text", text: text.trim() }); };
  add(choices.intro);
  if (choices.picture) blocks.push({ kind: "picture", alt: `Map of ${title}`, ...(choices.picture !== true && { file: choices.picture }) });
  for (const heading of headingsOf(choices, source)) {
    blocks.push({ kind: "heading", text: choices.headings?.[heading]?.trim() || heading });
    for (const item of choices.items) {
      const found = resolve(item, source);
      if (found?.heading !== heading) continue;
      blocks.push({ kind: "name", text: found.name });
      if (item.picture) blocks.push({ kind: "picture", alt: found.name, ...(item.picture !== true ? { file: item.picture } : found.hasImage && { bot: item.bot! }) });
      if (item.bot !== undefined) blocks.push({ kind: "bots", part: "get", bot: item.bot });
      add(item.text?.trim() ? item.text : found.usual);
      if (item.bot !== undefined) blocks.push({ kind: "bots", part: "about", bot: item.bot });
    }
  }
  blocks.push({ kind: "bots", part: "others", bot: "" });
  if (!choices.noCredit) blocks.push({ kind: "credit" });
  return blocks;
}

type PictureBlock = Extract<Block, { kind: "picture" }>;
/** Where a picture is. Undefined for the ones to add: `missing` says if a text keeps their place. */
export interface Pictures { address: (picture: PictureBlock) => string | undefined; missing: "show" | "hide"; /** What to write in the places for the bots. Without it, they do not show. */ bots?: (part: "get" | "about" | "others", bot: string) => string }
/** For a site that keeps its own pictures. */
export const TO_ADD: Pictures = { address: () => undefined, missing: "show" };

export const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const marks = (html: string) => html.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>").replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
/** One line. Bold, italics and links to websites are the only marks. */
const lineToHtml = (line: string) => escapeHtml(line).split(/(\[[^\][\n]+\]\(https?:\/\/[^\s()]+\))/).map((part, i) => {
  if (i % 2 === 0) return marks(part);
  const [, text, address] = /^\[(.*)\]\((.*)\)$/.exec(part)!;
  return `<a href="${address}">${marks(text!)}</a>`;
}).join("");

const isPoint = (line: string) => /^\s*[-*]\s+\S/.test(line);
function textToHtml(text: string): string {
  const out: string[] = [];
  for (const part of text.split(/\n\s*\n/)) {
    let lines: string[] = [], points: string[] = [];
    const end = () => {
      if (lines.length) out.push(`<p>${lines.join("<br>")}</p>`);
      if (points.length) out.push(`<ul>${points.map((p) => `<li>${p}</li>`).join("")}</ul>`);
      lines = [];
      points = [];
    };
    for (const line of part.split("\n").filter((l) => l.trim())) {
      if (isPoint(line) ? lines.length : points.length) end();
      if (isPoint(line)) points.push(lineToHtml(line.replace(/^\s*[-*]\s+/, "")));
      else lines.push(lineToHtml(line.trim().replace(/^#+\s+(.*)$/, "**$1**")));
    }
    end();
  }
  return out.join("\n");
}

const TAGS = { title: "h1", heading: "h2", name: "h3" } as const;

/** Simple tags only: a site can remove the others. */
export function toHtml(blocks: Block[], { address, missing }: Pictures): string {
  return blocks.flatMap((b): string[] => {
    if (b.kind === "bots") return [];
    if (b.kind === "text") return [textToHtml(b.text)];
    if (b.kind === "credit") return [`<p><em>Made with <a href="${TOOL}">Lore Builder</a></em></p>`];
    if (b.kind !== "picture") return [`<${TAGS[b.kind]}>${escapeHtml(b.text)}</${TAGS[b.kind]}>`];
    const at = address(b);
    return at !== undefined ? [`<p><img src="${escapeHtml(at)}" alt="${escapeHtml(b.alt)}"></p>`] : missing === "show" ? [`<p>[Image: ${escapeHtml(b.alt)}]</p>`] : [];
  }).join("\n") + "\n";
}

export const plainMarkdown = (text: string) => text.replace(/[\\`*_[\]<>]/g, "\\$&");
const LEVELS = { title: "#", heading: "##", name: "###" } as const;

export const CREDIT = `*Made with [Lore Builder](${TOOL})*`;
/** As versions before 0.8 wrote it, when the repo was elsewhere. */
export const FORMER_CREDIT = "*Made with [Lore Builder](https://github.com/vmorsiani/lore-builder)*";
export function toMarkdown(blocks: Block[], { address, missing, bots }: Pictures): string {
  return blocks.flatMap((b): string[] => {
    if (b.kind === "credit") return [CREDIT];
    if (b.kind === "bots") return bots ? [bots(b.part, b.bot)] : [];
    // Two spaces keep a line break.
    if (b.kind === "text") {
      const lines = b.text.replace(/</g, "&lt;").split("\n").map((l) => l.trimEnd().replace(/^#+\s+(.*)$/, "**$1**"));
      return [lines.map((l, i) => {
        const next = lines[i + 1];
        return !l || !next ? l : isPoint(next) && !isPoint(l) ? `${l}\n` : isPoint(l) ? (isPoint(next) ? l : `${l}\n`) : `${l}  `;
      }).join("\n")];
    }
    if (b.kind !== "picture") return [`${LEVELS[b.kind]} ${plainMarkdown(b.text)}`];
    const at = address(b);
    return at !== undefined ? [`![${plainMarkdown(b.alt)}](${at.split("/").map(encodeURIComponent).join("/")})`] : missing === "show" ? [`[Image: ${b.alt.replace(/[[\]<]/g, "")}]`] : [];
  }).join("\n\n") + "\n";
}

const STYLE = `:root { color-scheme: light dark; font: 17px/1.6 Georgia, serif; }
body { max-width: 720px; margin: 0 auto; padding: 32px 20px; color: light-dark(#222, #e4e4e0); background: light-dark(#fbfaf7, #1a1b1c); }
h1, h2, h3 { line-height: 1.25; }
h2 { margin-top: 2em; padding-bottom: .2em; border-bottom: 1px solid light-dark(#d8d5cc, #3b3d3e); }
a { color: light-dark(#0f6b62, #6cc7ba); }
img { display: block; max-width: 100%; max-height: 80vh; margin: 0 auto; border-radius: 8px; }`;

/** A whole page, in one file. Only the pictures that are there show. */
export const toFile = (blocks: Block[], address: Pictures["address"]) => `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(blocks.flatMap((b) => (b.kind === "title" ? b.text : [])).join())}</title>
<style>
${STYLE}
</style>
</head>
<body>
${toHtml(blocks, { address, missing: "hide" })}</body>
</html>
`;
