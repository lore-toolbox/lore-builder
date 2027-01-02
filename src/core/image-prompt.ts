/** A text to paste in an image tool, made from a card or a bot. Also used by the page. Private notes never come here. */
import { isOfType, LIST } from "./sections.js";

/** The look of an image. `name` is shown, and `style` goes in the prompt. */
export interface ImageStyle { name: string; style: string }
export const STYLES: ImageStyle[] = [
  { name: "Inked graphic novel", style: "graphic novel, ink lines with watercolor, muted colors" },
  { name: "Watercolor", style: "soft watercolor on paper, light and airy" },
  { name: "Oil painting", style: "classic oil painting, visible brush strokes, warm light" },
  { name: "Digital painting", style: "detailed digital painting, cinematic light" },
  { name: "Anime", style: "anime illustration, clean lines, soft shading" },
  { name: "Realistic photo", style: "realistic photo, natural light, shallow depth of field" },
  { name: "Pencil sketch", style: "pencil sketch on old paper, fine hatching" },
];
export const MAX_STYLE = 300;
/** On one line, since it is one in the prompt and in world.yaml. */
export const styleIn = (style: unknown) => (typeof style === "string" ? style.replace(/\s+/g, " ").trim().slice(0, MAX_STYLE) : "");

export interface Background { name: string; summary?: string; text: string }
export interface Subject {
  name: string;
  /** The world itself is a map, and a bot is a character. */
  kind: "world" | "card" | "bot";
  tags?: string[];
  summary?: string;
  text: string;
  /** What the world is like, for the time and the place. */
  setting?: string;
  /** For a person: where they are. */
  place?: Background;
  /** For a map: what is on it. */
  places?: string[];
}

