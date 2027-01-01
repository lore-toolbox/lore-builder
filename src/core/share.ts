/** A bot that its author proposes for the official library. Nothing is sent from here: the author sends the form on GitHub. */
import { languageName, languageOf } from "./bot-language.js";
import { BOT_FIELDS, GREETINGS } from "./bot-fields.js";
import { FOR_ADULTS, TAGS, tagsIn } from "./bot-tags.js";
import { type Character, type CharacterView, readCharacter, viewOf } from "./character-file.js";

/** What GitHub takes for an image in an issue. */
export const MAX_SHARED = 10_000_000;
export const SHARE_RULES = [
  "You have the right to share the image and the text.",
  "No real people.",
  "No nudity in the image.",
  "Nothing openly sexual in the text: the scenario, the first messages, the examples and the cards.",
  "Never anything sexual about a minor, or about a character who looks like one.",
  `Hard themes, such as war or captivity, are fine with the tag ${FOR_ADULTS}. Everything else is for all audiences.`,
];

export interface Share { inside: CharacterView; size: number; tags: string[]; language?: string; /** What the author may want to complete first. */ missing: string[]; rules: string[]; /** The form of GitHub, already filled in. */ form: string }

const text = (v: unknown) => (typeof v === "string" ? v : "");
/** On one line, with nothing that GitHub would read as a link, a mention or a mark. */
const plain = (v: string, max = 120) => {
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
    "**1. Drop the image here**, the PNG that Lore Builder just saved. Wait until its name is replaced by a link:", "", "", "",
    "**2. What is inside**", "", ...facts.map(([label, value]) => `- ${label}: ${plain(value!, 300)}`), "",
    "**3. The rules**", "", ...SHARE_RULES.map((rule) => `- [x] ${rule}`), "",
    "**Anything to add?** (optional)", "", "",
  ].join("\n");
  return { inside, size: image.length, tags, ...(language !== undefined && { language }), missing, rules: SHARE_RULES, form: `${library}/issues/new?${new URLSearchParams({ title: `New bot: ${plain(inside.name, 80)}`, body })}` };
}

/** Only words to look at, in context: they say nothing by themselves. */
const WATCHED: [about: string, words: RegExp][] = [
  ["May be sexual", /(?<!\p{L})(?:sex|sexual\w*|nsfw|naked|nude|nudity|breasts?|nipples?|genitals?|penis|vagina|erotic\w*|orgasms?|moan\w*|aroused|lust\w*|horny|sexuel\w*|nue?s?|seins?|érotique\w*|orgasme\w*|excitée?s?)(?!\p{L})/giu],
  ["May be about a minor", /(?<!\p{L})(?:child|children|underage|minor|teen\w*|schoolgirl|schoolboy|loli\w*|shota\w*|little girl|little boy|enfants?|mineure?s?|adolescente?s?|lycéen\w*|collégien\w*|fillette|gamine?s?)(?!\p{L})/giu],
  ["A hard theme", /(?<!\p{L})(?:rape\w*|tortur\w*|slave\w*|slavery|captive\w*|suicid\w*|murder\w*|abus\w*|kidnap\w*|viols?|violée?s?|esclav\w*|captifs?|captives?|meurtr\w*|enlèvement)(?!\p{L})/giu],
];
const AGES = /(?<!\p{L})(?:age|aged|âge|âgée? de)\s*:?\s*(\d{1,2})(?!\d)|(?<![\d.,])(\d{1,2})(?:[\s-]+(?:years?|yrs?)[\s-]+old|[\s-]*y\/?o(?!\p{L})|\s+ans(?!\p{L}))/giu;

/** Everything that a bot says, for the person who decides: nothing has to be imported. Plain text, since it comes from a stranger. */
export function reviewOf(character: Character): string {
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
  const block = (title: string, value: string) => `== ${title} ==\n${value.trim()}\n`;
  return safe([
    `${inside.name}, by ${inside.creator || "nobody"}`, `World: ${inside.world ?? "none"}, ${cards.length} cards`, `Tags: ${[...listed, ...others].join(", ") || "none"}`, `Language: ${code === undefined ? "not said" : languageName(code)}`, "",
    block("To look at", points.length ? points.map((p) => `- ${p}`).join("\n") : "Nothing found by itself. It still has to be read."),
    ...parts.map(([title, value]) => block(title, value)),
    ...cards.map((c) => block(`Card: ${c.rel}${inside.cards.find((v) => v.path === c.rel)?.isOff ? " (off)" : ""}`, `Name: ${c.name}\nKeys: ${c.keys.join(", ") || "none"}\n\n${c.body}`)),
  ].join("\n"));
}

const around = (said: string, at: number, length: number) => `“${said.slice(Math.max(0, at - 40), at + length + 40).replace(/\s+/g, " ").trim()}”`;
/** Without the codes that a terminal would obey, or that hide or turn a text around. */
const safe = (v: string) => v.replace(/\r\n?/g, "\n").replace(/[^\P{C}\n\t]/gu, "");
