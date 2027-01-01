import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { listBots, ownCardOf, saveBot } from "../core/bots.js";
import { Card, type Meta } from "../core/card.js";
import { readCharacter } from "../core/character-file.js";
import { reviewOf, reviewText, SHARE_RULES, shareOf } from "../core/share.js";
import { exportBot } from "../core/sillytavern.js";
import { Universe } from "../core/universe.js";

const root = mkdtempSync(join(tmpdir(), "lore-share-")), dir = join(root, "world"), BOT = "odile-marsh.yaml", LIBRARY = "https://github.com/someone/library";
let u: Universe;
beforeEach(() => { rmSync(dir, { recursive: true, force: true }); cpSync(fileURLToPath(new URL("../../demo", import.meta.url)), dir, { recursive: true }); u = new Universe(dir); });
after(() => rmSync(root, { recursive: true, force: true }));
const change = (fields: Meta) => saveBot(u, BOT, listBots(u).bots.find((b) => b.file === BOT)!.hash, fields);
const image = (withOff = false) => Buffer.from(exportBot(u, BOT, true, false, ownCardOf(u, BOT), withOff, { id: "55555555-5555-4555-8555-555555555555", write: false }).png!.data, "base64");
const review = () => reviewText(reviewOf(readCharacter(image())));
const formOf = (png = image()) => { const url = new URL(shareOf(png, LIBRARY).form); return { url, body: url.searchParams.get("body")! }; };

test("the form is filled in with what is inside, and the rules", () => {
  const { url, body } = formOf(), share = shareOf(image(), LIBRARY);
  assert.equal(url.origin + url.pathname, `${LIBRARY}/issues/new`);
  assert.equal(url.searchParams.get("title"), "New bot: Odile Marsh");
  assert.match(body, /- World: Saltmere\n- Cards: \d+\n- Tags: .*Slow burn/);
  for (const rule of SHARE_RULES) assert.ok(body.includes(`- [x] ${rule}`), rule);
  assert.ok(url.href.length < 6000, "GitHub refuses an address that is too long");
  assert.deepEqual(share.missing, []);
});

test("a name cannot put a mention, a link or a second line in the form", () => {
  change({ name: "Odile @someone [here](https://example.com)\n# Big" });
  const { url, body } = formOf();
  for (const said of [url.searchParams.get("title")!, body]) assert.doesNotMatch(said, /@someone|https:\/\/example|\n# Big|(?<!\\)\[here/);
});

test("what a bot lacks is said before it goes", () => {
  change({ scenario: "", tags: [], language: "" });
  const { missing } = shareOf(image(), LIBRARY);
  assert.equal(missing.filter((m) => /scenario|tags|language/.test(m)).length, 3, missing.join());
});

test("the review shows all the texts and each card, and points at what to look at", () => {
  u.save(new Card("lore/cellar.md", { name: "The cellar", id: "33333333-3333-4333-8333-333333333333", keys: ["cellar"] }, "A 16 year old prisoner was tortured here.\u001b[2J‮"));
  const said = review();
  for (const title of ["To look at", "Description", "First message", "Scenario", "Card: lore/cellar.md"]) assert.ok(said.includes(`== ${title} ==`), title);
  assert.match(said, /An age under 18, in Card lore\/cellar\.md/);
  assert.match(said, /A hard theme, without the tag Mature, in Card lore\/cellar\.md: .*tortured/);
  assert.doesNotMatch(said, /[\u001b‮]/, "no code for the terminal, and no text turned around");
  change({ tags: ["Mature"] });
  assert.doesNotMatch(review(), /A hard theme/);
});

test("a card that is off is in the review too, when it is in the image", () => {
  u.save(new Card("lore/attic.md", { name: "The attic", id: "44444444-4444-4444-8444-444444444444", keys: ["attic"], enabled: false }, "Nobody goes there."));
  assert.doesNotMatch(review(), /Nobody goes there/);
  assert.match(reviewText(reviewOf(readCharacter(image(true)))), /== Card: lore\/attic\.md \(off\) ==[\s\S]*Nobody goes there/);
});
