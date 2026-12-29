import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { expectation, isByChance, ONCE, positionOf, timingOf } from "../core/chance.js";
import { Card, type Meta, parseCard } from "../core/card.js";
import { aiContext } from "../core/ai.js";
import { applyEdit } from "../core/edit.js";
import { build, listsOf, sentenceFor } from "../core/export.js";
import { replay } from "../core/replay.js";
import { buildSillyTavern } from "../core/sillytavern.js";
import { simulate } from "../core/sim.js";
import { lookAtTry } from "../core/try-bot.js";
import { lint } from "../core/lint.js";
import { Universe } from "../core/universe.js";
import { toCards } from "../core/world-info.js";
import { demoNamed, openDemo, openLevelsDemo } from "../core/worlds.js";

const dir = mkdtempSync(join(tmpdir(), "lore-chance-"));
after(() => rmSync(dir, { recursive: true, force: true }));
let made = 0;
/** A world with a storm that comes up by chance, and a feast that is always there. */
function world(storm = "constant: true\nprobability: 5\nminMessages: 4\ninclusionGroupRaw: weather\nsillytavern:\n  sticky: 6\n  cooldown: 30"): Universe {
  const root = join(dir, String(++made)), files: Record<string, string> = {
    "world.yaml": "name: Kelpie Bay\ngeneric_keys: []\n",
    "world/_index.md": "---\nname: Kelpie Bay\nkeys: [bay]\n---\nA bay.\n\n{{children}}",
    "world/events/storm.md": `---\nname: The storm\nsummary: a storm that nobody expects\n${storm}\n---\nA storm breaks over the bay.`,
    "world/events/feast.md": "---\nname: The feast\nkeys: [feast]\n---\nThe feast was last year.",
    "world/locations/pier.md": "---\nname: The pier\nkeys: [pier]\nlinks:\n  - to: events/storm.md\n    text: is the first to feel\n---\nA wooden pier.",
    "bots/moss.yaml": "name: Moss\nfirst_mes: Hello.\n",
  };
  for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text); }
  return new Universe(root);
}
const cardOf = (u: Universe, name: string) => u.loadAll().find((c) => c.name === name)!;

test("only an event with less than 100% of chance comes up by chance", () => {
  const is = (meta: Meta, tags: string[]) => isByChance({ meta, tags });
  assert.ok(is({ probability: 5 }, ["event"]) && is({ probability: 0 }, ["important", "Event"]));
  assert.ok(!is({}, ["event"]) && !is({ probability: 100 }, ["event"]) && !is({ probability: 5 }, ["location"]) && !is({ probability: "5" }, ["event"]) && !is({ probability: 5 }, []));
});

test("messages are told as replies, in a chat between two", () => {
  const of = (meta: Meta, rivals = 0) => timingOf({ meta }, rivals);
  assert.deepEqual(of({ probability: 5, minMessages: 4, sillytavern: { sticky: 6, cooldown: 30 } }), { chance: 5, lasts: 3, pause: 15, isOnce: false, from: 4 });
  assert.deepEqual(of({ probability: 30 }, 2), { chance: 10, lasts: 1, pause: 0, isOnce: false, from: 0 });
  assert.equal(of({ probability: 5, sillytavern: { cooldown: 30 } }).pause, 14, "the pause then starts with the event");
  assert.equal(expectation(of({ probability: 5, sillytavern: { sticky: 6, cooldown: 30 } })), "On average, it starts after about 20 replies, and lasts for 3 replies. Then it cannot come back for 15 replies.");
  assert.match(expectation(of({ probability: 50, sillytavern: { cooldown: ONCE } })), /lasts for one reply\. Then it never comes back/);
  assert.equal(of({ probability: 5, inclusionGroupRaw: "sea", sillytavern: { sticky: 6 } }).lasts, 3);
  assert.equal(of({ probability: 5, inclusionGroupRaw: "sea", sillytavern: { sticky: 6, cooldown: 30 } }).lasts, 1, "SillyTavern cuts it short");
  assert.match(expectation(of({ probability: 0 })), /never happens/);
});

test("an event by chance goes to SillyTavern with its chance, duration and pause, near the end of the chat", () => {
  const u = world(), entries = Object.values(JSON.parse(buildSillyTavern(u).json!).entries) as Meta[], storm = entries.find((e) => e.comment === "The storm")!;
  assert.deepEqual([storm.constant, storm.probability, storm.useProbability, storm.sticky, storm.cooldown, storm.delay, storm.group, storm.position, storm.depth], [true, 5, true, 6, 30, 4, "weather", 4, 4]);
  assert.equal(entries.find((e) => e.comment === "The feast")!.position, 0);
  // Back from there, all of it is still on the card.
  const back = toCards(entries).find((c) => c.name === "The storm")!;
  assert.deepEqual([back.constant, back.meta.probability, back.meta.minMessages, back.meta.inclusionGroupRaw, back.sillytavern.sticky, back.sillytavern.cooldown], [true, 5, 4, "weather", 6, 30]);
  assert.equal(positionOf(new Card("events/a.md", { probability: 5, sillytavern: { position: 1 } }, "")), 1, "its own place wins");
});