const LONGEST = 900, SHORT = 300, PLACES = 12;
/** The world only gives the time, the place and the mood. What comes after is often its politics, which would put soldiers behind a cook. */
const SETTING = 220, SETTING_SENTENCES = 2;
const STYLE_LINE = /^Style:.*$/m, PLACE_LINE = /^Background:.*$/m;
/** How a part on the look of someone starts: "## Appearance", "**Appearance**: …" or "Appearance: …". */
const LOOK = /^[ \t]*(?:#{1,6}[ \t]*|[-*+][ \t]+)?(?:\*\*|__)?(?:physical |physique et )?(?:appearance|apparence|looks?|physique)\b[^\n:*_]{0,20}(?:\*\*|__|:)*[ \t]*/im;
const NEXT_PART = /\n[ \t]*(?:#{1,6}[ \t]|(?:[-+*][ \t]+)?(?:\*\*|__)[^*_\n]{1,40}(?:\*\*|__)[ \t]*:?|(?:\*\*|__)[^*_\n]{1,40}:(?:\*\*|__))/;

const sentencesOf = (text: string) => text.split(/(?<=[.!?…]["”»)]*)\s+(?=\S)/);
/** The whole sentences that fit. A first one that is too long is cut between two words. */
function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  let kept = "";
  for (const s of sentencesOf(text)) { if (kept.length + s.length + 1 > max) break; kept += `${kept && " "}${s}`; }
  return kept || `${text.slice(0, max).replace(/\s\S*$/, "")}…`;
}
/** How the description of the world starts, without what it says of the player. */
function around(setting: string, name = ""): string {
  const all = sentencesOf(plain(setting.replace(/\{\{user\}\}/gi, "\0"), name)).filter((s) => !s.includes("\0"));
  return cut(all.slice(0, SETTING_SENTENCES).join(" "), SETTING).replace(/^[\p{L} ]{1,20}:\s+/u, "");
}

/** Plain words: no list of cards, comment, heading or placeholder. */
function plain(text: string, name: string): string {
  const [first = "", ...others] = text.trim().split("\n"), bare = first.replace(/\([^()]*\)|[#*_]/g, "").replace(/^[\p{L} ]{1,20}:/u, "").replace(/:\s*$/, "").trim().toLowerCase();
  // Many texts start with their own name as a title, such as "Location: Harbor (Port)".
  return (name && bare === name.toLowerCase() ? others.join("\n") : text).replace(/<!--[\s\S]*?-->/g, "").replace(new RegExp(LIST, "gi"), "").replace(/\{\{char\}\}/gi, name).replace(/\{\{user\}\}/gi, "someone").replace(/\{\{[^{}]*\}\}/g, "")
    .replace(/^[ \t]*#{1,6}[ \t].*$/gm, "").replace(/\*\*|__/g, "").replace(/^[ \t]*[-*+][ \t]+/gm, "")
    // A label alone announced a list, and the name of the world is already told.
    .replace(/^[^\n:]{1,40}:[ \t]*$/gm, "").replace(/^(?:world|name|monde|nom)[ \u00a0]?:.*$/gim, "").replace(/^(?:setting|overview|description):[ \t]*/gim, "").replace(/\s+/g, " ").trim();
}

const sentence = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}${/[.!?…"”»)]$/.test(text) ? "" : "."}`;

/** What can be seen of a character: how it starts, then the part on its look. Without one, all of it. */
function looksOf(text: string, name: string): string {
  const at = LOOK.exec(text);
  if (!at) return cut(plain(text, name), LONGEST);
  const after = text.slice(at.index + at[0].length), end = NEXT_PART.exec(after), look = plain(after.slice(0, end?.index), name);
  if (!look) return cut(plain(text, name), LONGEST);
  const start = plain(text.slice(0, at.index), name);
  return [cut(start, SHORT), cut(look, LONGEST)].filter(Boolean).map(sentence).join(" ");
}

const placeLine = ({ name, summary, text }: Background) => `Background: ${[name, around(text, name) || around(summary ?? "")].filter(Boolean).map(sentence).join(" ")}`;

/** Whether someone is on the image: they can then be in a place of the world. */
export const isPersonal = ({ kind, tags = [] }: Pick<Subject, "kind" | "tags">) => kind === "bot" || (kind === "card" && isOfType(tags, "character"));

export function imagePrompt({ name, kind, tags = [], summary, text, setting, place, places = [] }: Subject, style = ""): string {
  const isPerson = isPersonal({ kind, tags }), isPlace = kind === "card" && isOfType(tags, "location");
  const shown = isPerson ? looksOf(text, name) : kind === "world" ? around(text, name) : cut(plain(text, name), LONGEST), world = around(setting ?? "");
  const what = kind === "world" ? `An illustrated map of ${name}, seen from above, in a wide 16:9 format.`
    : isPerson ? `A portrait of ${name}, one person, from the waist up, in a vertical 2:3 format.`
    : isPlace ? `A view of ${name}, a place, in a wide 3:2 format.`
    : isOfType(tags, "item") ? `${name}, an object, alone in the middle of the image, in a square format.`
    : `An illustration of ${name}, in a wide 3:2 format.`;
  return withStyle([what, [cut(plain(summary ?? "", name), SHORT), shown].filter(Boolean).map(sentence).join("\n"),
    places.length && `On the map: ${places.slice(0, PLACES).join(", ")}.`,
    isPerson && place && placeLine(place),
    world && `The world around: ${sentence(world)}`,
    kind === "world" ? "No text other than the names of the places." : "No text, no frame, no watermark."].filter(Boolean).join("\n\n"), style);
}

/** The same prompt in another place, or in none. What was written by hand stays. */
export function withPlace(prompt: string, place: Background | undefined): string {
  const line = place ? placeLine(place) : "";
  if (PLACE_LINE.test(prompt)) return prompt.replace(PLACE_LINE, () => line).replace(/\n{3,}/g, "\n\n").trim();
  if (!line) return prompt;
  const next = /^(?:The world around:|No text|Style:)/m.exec(prompt);
  return next ? `${prompt.slice(0, next.index)}${line}\n\n${prompt.slice(next.index)}` : `${prompt.trim()}\n\n${line}`;
}

/** The same prompt with another style. What was written by hand stays. */
export function withStyle(prompt: string, style: string): string {
  const line = styleIn(style) && `Style: ${styleIn(style)}.`.replace(/\.\.$/, ".");
  if (STYLE_LINE.test(prompt)) return prompt.replace(STYLE_LINE, () => line).trim();
  return line ? `${prompt.trim()}\n\n${line}` : prompt;
}
