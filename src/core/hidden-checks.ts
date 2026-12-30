/** The warnings of the checks that the author has read and accepts. They are kept in world.yaml, so they follow a copy of the world. */
import { existsSync, readFileSync } from "node:fs";
import { parseDocument } from "yaml";
import { type Card, LoreError } from "./card.js";
import type { Problem } from "./lint.js";
import { type Universe, writeAtomic } from "./universe.js";

const FIELD = "fine_checks";
/** How much longer a long text can get before its warning comes back: a small correction is not a new problem. */
const MARGIN = 1.1;

/** A warning, as it is written in world.yaml. */
export interface HiddenCheck { /** The name of the card, or else its file: a card that moves keeps its choices. */ card?: string; says: string; /** For a long text: its tokens. */ tokens?: number }
/** `mark` is what to give to hideCheck. Without it, the problem cannot be hidden. */
export type Check = Problem & { mark?: HiddenCheck };

const isSame = (a: HiddenCheck, b: HiddenCheck) => a.card === b.card && a.says === b.says;

function hiddenIn(universe: Universe): HiddenCheck[] {
  if (!existsSync(universe.settings)) return [];
  const raw = (parseDocument(readFileSync(universe.settings, "utf8")).toJS() ?? {}) as Record<string, unknown>, list = raw[FIELD];
  return (Array.isArray(list) ? list : []).flatMap((c) => (typeof c?.says === "string" ? [{ ...(c.card !== undefined && { card: String(c.card) }), says: c.says, ...(typeof c.tokens === "number" && { tokens: c.tokens }) }] : []));
}

/** Puts the warnings that are hidden apart. An error stops the export, and a card that is gone asks for an answer: they always show. */
export function sortChecks(universe: Universe, problems: Problem[], cards: Card[]): { shown: Check[]; hidden: Check[] } {
  const known = hiddenIn(universe), shown: Check[] = [], hidden: Check[] = [];
  for (const p of problems) {
    if (p.level === "error" || p.goneId !== undefined) { shown.push(p); continue; }
    const card = p.path === undefined ? undefined : cards.find((c) => c.rel === p.path)?.name ?? p.path;
    const mark: HiddenCheck = { ...(card !== undefined && { card }), says: p.tokens === undefined ? p.message : "long text", ...(p.tokens !== undefined && { tokens: p.tokens }) };
    const isHidden = known.some((k) => isSame(k, mark) && (mark.tokens === undefined || mark.tokens <= (k.tokens ?? 0) * MARGIN));
    (isHidden ? hidden : shown).push({ ...p, mark });
  }
  return { shown, hidden };
}

/** Hides a warning until what causes it changes, or shows it again. */
export function hideCheck(universe: Universe, { card, says, tokens }: HiddenCheck, show = false) {
  universe.config(); // refuses to touch an unreadable file
  if (typeof says !== "string" || !says) throw new LoreError("Give a warning.");
  const mark: HiddenCheck = { ...(typeof card === "string" && { card }), says, ...(typeof tokens === "number" && { tokens }) };
  const doc = parseDocument(readFileSync(universe.settings, "utf8")), next = hiddenIn(universe).filter((k) => !isSame(k, mark));
  if (!show) next.push(mark);
  if (!doc.contents) doc.contents = doc.createNode({}) as never;
  if (next.length) doc.set(FIELD, doc.createNode(next));
  else doc.delete(FIELD);
  writeAtomic(universe.settings, doc.toString({ lineWidth: 0 }));
}
