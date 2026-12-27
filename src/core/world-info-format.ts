/** Tells a World Info file of SillyTavern from the other JSON files. Also used by the page. */

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The entries of a World Info file, or of the lorebook of a character on its own. Undefined for anything else, such as an export of JanitorAI. */
export function entriesOf(raw: unknown): Record<string, unknown>[] | undefined {
  if (!isObject(raw)) return undefined;
  const book = isObject(raw.data) && raw.spec === "lorebook_v3" ? raw.data : raw, { entries } = book;
  if (typeof entries !== "object" || entries === null) return undefined;
  const all = Object.values(entries).filter(isObject);
  // JanitorAI has "key" too, but names its entries and says "enabled" and "insertion_order".
  const isOne = (e: Record<string, unknown>) => Array.isArray(e.keys) || (Array.isArray(e.key) && !("keysRaw" in e) && !("insertion_order" in e) && ("uid" in e || "disable" in e || "comment" in e));
  return all.length && all.every(isOne) ? all : undefined;
}

/** The name of a world, from the one of its file. */
export const worldNameOf = (file: string) => file.replace(/\.json$/i, "").replace(/ - SillyTavern(?: ?\(\d+\))?$/, "").trim();

/** A key like /ferr(y|ies)/i. */
export const isRegex = (key: string) => /^\/.+\/[a-z]*$/s.test(key);
