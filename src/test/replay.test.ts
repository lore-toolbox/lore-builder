import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { readChat } from "../core/chat.js";
import { beforeReplies, replay, type ReplayRequest } from "../core/replay.js";
import { simulate } from "../core/sim.js";
import { Universe } from "../core/universe.js";

const DEMO = fileURLToPath(new URL("../../demo", import.meta.url)), dir = mkdtempSync(join(tmpdir(), "lore-replay-"));
after(() => rmSync(dir, { recursive: true, force: true }));
let made = 0;
function world(cards: Record<string, string>) {
  const u = new Universe(join(dir, `w-${++made}`));
  writeFileSync((mkdirSync(u.root, { recursive: true }), u.settings), "name: Test\n");
  for (const [name, text] of Object.entries(cards)) { const file = u.file(`lore/${name}.md`); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, `---\nname: ${name}\n${text.replace("|", "\n---\n")}\n`); }
  return u;
}
const chat = (...texts: string[]) => texts.map((text, i) => ({ name: i % 2 ? "Bo" : "Ana", isUser: i % 2 === 0, text }));
const played = (u: Universe, request: ReplayRequest) => replay(u, request).turns.map((t) => t.cards.map((c) => `${c.path.slice(5, -3)}${c.out ? ` ${c.out}` : ""}`).sort().join(", "));

test("each reply has the cards that the last messages call", () => {
  const u = world({ bell: "keys: [bell]|Rings.", fog: "keys: [fog]\nsecondary: [night]|Grey.", sky: "constant: true\nkeys: []|Blue.", tide: "keys: [tide]|High.", off: "enabled: false\nkeys: [bell]|No.", never: "keys: [bell]\nprobability: 0|No.", late: "keys: [bell]\nminMessages: 3|Late." });
  const messages = chat("The bell and the fog", "Yes.", "And?", "A night.", "Hm");
  assert.deepEqual(beforeReplies(messages), [0, 2, 4]);
  assert.deepEqual(played(u, { messages }), ["bell, fog blocked, sky", "sky", "sky"]);
  assert.deepEqual(played(u, { messages, depth: 3 }), ["bell, fog blocked, sky", "bell, fog blocked, late, sky", "sky"]);
  assert.deepEqual(played(u, { messages, depth: 9 })[2], "bell, fog, late, sky");
  assert.deepEqual(played(u, { messages, depth: 0 }), ["sky", "sky", "sky"]);
  const { cards, turns } = replay(u, { messages, depth: 3 }), of = (name: string) => cards.find((c) => c.name === name)!;
  assert.deepEqual([of("bell").used, of("bell").keys, of("fog").blocked, of("tide").used, cards.some((c) => c.name === "off")], [2, [["bell", 2]], 2, 0, false]);
  assert.deepEqual(turns[1]!.cards.find((c) => c.path.includes("bell"))!.calls, [{ key: "bell", message: 0 }]);
  // With one message searched, it is what the simulator says.
  for (const text of ["bell", "fog, night", "tide bell"]) assert.deepEqual(played(u, { messages: chat(text), depth: 1 })[0]!.split(", ").filter((n) => !n.includes("blocked")), simulate(text, u.loadAll()).hits.filter((h) => h.triggered && h.name !== "never" && h.name !== "late").map((h) => h.name).sort());
});

test("the name of who speaks, the text of a card and the budget count", () => {
  const u = world({ ana: "keys: [Ana]|Someone.", bell: `keys: [bell]\norder: 1|It hangs over the tide. ${"x".repeat(400)}`, tide: "keys: [tide]\norder: 2|High." });
  assert.deepEqual(replay(u, { messages: chat("Hello") }).turns[0]!.cards, [{ path: "lore/ana.md", calls: [{ key: "Ana", message: 0, isName: true }] }]);
  assert.deepEqual(played(u, { messages: chat("The bell") }), ["ana, bell"]);
  assert.deepEqual(replay(u, { messages: chat("The bell"), chain: true }).turns[0]!.cards.find((c) => c.path.includes("tide"))!.calls, [{ key: "tide", card: "bell" }]);
  const small = replay(u, { messages: chat("The bell at high tide"), budget: 50 });
  assert.deepEqual(small.turns[0]!.cards.filter((c) => c.out).map((c) => [c.path, c.out]), [["lore/bell.md", "budget"]]);
  assert.ok(small.turns[0]!.tokens < 50 && small.cards.find((c) => c.name === "bell")!.cut === 1);
  assert.throws(() => replay(u, { messages: [] }), /Invalid/);
});

test("the example chat is replayed without the card of its bot, and a long one stays fast", () => {
  const u = new Universe(join(dir, "demo"));
  cpSync(DEMO, u.root, { recursive: true });
  const { messages } = readChat(readFileSync(join(DEMO, "chats", "A foggy evening.jsonl"), "utf8"))!, view = replay(u, { messages });
  assert.equal(view.bot, "Odile Marsh");
  assert.ok(!view.cards.some((c) => c.path === "characters/odile-marsh.md") && view.cards.some((c) => c.used > 0));
  const start = Date.now(), long = Array.from({ length: 200 }, () => messages).flat();
  replay(u, { messages: long, depth: 10, chain: true });
  assert.ok(Date.now() - start < 5000);
});
