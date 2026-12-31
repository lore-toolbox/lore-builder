/**
 * Keys that also work without their accents, for those who play on a phone: "forêt" also comes up for "foret".
 * Neither SillyTavern nor JanitorAI does it, so an export has the short form right after the key, and an import takes it out again.
 * Also used by the page.
 */
import { isRegex } from "./world-info-format.js";

/** On a card, false: its keys only count as they are written. */
export const WITHOUT_ACCENTS = "without_accents";

const JOINED: Record<string, string> = { œ: "oe", Œ: "Oe", æ: "ae", Æ: "Ae", ø: "o", Ø: "O", ł: "l", Ł: "L", ß: "ss" };
/** Only for Latin letters: in other alphabets, a mark can make another letter. */
const plain = (key: string) => key.normalize("NFC").replace(/\p{Script=Latin}/gu, (c) => JOINED[c] ?? c.normalize("NFD").replace(/\p{M}/gu, ""));

/** A key without its accents. Undefined if it has none, or if it is a regular expression. */
export function shortForm(key: string): string | undefined {
  if (typeof key !== "string" || isRegex(key)) return undefined; // a lorebook from elsewhere can have anything
  const short = plain(key);
  return short === key.normalize("NFC") ? undefined : short;
}

/** The keys of an export: each short form comes right after its key, unless it is already one of them. */
export function withShortForms(keys: string[]): string[] {
  const there = new Set(keys.map((k) => String(k).toLowerCase()));
  return keys.flatMap((k) => {
    const short = shortForm(k);
    if (short === undefined || there.has(short.toLowerCase())) return [k];
    there.add(short.toLowerCase());
    return [k, short];
  });
}

/** The keys of a card from those of an export. */
export const withoutShortForms = (keys: string[]) => keys.filter((k, i) => i === 0 || shortForm(keys[i - 1]!) !== k);

type Logic = "and_any" | "not_all" | "not_any" | "and_all";
/** Where all the secondary keys count together, a second form of one of them would change the answer. */
export const countsAlone = (logic: Logic) => logic === "and_any" || logic === "not_any";
