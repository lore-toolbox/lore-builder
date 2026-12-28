import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { AiSettings } from "../core/ai.js";
import { Card } from "../core/card.js";
import { checkUp, conflictsNow, findConflicts, hideFinding, planConflicts, settleConflict } from "../core/checkup.js";
import { LearnStore } from "../core/learn.js";
import { Universe } from "../core/universe.js";

const dir = mkdtempSync(join(tmpdir(), "lore-checkup-")), demo = fileURLToPath(new URL("../../demo", import.meta.url));
let answer = "<none/>", got: string[] = [];
const provider: Server = createServer(async (req, res) => {
  let text = "";
  for await (const chunk of req) text += chunk;
  got.push(JSON.parse(text).messages[1].content);
  res.end(JSON.stringify({ choices: [{ message: { content: answer }, finish_reason: "stop" }] }));
});
let settings: AiSettings;
before(async () => {
  await new Promise<void>((done) => provider.listen(0, "127.0.0.1", done));
  settings = { provider: "other", url: `http://127.0.0.1:${(provider.address() as { port: number }).port}/v1`, key: "", model: "m" };
});
after(() => { provider.close(); provider.closeAllConnections(); rmSync(dir, { recursive: true, force: true }); });

let count = 0;
function fresh(cards: [name: string, text: string, meta?: object][] = []) {
  const root = join(dir, `world-${++count}`);
  cpSync(demo, root, { recursive: true, filter: (f) => !/(bram-tillery|ines-corran)\.(yaml|png)$/.test(f) }); // one bot is enough here
  const universe = new Universe(root), store = new LearnStore(join(dir, `learned-${count}`));
  cards.forEach(([name, text, meta], i) => universe.save(new Card(`lore/card-${i}.md`, { name, keys: [name], ...meta }, text)));
  got = []; answer = "<none/>";
  return { universe, store, names: () => checkUp(universe, store).names, cards: () => checkUp(universe, store).cards };
}

test("a name that comes back without a card is found, and an everyday word is not", () => {
  const { names } = fresh([
    ["Tides", "The tide table is kept by Tobias Wren. Every Sunday, Old people ask him. Captain Bram pays for it."],
    ["Bells", "When the fog comes, Tobias tunes the bells of the Harbor Council. Old bells sound best."],
    ["Lamps", "## Lamp Oil\nThe Harbor Council buys the oil. The oil is Odile's worry, and Marsh is her name. The Drowned Bell buys some on Sunday."],
    ["Once", "Somebody met Peregrine Holt here."],
  ]);
  assert.deepEqual(names().map((n) => [n.name, n.count, n.places.map((p) => p.name)]), [["Harbor Council", 2, ["Bells", "Lamps"]], ["Tobias Wren", 2, ["Tides", "Bells"]]]);
  assert.match(names()[1]!.excerpt, /kept by Tobias Wren/);
});

test("a sign in capitals is not a name, but an acronym can be", () => {
  const { names } = fresh([["A", "A sign says DO NOT RING. The boats belong to the SLB now."], ["B", "Under DO NOT RING, someone from the SLB wrote a word. On dit « NE PAS SONNER » ici."], ["C", "Le panneau « NE PAS SONNER » est vieux."]]);
  assert.deepEqual(names().map((n) => n.name), ["SLB"]);
});

test("the type of a name is only guessed when the texts make it clear", () => {
  const { names } = fresh([
    ["A", "The road goes near Cold Ferry. He asked his brother Tobias Wren. They speak of Vessel, and of Gant. Une ferme près de Morlaville, province de Quenast."],
    ["B", "A house in Cold Ferry. She likes Tobias Wren. They fear Vessel. We went near Gant, and to her friend Gant. Il connaît Morlaville et la province de Quenast."],
  ]);
  assert.deepEqual(Object.fromEntries(names().map((n) => [n.name, n.type])), { "Cold Ferry": "locations", "Tobias Wren": "characters", Vessel: undefined, Gant: undefined, Morlaville: "locations", Quenast: "locations" });
});

test("a language without capitals, or with many, is told", () => {
  const no = fresh(Array.from({ length: 8 }, (_, i): [string, string] => [`c${i}`, "灯台守は霧の夜に鐘を鳴らす。".repeat(40)]));
  assert.equal(checkUp(no.universe, no.store).script, "no capitals");
  const german = "Am Abend geht der Wirt in den Keller und holt den Wein, weil die Kapelle mit dem Pfarrer Anton Vogel kommt. ";
  const many = fresh([["a", german.repeat(40)], ["b", german.repeat(40)]]), found = checkUp(many.universe, many.store);
  assert.equal(found.script, "many capitals");
  assert.ok(found.names.some((n) => n.name.endsWith("Anton Vogel")) && !found.names.some((n) => n.name === "Keller"));
});

