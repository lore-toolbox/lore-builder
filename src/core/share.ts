/** A bot that its author proposes for the official library. Nothing is sent from here: the author sends the form on GitHub. */
import { LoreError } from "./card.js";
import { languageName, languageOf } from "./bot-language.js";
import { BOT_FIELDS, GREETINGS } from "./bot-fields.js";
import { FOR_ADULTS, TAGS, tagsIn } from "./bot-tags.js";
import { type Character, type CharacterView, readCharacter, viewOf } from "./character-file.js";
import { readCommunity } from "./libraries.js";

/** What GitHub takes for an image in an issue. */
export const MAX_SHARED = 10_000_000;
/** In the text of each form, hidden: the repo of the library then knows what it got. */
export const BOT_MARK = "<!-- lore-builder: a bot -->", LIBRARY_MARK = "<!-- lore-builder: a library -->";
export const SHARE_RULES = [
  "You have the right to share the image and the text.",
  "No real people.",
  "No nudity in the image.",
  "Nothing openly sexual in the text: the scenario, the first messages, the examples and the cards.",
  "Never anything sexual about a minor, or about a character who looks like one.",
  `Hard themes, such as war or captivity, are fine with the tag ${FOR_ADULTS}. Everything else is for all audiences.`,
];

export interface Share { inside: CharacterView; size: number; tags: string[]; language?: string; /** What the author may want to complete first. */ missing: string[]; rules: string[]; /** The form of GitHub, already filled in. */ form: string }