test("the lorebook of JanitorAI has the event off, since a script brings it", () => {
  const storm = (JSON.parse(build(world()).json!) as Meta[]).find((e) => e.name === "The storm")!;
  assert.deepEqual([storm.constant, storm.probability, storm.minMessages, storm.enabled], [true, 5, 4, false]);
  assert.ok(!("sticky" in storm) && !("sillytavern" in storm));
});

test("nothing tells an event before it happens: no list, and no link", () => {
  const u = world(), cards = u.loadAll(), pier = cardOf(u, "The pier");
  const list = listsOf(cardOf(u, "Kelpie Bay"), cards)["{{children}}"]!;
  assert.ok(list.includes("The feast") && !list.includes("storm"));
  assert.deepEqual(sentenceFor(pier, { to: "events/storm.md", text: "is the first to feel" }, cards), { silent: "chance" });
  const sure = world("keys: [storm]").loadAll();
  assert.match(listsOf(sure.find((c) => c.name === "Kelpie Bay")!, sure)["{{children}}"]!, /The storm: a storm that nobody expects/);
});

test("the simulator says its chance, and does not count it", () => {
  const { hits, total } = simulate("the feast", world().loadAll()), feast = hits.find((h) => h.name === "The feast")!, storm = hits.find((h) => h.name === "The storm")!;
  assert.deepEqual([storm.chance, storm.triggered, feast.chance], [5, true, undefined]);
  assert.equal(total, feast.tokens);
});

test("in a try, an event only comes up when it is asked for, and a replay leaves it out", () => {
  const u = world(), settings = { url: "http://localhost:9/v1", key: "dummy", model: "none" } as never;
  const look = (events?: string[]) => lookAtTry(u, settings, { file: "moss.yaml", messages: [{ isUser: true, text: "Hello." }], ...(events && { events }) });
  assert.deepEqual(look().cards, []);
  const asked = look(["events/storm.md", "events/feast.md", "events/gone.md"]);
  assert.deepEqual(asked.cards.map((c) => [c.name, c.by]), [["The storm", "you made it happen"]]);
  assert.match(asked.prompt, /A storm breaks over the bay/);
  const { cards, events, turns } = replay(u, { messages: [{ name: "User", isUser: true, text: "The feast?" }] } as never);
  assert.deepEqual(events, ["The storm"]);
  assert.ok(!cards.some((c) => c.name === "The storm"));
  assert.equal(turns[0]!.cards.length, 1);
});

test("the page changes the duration and the pause of a card, and none of its other settings for SillyTavern", () => {
  const card = parseCard("events/storm.md", "---\nname: The storm\nsillytavern:\n  depth: 2\n  sticky: 6\n---\nText."), edit = (sillytavern: unknown) => applyEdit(card, { fields: { sillytavern } } as never).sillytavern;
  assert.deepEqual(edit({ depth: 2, sticky: 8, cooldown: 10 }), { depth: 2, sticky: 8, cooldown: 10 });
  assert.deepEqual(edit({ depth: 2 }), { depth: 2 });
  for (const wrong of [{ sticky: 6 }, { depth: 3 }, { depth: 2, position: 1 }, { depth: 2, sticky: 0 }, { depth: 2, sticky: "6" }, null, "x", []]) assert.throws(() => edit(wrong), /invalid value/);
  const bare = parseCard("events/a.md", "---\nname: A\nsillytavern:\n  sticky: 6\n---\nText.");
  assert.ok(!("sillytavern" in applyEdit(bare, { fields: { sillytavern: null } } as never).meta));
});

test("an event can take the keys of a place, which still belong to that place", () => {
  const shared = (storm: string) => { const u = world(storm); return [lint(u.loadAll(), u.config()).some((p) => p.message.includes('key "pier" is shared')), aiContext(u, { path: "events/feast.md", edit: { fields: {}, body: "It was held near Pier Street." } }).mentioned]; };
  assert.deepEqual(shared("keys: [pier]\nprobability: 5"), [false, ["The pier"]]);
  assert.deepEqual(shared("keys: [pier]"), [true, ["The storm", "The pier"]]);
});

test("the demo worlds have events by chance, and one that waits for a level", () => {
  const entriesOf = (root: string) => Object.values(JSON.parse(buildSillyTavern(new Universe(root)).json!).entries) as Meta[];
  const events = (root: string) => entriesOf(root).filter((e) => Number(e.probability) < 100), folder = join(dir, "demos");
  const saltmere = openDemo(folder).root;
  assert.deepEqual(events(saltmere).map((e) => [e.comment, e.constant, e.probability, e.sticky, e.cooldown, e.group]), [["The storm", true, 5, 8, 40, ""], ["The unknown boat", false, 15, 6, ONCE, ""]]);
  assert.deepEqual(events(openDemo(folder, demoNamed("brackenhold").root, "Brackenhold").root), []);
  const [lost] = events(openLevelsDemo(folder).root);
  assert.deepEqual([lost!.comment, lost!.cooldown], ["The path is gone", ONCE]);
  assert.match(JSON.stringify([lost!.key, lost!.keysecondary]), /Old Wood.*Trust.*Friend\|Confidant/);
  // JanitorAI has no levels, and must not tell it to everybody.
  const janitor = (JSON.parse(build(new Universe(openLevelsDemo(folder).root)).json!) as Meta[]).find((e) => e.name === "The path is gone")!;
  assert.equal(janitor.enabled, false);
});