test("a card that nothing can trigger is told apart from one that is only rare", () => {
  const { cards } = fresh([
    ["Old harbor", "Ruins.", { keys: ["old harbor"], secondary: ["harbor"], logic: "not_any" }],
    ["Never", "Text.", { keys: ["kelp"], probability: 0 }],
    ["Kelp", "Text.", { keys: ["kelp"] }], // the harbor smells of it
    ["Rare", "Text.", { keys: ["zither"] }],
    ["Always", "Text.", { keys: [], constant: true }], ["Off", "Text.", { keys: ["oboe"], enabled: false }],
  ]);
  assert.deepEqual(cards().map((c) => [c.name, c.never]), [["Old harbor", true], ["Never", true], ["Bram Tillery", false], ["Rare", false]]);
});

test("what one hides does not come back, until one shows it again", () => {
  const { universe, store, names, cards } = fresh([["A", "They fear Peregrine Holt."], ["B", "They like Peregrine Holt."]]);
  writeFileSync(universe.settings, `# mine\nname: Saltmere\nlayout: 4\n`);
  assert.equal(names().length, 1);
  hideFinding(universe, "names", "Peregrine Holt");
  hideFinding(universe, "cards", "Bram Tillery");
  assert.deepEqual([names().length, cards().some((c) => c.name === "Bram Tillery")], [0, false]);
  assert.deepEqual(checkUp(universe, store).hidden, { names: ["Peregrine Holt"], cards: ["Bram Tillery"] });
  assert.equal(universe.config().name, "Saltmere");
  hideFinding(universe, "names", "peregrine holt", true);
  assert.equal(names().length, 1);
});

const conflict = (one: string, a: string, two: string, b: string) => `<conflict><entry1>${one}</entry1><quote1>${a}</quote1><entry2>${two}</entry2><quote2>${b}</quote2><why>Two ages.</why></conflict>`;

test("a contradiction shows two passages that are really there, and goes away once one is changed", async () => {
  const { universe, store } = fresh([["Almanac", "Bram Tillery is 52, and has sailed since he was a boy."]]), plan = planConflicts(universe, store, settings);
  assert.deepEqual([plan.requests, plan.model, plan.tokens > 300, got.length], [1, "m", true, 0]);
  answer = [conflict("Bram Tillery", "Bram Tillery,  34", "Almanac", "\"Bram Tillery is 52\""), conflict("Bram Tillery", "he is dead", "Almanac", "Bram Tillery is 52")].join("\n");
  assert.deepEqual(await findConflicts(universe, store, settings, 0), { found: 1, unproven: 1, cut: false });
  assert.deepEqual(await findConflicts(universe, store, settings, 0), { found: 0, unproven: 1, cut: false });
  const [found] = checkUp(universe, store).conflicts;
  assert.deepEqual(found!.sides.map((s) => [s.name, s.quote]), [["Bram Tillery", "Bram Tillery, 34"], ["Almanac", "Bram Tillery is 52"]]);
  const card = universe.loadAll().find((c) => c.name === "Almanac")!;
  universe.save(new Card(card.rel, card.meta, "Bram Tillery is 34."));
  assert.equal(checkUp(universe, store).conflicts.length, 0);
  assert.equal(conflictsNow(universe, store).length, 0);
  universe.save(card);
  assert.deepEqual(conflictsNow(universe, store).map((c) => c.id), [found!.id]);
  settleConflict(universe, store, found!.id);
  assert.deepEqual(conflictsNow(universe, store), []);
  assert.equal((await findConflicts(universe, store, settings, 0)).found, 0);
  assert.match(got.at(-1)!, /not contradictions:\n- "Bram Tillery, 34" and "Bram Tillery is 52"/);
  answer = "All good!";
  await assert.rejects(findConflicts(universe, store, settings, 0), /form/);
});

test("a large world is compared in parts, each with the cards that are linked to it", async () => {
  const long = "Tides rise and fall. ".repeat(230), { universe, store } = fresh([...Array.from({ length: 12 }, (_, i): [string, string] => [`Log ${i}`, long]), ["Zeta", `${long} It is about Bram Tillery.`]]);
  const { requests } = planConflicts(universe, store, settings);
  assert.ok(requests >= 3);
  for (let i = 0; i < requests; i++) await findConflicts(universe, store, settings, i);
  const names = (text: string) => [...text.matchAll(/name="([^"]+)"/g)].map((m) => m[1]!);
  assert.ok(names(got[0]!).includes("Bram Tillery") && names(got[0]!).includes("Zeta"));
  for (const c of universe.loadAll()) assert.ok(!c.isEntry || got.some((t) => names(t).includes(c.name)), c.name);
});
