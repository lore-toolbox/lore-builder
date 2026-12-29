import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { AiSettings, Message } from "../core/ai.js";
import { listBots, saveBot } from "../core/bots.js";
import { Card, type Meta } from "../core/card.js";
import { lookAtTry, tryBot } from "../core/try-bot.js";
import { Universe } from "../core/universe.js";

const dir = mkdtempSync(join(tmpdir(), "lore-try-")), demo = fileURLToPath(new URL("../../demo", import.meta.url)), file = "odile-marsh.yaml";
let answer = "Hello.", got: Message[][] = [];
const provider: Server = createServer(async (req, res) => {
  let text = "";
  for await (const chunk of req) text += chunk;
  got.push(JSON.parse(text).messages);
  res.end(JSON.stringify({ choices: [{ message: { content: answer }, finish_reason: "stop" }] }));
});
let settings: AiSettings;
before(async () => {
  await new Promise<void>((done) => provider.listen(0, "127.0.0.1", done));
  settings = { provider: "other", url: `http://127.0.0.1:${(provider.address() as { port: number }).port}/v1`, key: "", model: "m" };
});
after(() => { provider.close(); provider.closeAllConnections(); rmSync(dir, { recursive: true, force: true }); });

let count = 0;
function fresh(cards: [name: string, text: string, meta?: Meta][] = [], fields: Meta = {}) {
  const root = join(dir, `world-${++count}`);
  cpSync(demo, root, { recursive: true, filter: (f) => !/(bram-tillery|ines-corran)\.(yaml|png)$/.test(f) }); // one bot is enough here
  const universe = new Universe(root);
  cards.forEach(([name, text, meta], i) => universe.save(new Card(`lore/card-${i}.md`, { name, keys: [name], order: 100 + i, ...meta }, text)));
  if (Object.keys(fields).length) saveBot(universe, file, listBots(universe).bots[0]!.hash, fields);
  got = []; answer = "Hello.";
  return universe;
}
const said = (...texts: string[]) => texts.map((text, i) => ({ isUser: (texts.length - i) % 2 === 1, text }));
const names = (view: { cards: { name: string; isBlocked: boolean }[] }, isBlocked = false) => view.cards.filter((c) => c.isBlocked === isBlocked).map((c) => c.name);

test("the prompt is built in the order of SillyTavern", async () => {
  const universe = fresh([
    ["kelp", "BEFORE"], ["tar", "AFTER", { sillytavern: { position: 1 } }], ["rope", "DEPTH for {{user}}", { sillytavern: { position: 4, depth: 1 } }],
  ], { character_note: "NOTE", post_history_instructions: "LAST", system_prompt: "MINE. {{original}}" });
  answer = "Odile Marsh: \"No.\"";
  const result = await tryBot(universe, settings, { file, messages: said("G", "one", "two", "kelp, tar and rope"), you: "Nell", persona: "{{user}} paints." });
  assert.equal(result.text, "\"No.\"");
  const [messages] = got as [Message[]], start = messages[0]!.content;
  const order = ["MINE. Write Odile Marsh's next reply in a fictional chat between Odile Marsh and Nell.", "BEFORE", "Nell paints.", "Odile Marsh, 61, is the keeper", "Dry-humored, stubborn", "Nell missed the last ferry", "AFTER", "[Example Chat]\nNell: Do you", "[Start a new Chat]"].map((t) => start.indexOf(t));
  assert.ok(order.every((at, i) => at >= 0 && (i === 0 || at > order[i - 1]!)), String(order));
  assert.deepEqual(messages.slice(1).map((m) => [m.role, m.content]), [["system", "NOTE"], ["assistant", "G"], ["user", "one"], ["assistant", "two"], ["system", "DEPTH for Nell"], ["user", "kelp, tar and rope"], ["system", "LAST"]]);
  assert.ok(!JSON.stringify(messages).includes("{{"));
});

test("each message tells which cards it brings, without the card of the bot itself", () => {
  const universe = fresh(), look = (...texts: string[]) => lookAtTry(universe, settings, { file, messages: said(...texts) });
  assert.deepEqual(names(look("G", "I ask Bram about the lighthouse keeper at the harbor")), ["Bram Tillery", "Harbor", "Cliff-top"]);
  assert.equal(look("Bram?").cards[0]!.by, "Bram");
  const ghost = look("The ghost of the ferryman");
  assert.deepEqual([names(ghost), names(ghost, true)], [[], ["Bram Tillery"]]);
  // Only the last messages are searched.
  assert.deepEqual([names(look("Bram", "x", "y")), names(look("Bram", "x"))], [[], ["Bram Tillery"]]);
  assert.deepEqual(names(lookAtTry(universe, settings, { file, messages: said("Bram", "x", "y"), depth: 3 })), ["Bram Tillery"]);
  assert.equal(got.length, 0);
});

test("a card can bring another one, only if one asks for it", () => {
  const universe = fresh([["kelp", "It feeds the zither."], ["zither", "It hates the kelp."], ["late", "x", { keys: ["kelp"], minMessages: 5 }], ["always", "y", { keys: [], constant: true }]]);
  const look = (chain: boolean) => lookAtTry(universe, settings, { file, messages: said("kelp"), chain });
  assert.deepEqual(names(look(false)), ["kelp", "always"]);
  assert.deepEqual(names(look(true)), ["kelp", "zither", "always"]);
  assert.equal(look(true).cards.find((c) => c.name === "zither")!.by, "zither, in the text of kelp");
});

test("nothing is written, and a chat needs a message", async () => {
  const universe = fresh(), before = JSON.stringify([universe.loadAll(), listBots(universe)]);
  await tryBot(universe, settings, { file, messages: said("Hi") });
  assert.equal(JSON.stringify([universe.loadAll(), listBots(universe)]), before);
  await assert.rejects(tryBot(universe, settings, { file, messages: [{ isUser: false, text: "G" }] }), /Write a message/);
  await assert.rejects(tryBot(universe, { ...settings, model: "" }, { file, messages: said("Hi") }), /not set up/);
});
