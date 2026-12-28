/** The tags of a bot, which SillyTavern has too: only to find it, the model does not get them. Also used by the page. */

export const TAGS = "tags";

/** The ones to choose from, in the order that they are shown. Free words would end with ten spellings of the same thing.
 * Adding one is easy. Removing one is not: it is in the images that people shared. */
export const BOT_TAGS = ["Fantasy", "Sci-fi", "Horror", "Mystery", "Romance", "Slow burn", "Adventure", "Slice of life", "Comedy", "Historical", "School", "Survival", "Mature"];

/** Only for the eye: never in a file, except for the pages that people read. */
const ICONS: Record<string, string> = { Fantasy: "🐉", "Sci-fi": "🚀", Horror: "👻", Mystery: "🔍", Romance: "❤️", "Slow burn": "🕯️", Adventure: "🧭", "Slice of life": "☕", Comedy: "😄", Historical: "📜", School: "🎒", Survival: "🏕️", Mature: "🔞" };
export const tagIcon = (tag: string) => ICONS[tag] ?? "";
/** Says who it is for, not what the story is. */
export const FOR_ADULTS = "Mature";

const keyOf = (tag: string) => tag.normalize("NFC").toLowerCase().replace(/[\s_-]+/g, "");
const LISTED = new Map(BOT_TAGS.map((tag) => [keyOf(tag), tag]));

/** The tags in this value, which may come from anywhere: those of the list, and the others as they are. "sci fi" is Sci-fi. */
export function tagsIn(value: unknown): { listed: string[]; others: string[] } {
  const all = (Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : []).filter((v) => typeof v === "string" || typeof v === "number").map((v) => String(v).trim()).filter(Boolean);
  const found = new Set(all.map((t) => LISTED.get(keyOf(t))));
  return { listed: BOT_TAGS.filter((t) => found.has(t)), others: [...new Set(all.filter((t) => !LISTED.has(keyOf(t))))] };
}
export const allTagsIn = (value: unknown) => { const { listed, others } = tagsIn(value); return [...listed, ...others]; };
