/**
 * Written links: what ties a card to another one, in a few words, such as "owes him money". They are on one of the two cards,
 * and the other one shows them too. Also used by the page. See follow-links.ts for the cards that move.
 */
import type { Meta } from "./card.js";

/** `to` is the path of the other card. */
export interface Link { to: string; text: string }

/** Stands for the sentences of the links in the text of a card, only between an export and an import. */
export const LINKS = "{{links}}";

const isLink = (v: unknown): v is Link => typeof v === "object" && v !== null && ["to", "text"].every((k) => typeof (v as Meta)[k] === "string");
export const isLinks = (v: unknown): v is Link[] => Array.isArray(v) && v.every(isLink);
/** The links in the header of a card. What was written there by hand and is not a link is left aside. */
export const linksOf = (meta: Meta): Link[] => (Array.isArray(meta.links) ? meta.links.filter(isLink) : []);

interface Named { name: string; keys: string[] }
/** Whether the words already say who it is, by its name or by a key that is a name too. */
function says(text: string, { name, keys }: Named): boolean {
  const isIn = (term: string) => term !== "" && new RegExp(`(?<![\\p{L}\\p{N}_])${term.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&")}(?![\\p{L}\\p{N}_])`, "u").test(text);
  return isIn(name.trim()) || keys.some((k) => /^\p{Lu}/u.test(k.trim()) && isIn(k.trim()));
}

/** What the model reads: "Odile Marsh owes him money (Bram Tillery)." Without words, there is nothing to say. */
export function sentenceOf(from: Named, to: Named, words: string): string {
  const text = words.split(/\s+/).filter(Boolean).join(" ");
  if (!text) return "";
  const [, said = "", end = ""] = /^(.*?)([.!?…]*)$/su.exec(text)!;
  return `${says(text, from) ? "" : `${from.name} `}${said.trimEnd()}${says(text, to) ? "" : ` (${to.name})`}${end || "."}`;
}

/** The links, once the cards moved. The same list if none of them did. */
export function followed(links: Link[], moved: Record<string, string>): Link[] {
  return links.some((l) => Object.hasOwn(moved, l.to)) ? links.map((l) => (Object.hasOwn(moved, l.to) ? { ...l, to: moved[l.to]! } : l)) : links;
}