const line = (v: string) => v.replace(/\s+/g, " ").trim();
const text = (v: unknown) => (typeof v === "string" ? v : "");
/** On one line, with nothing that GitHub would read as a link, a mention or a mark. */
export const plain = (v: string, max = 120) => {
  const line = [...v.replace(/[\s\p{Cc}\p{Cf}]+/gu, " ").trim()], cut = line.length > max ? `${line.slice(0, max).join("")}…` : line.join("");
  return cut.replace(/[\\`*_[\]<>#|~!]/g, "\\$&").replace(/@/g, "@\u200b").replace(/:\/\//g, ":\u200b//");
};

/** `library`: the address of the official library. */
export function shareOf(image: Buffer, library: string): Share {
  const character = readCharacter(image), { fields } = character, inside = viewOf(character), { listed, others } = tagsIn(fields[TAGS]), code = languageOf(fields);
  const tags = [...listed, ...others], language = code === undefined ? undefined : languageName(code), has = (k: string) => text(fields[k]).trim() !== "";
  const missing = [
    !character.image && "It has no image of its own, only the drawing with a question mark.",
    !has("first_mes") && "It has no first message.",
    !has("scenario") && "It has no scenario, which the library shows under its image.",
    !listed.length && "It has no tags, which help to find it.",
    language === undefined && "It does not say its language.",
  ].filter((m) => m !== false);
  const facts = [["Bot", inside.name], ["World", inside.world ?? "none"], ["Cards", String(inside.cards.length)], ["Tags", tags.join(", ") || "none"], ["Language", language ?? "not said"], ["By", inside.creator || "(write the name to show)"]];
  const body = [
    BOT_MARK, "", "**1. Drop the image here**, the PNG that Lore Builder just saved. Wait until its name is replaced by a link:", "", "", "",
    "**2. What is inside**", "", ...facts.map(([label, value]) => `- ${label}: ${plain(value!, 300)}`), "",
    "**3. The rules**", "", ...SHARE_RULES.map((rule) => `- [x] ${rule}`), "",
    "**Anything to add?** (optional)", "", "",
  ].join("\n");
  return { inside, size: image.length, tags, ...(language !== undefined && { language }), missing, rules: SHARE_RULES, form: `${library}/issues/new?${new URLSearchParams({ title: `New bot: ${plain(inside.name, 80)}`, body })}` };
}

/** The form for a whole library, which stays in the repo of its author. */
export function libraryForm(link: unknown, name: unknown, library: string): { link: string; name: string; rules: string[]; form: string } {
  const [known] = readCommunity(JSON.stringify({ libraries: [{ link, name }] }));
  if (!known) throw new LoreError("This is not the address of a repo on GitHub.");
  const body = [LIBRARY_MARK, "", `- Library: ${known.link}`, `- Name: ${plain(known.name)}`, "", "**The rules, for every bot in it**", "", ...SHARE_RULES.map((rule) => `- [x] ${rule}`), "", "**Anything to add?** (optional)", "", ""].join("\n");
  return { ...known, rules: SHARE_RULES, form: `${library}/issues/new?${new URLSearchParams({ title: `New library: ${plain(known.name, 80)}`, body })}` };
}

/** Only words to look at, in context: they say nothing by themselves. */
const WATCHED: [about: string, words: RegExp][] = [
  ["May be sexual", /(?<!\p{L})(?:sex|sexual\w*|nsfw|naked|nude|nudity|breasts?|nipples?|genitals?|penis|vagina|erotic\w*|orgasms?|moan\w*|aroused|lust\w*|horny|sexuel\w*|nue?s?|seins?|érotique\w*|orgasme\w*|excitée?s?)(?!\p{L})/giu],
  ["May be about a minor", /(?<!\p{L})(?:child|children|underage|minor|teen\w*|schoolgirl|schoolboy|loli\w*|shota\w*|little girl|little boy|enfants?|mineure?s?|adolescente?s?|lycéen\w*|collégien\w*|fillette|gamine?s?)(?!\p{L})/giu],
  ["A hard theme", /(?<!\p{L})(?:rape\w*|tortur\w*|slave\w*|slavery|captive\w*|suicid\w*|murder\w*|abus\w*|kidnap\w*|viols?|violée?s?|esclav\w*|captifs?|captives?|meurtr\w*|enlèvement)(?!\p{L})/giu],
];
const AGES = /(?<!\p{L})(?:age|aged|âge|âgée? de)\s*:?\s*(\d{1,2})(?!\d)|(?<![\d.,])(\d{1,2})(?:[\s-]+(?:years?|yrs?)[\s-]+old|[\s-]*y\/?o(?!\p{L})|\s+ans(?!\p{L}))/giu;

export interface Review { title: string; facts: string[]; /** What to look at, in context. */ points: string[]; /** Every text, by its name. */ parts: [title: string, text: string][] }
/** Everything that a bot says, for the person who decides: nothing has to be imported. */
export function reviewOf(character: Character): Review {
  const { fields, world, flat, image, problem } = character, cards = world?.cards ?? flat, inside = viewOf(character), { listed, others } = tagsIn(fields[TAGS]), code = languageOf(fields);
  const greetings = Array.isArray(fields[GREETINGS]) ? fields[GREETINGS].map(text) : [], known = new Set(["name", "creator", TAGS, GREETINGS, ...BOT_FIELDS.map((f) => f.key)]);
  // The cards come below. What the tool keeps for itself is only shown where it says something else.
  const files = Object.entries(world?.shared.files ?? {}).filter(([path]) => !cards.some((c) => path.endsWith(c.rel))), own = Object.entries(world?.shared.bot.fields ?? {}).filter(([key, v]) => JSON.stringify(v) !== JSON.stringify(fields[key]));
  const parts: [string, string][] = [
    ...BOT_FIELDS.map((f): [string, string] => [f.label, text(fields[f.key])]), ...greetings.map((g, i): [string, string] => [`Other first message ${i + 1}`, g]),
    // Whatever has no name here is still shown, such as the levels, or the files of the world.
    ...Object.entries({ ...Object.fromEntries(Object.entries(fields).filter(([key]) => !known.has(key))), ...Object.fromEntries(files), ...Object.fromEntries(own.map(([key, v]) => [`${key}, kept by the tool`, v])) }).map(([key, v]): [string, string] => [`Also inside: ${key}`, typeof v === "string" ? v : JSON.stringify(v, null, 2) ?? ""]),
  ].filter(([, value]) => value.trim()) as [string, string][];
  const all: [string, string][] = [["Name", inside.name], ...parts, ...cards.map((c): [string, string] => [`Card ${c.rel}`, `${c.name}\n${c.keys.join(", ")}\n${c.body}\n${JSON.stringify(c.meta)}`])];
  const points: string[] = [];
  if (!image) points.push("No image of its own");
  if (problem) points.push(problem);
  if (inside.scripts.length) points.push(`Cards with a script: ${inside.scripts.join(", ")}`);
  for (const [where, full] of all) {
    const said = full.replace(/\{\{[^{}]*\}\}/g, ""); // {{children}} only means the cards below
    for (const found of said.matchAll(AGES)) if (Number(found[1] ?? found[2]) < 18) points.push(`An age under 18, in ${where}: ${around(said, found.index, found[0].length)}`);
    for (const [about, words] of WATCHED) {
      if (about === "A hard theme" && listed.includes(FOR_ADULTS)) continue;
      const hits = [...said.matchAll(words)];
      if (hits.length) points.push(`${about}${about === "A hard theme" ? `, without the tag ${FOR_ADULTS}` : ""}, in ${where}: ${hits.slice(0, 3).map((f) => around(said, f.index, f[0].length)).join(" | ")}${hits.length > 3 ? ` (and ${hits.length - 3} more)` : ""}`);
    }
  }
  return {
    title: safe(line(inside.name)), facts: [`By: ${inside.creator || "not said"}`, `World: ${inside.world ?? "none"}, ${cards.length} cards`, `Tags: ${[...listed, ...others].join(", ") || "none"}`, `Language: ${code === undefined ? "not said" : languageName(code)}`].map((f) => safe(line(f))),
    points: points.map((p) => safe(line(p))),
    parts: [...parts, ...cards.map((c): [string, string] => [`Card: ${c.rel}${inside.cards.find((v) => v.path === c.rel)?.isOff ? " (off)" : ""}`, `Name: ${c.name}\nKeys: ${c.keys.join(", ") || "none"}\n\n${c.body}`])].map(([title, value]) => [safe(line(title)), safe(value).trim()]),
  };
}
const NOTHING = "Nothing found by itself. It still has to be read.";
/** For a terminal. */
export const reviewText = ({ title, facts, points, parts }: Review) => [[title, ...facts].join("\n"), ...([["To look at", points.map((p) => `- ${p}`).join("\n") || NOTHING], ...parts] as [string, string][]).map(([name, text]) => `== ${name} ==\n${text}`)].join("\n\n") + "\n";

/** What GitHub takes in one comment is 65536. */
const MAX_COMMENT = 60_000, MAX_COMMENTS = 8;
/** In a block where nothing is active: no mention, link, image or HTML. */
function inert(text: string): string {
  const fence = "`".repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map(([run]) => run.length + 1)));
  return `${fence}text\n${text}\n${fence}`;
}
/** For comments on GitHub, where the texts come from a stranger. `before`: the version that the library has, to only show what changes. */
export function reviewComments(review: Review, { intro = [], last = "", before }: { /** Written by the tool, not by the stranger. */ intro?: string[]; last?: string; before?: Review } = {}): string[] {
  const old = new Map(before?.parts), isNew = ([title, text]: [string, string]) => old.get(title) !== text, shown = before ? review.parts.filter(isNew) : review.parts;
  const gone = before?.parts.filter(([title]) => !review.parts.some(([t]) => t === title)).map(([title]) => title) ?? [];
  const head = [`**${plain(review.title)}**`, "", ...review.facts.map((f) => `- ${plain(f, 400)}`), "", ...intro.flatMap((i) => [i, ""]),
    "**To look at**", "", inert((review.points.join("\n") || NOTHING).slice(0, 15_000)), "",
    ...(before ? [`**What changed:** ${shown.length} of ${review.parts.length} texts are new or different.`, ""] : []), ...(gone.length ? ["No longer there:", "", inert(gone.join("\n").slice(0, 5_000)), ""] : [])].join("\n");
  const comments = [head];
  let left = 0;
  for (const [title, text] of shown) {
    // A long text goes on in the next block.
    for (let at = 0; at < Math.max(1, text.length); at += 20_000) {
      const block = `\n<details><summary>${plain(title, 200)}${at ? " (next part)" : ""}</summary>\n\n${inert(text.slice(at, at + 20_000))}\n\n</details>\n`;
      if (comments.at(-1)!.length + block.length <= MAX_COMMENT - 2_000) comments[comments.length - 1] += block;
      else if (comments.length < MAX_COMMENTS) comments.push(block);
      else left++;
    }
  }
  if (left) comments[0] += `\n**${left} more texts do not fit here.** They are in the file of this run, under Actions.\n`;
  comments[comments.length - 1] += `\n${last}`;
  return comments;
}

const around = (said: string, at: number, length: number) => `“${said.slice(Math.max(0, at - 40), at + length + 40).replace(/\s+/g, " ").trim()}”`;
/** Without the codes that a terminal would obey, or that hide or turn a text around. */
const safe = (v: string) => v.replace(/\r\n?/g, "\n").replace(/[^\P{C}\n\t]/gu, "");
