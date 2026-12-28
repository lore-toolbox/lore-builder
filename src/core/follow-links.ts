/** Keeps the written links right when cards move, see links.ts. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Card, formatCard, parseCard } from "./card.js";
import { followed, linksOf } from "./links.js";
import type { Problem } from "./lint.js";
import { followNotesLinks, IN_TRASH, notesPaths, readSecretLinks, saveSecretLinks } from "./notes.js";
import { type Universe, writeAtomic } from "./universe.js";

/** The same card with its links to where the others are now, or nothing if it already has them. */
function withFollowed(card: Card, moved: Record<string, string>): Card | undefined {
  const links = linksOf(card.meta), now = followed(links, moved);
  return now === links ? undefined : new Card(card.rel, { ...card.meta, links: now }, card.body);
}

/** The links to the cards that moved follow them, also those of the cards in the trash can. */
export function followLinks(universe: Universe, moved: Record<string, string>) {
  if (!Object.keys(moved).length) return;
  for (const c of universe.load().cards) {
    const now = withFollowed(c, moved);
    if (now) universe.save(now);
  }
  for (const rel of notesPaths(universe)) {
    const links = readSecretLinks(universe, rel), now = followed(links, moved);
    if (now !== links) saveSecretLinks(universe, rel, now);
  }
  if (!existsSync(universe.trash)) return;
  for (const f of readdirSync(universe.trash, { recursive: true, withFileTypes: true })) {
    if (!f.isFile() || !/\.md(\.notes)?$/.test(f.name)) continue;
    const path = join(f.parentPath, f.name), text = readFileSync(path, "utf8");
    if (!/^links:/m.test(text)) continue;
    if (f.name.endsWith(IN_TRASH)) { followNotesLinks(path, moved); continue; }
    try {
      const now = withFollowed(parseCard(f.name, text), moved);
      if (now) writeAtomic(path, formatCard(now, text));
    } catch { /* damaged: it stays as it is */ }
  }
}

/** The links to a card that is not there any more. */
export function lostLinks(universe: Universe): Problem[] {
  const paths = new Set(universe.paths());
  return universe.load().cards.flatMap((c) => [...linksOf(c.meta), ...readSecretLinks(universe, c.rel)].filter((l) => !paths.has(l.to))
    .map((l) => ({ level: "warning" as const, path: c.rel, message: `its link${l.text ? ` "${l.text}"` : ""} goes to a card that is not there any more: ${l.to}. Put that card back, or remove the link` })));
}
