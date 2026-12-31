import { shortForm } from "./accents.js";
import { isByChance, isCutShort } from "./chance.js";
import { type Card, CHILDREN, DEFAULTS, FRIENDLY, tokens } from "./card.js";
import { childrenOf, render } from "./export.js";
import { isOfType, LIST, listOf, LOCATIONS, SECTIONS, sectionNamed } from "./sections.js";
import { closest } from "./similar.js";
import type { Config } from "./universe.js";

export interface Problem {
  level: "error" | "warning";
  path?: string;
  message: string;
  /** The id of a card that is gone: see acceptGone. */
  goneId?: string;
  /** Of a text that is too long. */
  tokens?: number;
}

export const showProblem = (p: Problem) => (p.path ? `${p.path}: ${p.message}` : p.message);

const KNOWN = new Set([...FRIENDLY, ...Object.keys(DEFAULTS)]);

/** Consistency checks on the cards, except reference ids (see ids.ts). */
export function lint(cards: Card[], config: Config): Problem[] {
  const problems: Problem[] = [];
  const idOwner = new Map<string, string>(), keyOwners = new Map<string, string[]>();
  for (const c of cards) {
    const error = (message: string) => problems.push({ level: "error", path: c.rel, message });
    const warn = (message: string) => problems.push({ level: "warning", path: c.rel, message });

    for (const k of Object.keys(c.meta)) if (!KNOWN.has(k)) warn(`unknown field "${k}"`);
    if (c.id) {
      if (idOwner.has(c.id)) error(`same id as ${idOwner.get(c.id)}`);
      idOwner.set(c.id, c.rel);
    }
    if (c.isDraft) continue; // unfinished by nature
    if (!c.isEntry) {
      if (!c.parent && !(c.isListed && c.summary)) warn("empty card, skipped by build");
      continue;
    }
    const squash = (s: string) => s.replace(/[\s,]+/g, "");
    if ((c.meta.keysRaw != null && squash(String(c.meta.keysRaw)) !== squash(c.allKeys.join()) && squash(String(c.meta.keysRaw)) !== squash(c.keys.join()))
      || (c.meta.keysecondaryRaw != null && squash(String(c.meta.keysecondaryRaw)) !== squash(c.allSecondary.join()) && squash(String(c.meta.keysecondaryRaw)) !== squash(c.secondary.join()))) {
      warn("keysRaw or keysecondaryRaw does not match the keys: remove it if you changed the keys by hand");
    }
    if (!c.keys.length && !c.constant && !c.isScripted) {
      if (c.triggersInSillyTavern) warn("no key: SillyTavern can trigger it, but JanitorAI never will");
      else error("no key, it will never trigger");
    }
    const t = tokens(render(c, cards));
    if (t > config.maxTokens) problems.push({ level: "warning", path: c.rel, message: `~${t} tokens (limit ${config.maxTokens})`, tokens: t });

    if (isCutShort(c.meta)) warn("in a group, SillyTavern makes it last for one reply only, because it also has a pause. Remove its group, its pause or its duration");

    const words = new Set(c.body.toLowerCase().match(/\p{L}{4,}/gu));
    for (const k of c.keys) {
      const low = k.toLowerCase();
      const owners = keyOwners.get(low) ?? [];
      // An event by chance takes the keys of the place where it happens, on purpose.
      if (!isByChance(c)) keyOwners.set(low, [...owners, c.rel]);
      if (config.genericKeys.has(low)) warn(`very generic key "${k}"`);
      if (!low.includes(" ") && low.length > 3 && !words.has(low)) {
        const near = closest(low, words, 0.88);
        if (near && !near.startsWith(low) && !low.startsWith(near)) {
          warn(`key "${k}", is it a typo? The text says "${near}"`);
        }
      }
    }
    for (const k of c.keys) {
      const low = shortForm(k)?.toLowerCase();
      if (low === undefined || c.keys.length === c.allKeys.length || c.keys.some((o) => o.toLowerCase() === low)) continue;
      if (config.genericKeys.has(low)) warn(`without its accents, the key "${k}" is the very generic "${low}". To only find it as it is written, untick "Also without accents" under its keys`);
      if (!isByChance(c)) keyOwners.set(low, [...keyOwners.get(low) ?? [], c.rel]);
    }
    if (c.logic === "not_any" || c.logic === "not_all") {
      for (const k of c.secondary) {
        if (config.genericKeys.has(k.toLowerCase())) warn(`very generic exclusion "${k}", it blocks the entry too often`);
      }
    }
    const inside = LIST.test(c.body) ? [] : childrenOf(c, cards);
    if (c.isWorld && inside.some((i) => i.dir === LOCATIONS)) warn(`there are locations but ${listOf("location")} is missing from the text`);
    if (!c.isWorld && inside.length) warn(`there are cards inside but ${CHILDREN} is missing from the text`);
    for (const placeholder of new Set(c.body.match(/\{\{\s*child[^{}]*\}\}/gi))) {
      const m = LIST.exec(placeholder), type = m?.[1]?.trim();
      if (!m) warn(`${placeholder} is not a list, write ${CHILDREN} or ${listOf("character")}`);
      else if (type !== undefined && !sectionNamed(type) && !cards.some((o) => isOfType(o.tags, type))) {
        const near = closest(type.toLowerCase(), SECTIONS.map((s) => s.tag), 0.75);
        warn(`${placeholder}: unknown type, so this list is empty${near ? `. Did you mean ${listOf(near)}?` : `. For example, write ${listOf("character")}`}`);
      }
    }
  }
  for (const [k, rels] of keyOwners) {
    if (rels.length > 1) problems.push({ level: "warning", message: `key "${k}" is shared: ${rels.join(", ")}` });
  }
  const paths = new Set(cards.map((c) => c.rel));
  for (const parent of new Set(cards.flatMap((c) => c.parent ?? []))) {
    if (!paths.has(parent)) problems.push({ level: "warning", message: `${parent} is missing, but there are cards inside it` });
  }
  return problems;
}
