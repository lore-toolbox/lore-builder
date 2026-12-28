import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { AiSettings } from "../core/ai.js";
import { listBots } from "../core/bots.js";
import { placeFact, readChat } from "../core/chat.js";
import { acceptProposal, exportLearning, forgetStory, LearnStore, lookAtChat, proposals, readPart, refuseProposal, resetLearning } from "../core/learn.js";
import { importJson } from "../core/import.js";
import { proposalsFile } from "../core/names.js";
import { Universe } from "../core/universe.js";
import { createWorld, exampleChat } from "../core/worlds.js";

const dir = mkdtempSync(join(tmpdir(), "lore-learn-")), demo = fileURLToPath(new URL("../../demo", import.meta.url));
/** A provider that answers in turn, and keeps what it got. */
let answers: string[] = [], got: { role: string; content: string }[][] = [];
const provider: Server = createServer(async (req, res) => {
  let text = "";
  for await (const chunk of req) text += chunk;
  got.push(JSON.parse(text).messages);
  res.end(JSON.stringify({ choices: [{ message: { content: answers.shift() ?? "<none/>" }, finish_reason: "stop" }] }));
});
let settings: AiSettings;
before(async () => {
  await new Promise<void>((done) => provider.listen(0, "127.0.0.1", done));
  settings = { provider: "other", url: `http://127.0.0.1:${(provider.address() as { port: number }).port}/v1`, key: "", model: "m" };
});
after(() => { provider.close(); provider.closeAllConnections(); rmSync(dir, { recursive: true, force: true }); });

let count = 0;
function fresh() {
  const root = join(dir, `world-${++count}`);
  cpSync(demo, root, { recursive: true, filter: (f) => !/(bram-tillery|ines-corran)\.(yaml|png)$/.test(f) }); // one bot is enough here
  answers = []; got = [];
  return { universe: new Universe(root), store: new LearnStore(join(dir, `learned-${count}`)) };
}

type Line = [name: string, text: string, more?: object];
const jsonl = (lines: Line[], id = "chat-1") => [JSON.stringify({ chat_metadata: { integrity: id }, user_name: "unused", character_name: "unused" }),
  ...lines.map(([name, mes, more]) => JSON.stringify({ name, is_user: name === "Nell Ashby", is_system: false, mes, send_date: "2026-01-01", swipes: [mes, "another version"], ...more }))].join("\n");
const LINES: Line[] = [
  ["Odile Marsh", "\"Last ferry's gone. You'll want the spare room.\""],
  ["Nell Ashby", "Thank you. I am Nell, a painter."],
  ["Odile Marsh", "*She hands you a brass key.* \"The spare room is yours every winter, Nell. My word on it.\""],
  ["Odile Marsh", "\"Tobias Wren tunes the bell buoys. He lost an ear to one of them.\""],
];
const chat = (lines = LINES, id?: string) => readChat(jsonl(lines, id), "Odile - evening.jsonl")!;
const fact = (parts: Record<string, string | number>) => `<fact>\n${Object.entries(parts).map(([k, v]) => `<${k}>${v}</${k}>`).join("\n")}\n</fact>`;
const NEW = fact({ entry: "Tobias Wren", type: "character", text: "Tobias Wren tunes the bell buoys, and lost an ear to one of them.", short: "tunes the bell buoys", keys: "Tobias, buoy tuner, boat, tuner", message: 4, quote: "Tobias Wren tunes the bell buoys." });

test("a chat of SillyTavern is read without its hidden messages", () => {
  const read = chat([...LINES, ["Odile Marsh", "An old one", { is_system: true }], ["System", "", { is_system: true }]]);
  assert.deepEqual([read.name, read.id, read.messages.length, read.hidden], ["Odile - evening", "chat-1", 4, 1]);
  assert.deepEqual(read.messages[1], { name: "Nell Ashby", isUser: true, text: "Thank you. I am Nell, a painter." });
  for (const other of ["", "Odile: Hello\n\nNell: Hi", "[{\"name\":\"x\"}]", "{\"entries\":{}}"]) assert.equal(readChat(other), undefined);
});

test("a fact goes where it belongs, and nothing else changes", () => {
  assert.equal(placeFact("She has a cat.\nShe is 61.", { text: "She has two cats.", replaces: "She  has a cat." }), "She has two cats.\nShe is 61.");
  assert.equal(placeFact("One.", { text: "Two.", replaces: "Not there" }), "One.\n\nTwo.");
  assert.equal(placeFact("## Identity\nA keeper.\n\n## Ties\n- Bram\n\n## Other\nx", { text: "Ines", section: "ties" }), "## Identity\nA keeper.\n\n## Ties\n- Bram\n- Ines\n\n## Other\nx");
  assert.equal(placeFact("## Identity\nA keeper.", { text: "Knows Bram.", section: "Ties" }), "## Identity\nA keeper.\n\n## Ties\nKnows Bram.");
  assert.equal(placeFact("A harbor.\n\nPlaces:\n{{children}}", { text: "It smells of tar." }), "A harbor.\n\nIt smells of tar.\n\nPlaces:\n{{children}}");
  assert.equal(placeFact("", { text: "First." }), "First.");
  assert.equal(placeFact("Costs $5.", { text: "Costs $& now.", replaces: "Costs $5." }), "Costs $& now.");
});

test("before anything is sent, one sees how much, and to whom", () => {
  const { universe, store } = fresh(), long = Array.from({ length: 40 }, (_, i): Line => ["Odile Marsh", `${i} ${"word ".repeat(400)}`]);
  const view = lookAtChat(universe, store, settings, { chat: chat([...LINES, ...long]) });
  assert.deepEqual([view.messages, view.readUpTo, view.from, view.you, view.bots, view.model], [44, 0, 1, ["Nell Ashby"], ["Odile Marsh"], "m"]);
  assert.equal(view.parts[0]!.from, 1);
  assert.equal(view.parts.at(-1)!.to, 44);
  assert.ok(view.parts.length > 1 && view.parts.every((p, i) => i === 0 || p.from === view.parts[i - 1]!.to + 1));
  assert.ok(view.parts.every((p) => p.tokens > 100 && p.tokens < 12000));
  assert.match(view.first, /\[2\] \{\{user\}\}: Thank you/);
  assert.equal(got.length, 0);
});

test("a chat gives proposals, and only what is accepted is written", async () => {
  const { universe, store } = fresh(), paths = universe.paths();
  answers = [[NEW,
    fact({ entry: "Odile Marsh", text: "Odile promised Nell the spare room every winter.", message: 3, quote: "The spare room is yours every winter, Nell." }),
    fact({ entry: "odile marsh", text: "She has a second lamp hidden in the cellar.", message: 1, quote: "words that nobody said" }),
    fact({ entry: "Harbor", text: "Its bell buoys are tuned by hand.", message: 99, quote: "never said either" }),
    fact({ entry: "Nell Ashby", type: "character", text: "Nell is a painter.", message: 2, quote: "I am Nell" }),
    fact({ entry: "{{user}}", text: "A painter." })].join("\n")];
  const request = { chat: chat(), from: 1, to: 4 };
  assert.deepEqual(await readPart(universe, store, settings, request), { added: 4, small: 0, story: false, cut: false });
  assert.deepEqual(universe.paths(), paths);
  const { open } = proposals(universe, store), [wren, promise, lamp, harbor] = open as [typeof open[0], typeof open[0], typeof open[0], typeof open[0]];
  assert.deepEqual([wren.kind, wren.type, wren.summary], ["new", "characters", "tunes the bell buoys"]);
  assert.deepEqual(wren.keys, ["Tobias Wren", "Tobias", "buoy tuner"]); // "boat" is too common in this world, and "tuner" in any
  assert.deepEqual([wren.passages[0]!.message, wren.passages[0]!.isExact, wren.isYou], [4, true, false]);
  // What is about the character goes to its bot, and the persona is not named.
  assert.deepEqual([promise.kind, promise.bot, promise.isYou, promise.text], ["bot", "odile-marsh.yaml", true, "Odile promised {{user}} the spare room every winter."]);
  assert.deepEqual([lamp.passages[0]!.isExact, lamp.passages[0]!.message, harbor.passages.length, harbor.kind], [false, 1, 0, "card"]);

  const made = acceptProposal(universe, store, { id: wren.id, text: "Tobias tunes the buoys.", name: "Tobias Wren", type: "characters", keys: ["Tobias Wren", "Tobias"], summary: "a tuner" });
  const card = universe.loadAll().find((c) => c.rel === made.path)!;
  assert.deepEqual([card.rel, card.body, card.keys, card.summary], ["characters/tobias-wren.md", "Tobias tunes the buoys.", ["Tobias Wren", "Tobias"], "a tuner"]);

  const own = readFileSync(universe.file("characters/odile-marsh.md"), "utf8");
  acceptProposal(universe, store, { id: lamp.id, text: lamp.text, hash: lamp.hash });
  assert.ok(String(listBots(universe).bots[0]!.fields.description).endsWith("mostly over tea.\n\nShe has a second lamp hidden in the cellar."));
  assert.equal(readFileSync(universe.file("characters/odile-marsh.md"), "utf8"), own);
  // The bot changed since this one was shown.
  assert.throws(() => acceptProposal(universe, store, { id: promise.id, text: promise.text, hash: promise.hash }), /changed in the meantime/);

  acceptProposal(universe, store, { id: harbor.id, text: harbor.text, hash: harbor.hash });
  assert.match(universe.read("locations/harbor.md"), /Its bell buoys are tuned by hand\./);
  assert.match(universe.read("locations/harbor.md"), /\{\{children/);
  assert.throws(() => acceptProposal(universe, store, { id: harbor.id, text: "x" }), /already answered/);
  assert.equal(proposals(universe, store).open.length, 1);
});

test("what was refused does not come back, and can be taken back", async () => {
  const { universe, store } = fresh();
  answers = [NEW, NEW.replace("lost an ear to one of them", "lost one ear to one of them")];
  await readPart(universe, store, settings, { chat: chat(), from: 1, to: 4 });
  const [wren] = proposals(universe, store).open;
  refuseProposal(universe, store, wren!.id);
  assert.equal((await readPart(universe, store, settings, { chat: chat(), from: 1, to: 4 })).added, 0);
  assert.match(got[1]![1]!.content, /Refused by the author\.[^\n]*\n- Tobias Wren: Tobias Wren tunes/);
  refuseProposal(universe, store, wren!.id, true);
  const now = proposals(universe, store);
  assert.deepEqual([now.open.length, now.refused.length], [1, 0]);
});

test("the next reading starts after the last one, also in a branch of the chat", async () => {
  const { universe, store } = fresh(), more: Line[] = [["Nell Ashby", "And the bells?"], ["Odile Marsh", "Tobias drinks here on Sundays."]], look = (c = chat()) => lookAtChat(universe, store, settings, { chat: c });
  answers = [NEW, fact({ entry: "Tobias Wren", type: "character", text: "He drinks at the lighthouse on Sundays.", message: 6, quote: "drinks here on Sundays" })];
  await readPart(universe, store, settings, { chat: chat(), from: 1, to: 4 });
  assert.deepEqual([look().readUpTo, look().parts], [4, []]);
  for (const id of ["chat-1", "a-branch"]) {
    const view = look(chat([...LINES, ...more], id));
    assert.deepEqual([view.readUpTo, view.from, view.parts.map((p) => [p.from, p.to])], [4, 5, [[5, 6]]]);
  }
  assert.equal(look(chat([["Odile Marsh", "Another chat"]], "other")).readUpTo, 0);
  // The end of what was read was edited since.
  assert.equal(look(chat([...LINES.slice(0, 3), ["Odile Marsh", "Edited"], ...more])).readUpTo, 4);
  await readPart(universe, store, settings, { chat: chat([...LINES, ...more]), from: 5, to: 6 });
  assert.match(got[1]![1]!.content, /<before>\n\[3\] Odile Marsh: [\s\S]*<chat>\n\[5\] \{\{user\}\}: And the bells\?/);
  // More on a new card that still waits goes with it.
  const { open } = proposals(universe, store);
  assert.deepEqual([open.length, open[0]!.passages.map((p) => p.message)], [1, [4, 6]]);
  assert.match(open[0]!.text, /one of them\.\n\nHe drinks/);
});

test("an answer in another form is an error, and that part is not counted as read", async () => {
  const { universe, store } = fresh();
  answers = ["Once upon a time…"];
  await assert.rejects(readPart(universe, store, settings, { chat: chat(), from: 1, to: 4 }), /not read/);
  assert.equal(lookAtChat(universe, store, settings, { chat: chat() }).readUpTo, 0);
  await assert.rejects(readPart(universe, store, settings, { chat: chat(), from: 3, to: 9 }), /not in the chat/);
});

test("a card has one proposal, and the small details are apart", async () => {
  const { universe, store } = fresh(), body = universe.loadAll().find((c) => c.name === "Bram Tillery")!.body, old = body.trim().split("\n")[0]!;
  answers = [[
    fact({ entry: "Harbor", weight: 5, text: "The pier burnt down last winter.", message: 1 }),
    fact({ entry: "Harbor", weight: 2, text: "A hook hangs near the door.", message: 1 }),
    fact({ entry: "Harbor", weight: 4, text: "The council pays for a new one.", message: 3 }),
    fact({ entry: "Harbor", weight: 4, text: "The pier burnt down.", message: 3 }),
    fact({ entry: "Bram Tillery", weight: 4, text: "He limps.", message: 1 }),
    fact({ entry: "Bram Tillery", weight: 4, text: "Bram retired.", replaces: old, message: 1 }),
    fact({ entry: "The blue house", type: "location", weight: 4, text: "A house at the end of the pier.", keys: "house, blue house", message: 2 }),
  ].join("\n")];
  assert.deepEqual(await readPart(universe, store, settings, { chat: chat(), from: 1, to: 4 }), { added: 3, small: 1, story: false, cut: false });
  const { open } = proposals(universe, store), [harbor, hook, bram, house] = open;
  assert.deepEqual([harbor!.text, harbor!.passages.length], ["The pier burnt down last winter. The council pays for a new one.", 2]);
  assert.deepEqual([hook!.name, hook!.isSmall, harbor!.isSmall], ["Harbor", true, undefined]);
  assert.deepEqual([bram!.text, bram!.replaces], ["He limps. Bram retired.", old]);
  assert.deepEqual([house!.isYou, house!.keys], [false, ["The blue house", "blue house"]]);
  // A part of what was refused is refused too.
  refuseProposal(universe, store, harbor!.id);
  answers = [fact({ entry: "Harbor", text: "The council pays for a new one.", message: 3 })];
  assert.equal((await readPart(universe, store, settings, { chat: chat(), from: 1, to: 4 })).added, 0);
});

test("a correction of what still waits takes its place, with its passages", async () => {
  const { universe, store } = fresh();
  const first = "The ferry bell rings at dawn, on every day of the week but Sunday.", second = "The ferry bell rings at dusk, on every day of the week but Sunday.";
  answers = [
    [fact({ entry: "Harbor", text: "Nobody fishes from the pier.", message: 1, quote: "Last ferry's gone" }), fact({ entry: "Harbor", text: first, message: 3, quote: "My word on it" }), NEW].join("\n"),
    [fact({ entry: "Harbor", text: second, replaces: first.replace("at dawn,", "at  dawn,"), message: 4, quote: "Tobias Wren tunes the bell buoys" }),
      fact({ entry: "Tobias Wren", type: "character", text: "Tobias Wren tunes the bell buoys, and lost two fingers to one of them.", replaces: "Tobias Wren tunes the bell buoys, and lost an ear to one of them.", message: 4, quote: "He lost an ear" })].join("\n"),
  ];
  await readPart(universe, store, settings, { chat: chat(), from: 1, to: 3 });
  assert.equal((await readPart(universe, store, settings, { chat: chat(), from: 4, to: 4 })).added, 0);
  const [harbor, wren, ...rest] = proposals(universe, store).open;
  assert.deepEqual([harbor!.text, harbor!.replaces, harbor!.passages.map((p) => p.message), rest.length], [`Nobody fishes from the pier. ${second}`, undefined, [1, 4], 0]);
  assert.deepEqual([wren!.text, wren!.passages.map((p) => p.text)], ["Tobias Wren tunes the bell buoys, and lost two fingers to one of them.", ["He lost an ear"]]);
  // One about the player is no longer about them once corrected.
  answers = [fact({ entry: "Odile Marsh", text: "Odile keeps the spare room for Nell.", message: 1 }), fact({ entry: "Odile Marsh", text: "Odile rents the spare room to painters.", replaces: "Odile keeps the spare room for Nell.", message: 3 })];
  await readPart(universe, store, settings, { chat: chat(), from: 1, to: 2 });
  await readPart(universe, store, settings, { chat: chat(), from: 3, to: 4 });
  const odile = proposals(universe, store).open.filter((p) => p.bot);
  assert.deepEqual(odile.map((p) => [p.text, p.isYou, p.passages.map((q) => q.message)]), [["Odile rents the spare room to painters.", false, [3]]]);
});

test("facts for two sections of a card are two proposals, each in its place", async () => {
  const { universe, store } = fresh(), file = universe.file("characters/bram-tillery.md");
  writeFileSync(file, `${readFileSync(file, "utf8").trimEnd()}\n\n## Ties\nHe owes Ines a boat.\n\n## Voice\nHe mumbles.\n`);
  answers = [[["Ties", "His sister lives inland."], ["## voice", "He whistles when he lies."], ["ties", "He avoids the council."]].map(([section, text]) => fact({ entry: "Bram Tillery", section: section!, text: text!, message: 1 })).join("\n")];
  await readPart(universe, store, settings, { chat: chat(), from: 1, to: 4 });
  assert.deepEqual(proposals(universe, store).open.map((p) => p.text), ["His sister lives inland. He avoids the council.", "He whistles when he lies."]);
  for (let p; (p = proposals(universe, store).open[0]);) acceptProposal(universe, store, { id: p.id, text: p.text, hash: p.hash });
  assert.match(universe.read("characters/bram-tillery.md"), /## Ties\nHe owes Ines a boat\.\n\nHis sister lives inland\. He avoids the council\.\n\n## Voice\nHe mumbles\.\n\nHe whistles when he lies\.\s*$/);
});

test("the plot of a game played in the chat is asked for as story only", async () => {
  const { universe, store } = fresh(), game: Line[] = [
    ["Odile Marsh", "*She unfolds a hand-drawn map.* \"Every Friday I run a game here. Tonight, the queen of the salt mines has lost her crown.\""],
    ["Nell Ashby", "My knight, Sir Aldous, searches the mine."], ["Odile Marsh", "\"A dwarf named Pim blocks the tunnel. What does your knight do?\""]];
  answers = [`${fact({ entry: "Odile Marsh", weight: 4, text: "Odile runs a game every Friday.", message: 1, quote: "Every Friday I run a game here" })}\n<story>In the game that Odile runs, Pim blocks the knight of {{user}}.</story>`];
  await readPart(universe, store, settings, { chat: chat(game), from: 1, to: 3 });
  assert.match(got[0]![0]!.content, /inside a game, a book, a play or a dream[^\n]*not a fact of the world/);
  const { open, stories } = proposals(universe, store);
  assert.deepEqual([open.map((p) => p.text), stories.length], [["Odile runs a game every Friday."], 1]);
});

test("a chat can be read again, and its proposals that wait are replaced", async () => {
  const { universe, store } = fresh(), lamp = (message: number, text: string) => fact({ entry: "Harbor", text, message });
  answers = [lamp(1, "First version."), fact({ entry: "Bram Tillery", text: "Second part.", message: 4 })];
  await readPart(universe, store, settings, { chat: chat(), from: 1, to: 2 });
  await readPart(universe, store, settings, { chat: chat(), from: 3, to: 4 });
  const other = readChat(jsonl([["Odile Marsh", "x"]], "other"), "Another.jsonl")!;
  answers = [fact({ entry: "Cliff-top", text: "From another chat.", message: 1 })];
  await readPart(universe, store, settings, { chat: other, from: 1, to: 1 });
  const look = (from: number, replace: boolean) => lookAtChat(universe, store, settings, { chat: chat(), from, replace }), texts = () => proposals(universe, store).open.map((p) => p.text);
  assert.deepEqual([look(1, true).waiting, look(3, true).waiting], [2, 1]);
  assert.match(look(1, false).first, /First version/);
  assert.doesNotMatch(look(1, true).first, /First version|Second part/);
  // A reading that fails replaces nothing.
  answers = ["Once upon a time…"];
  await assert.rejects(readPart(universe, store, settings, { chat: chat(), from: 1, to: 2, replace: true }));
  assert.equal(texts().length, 3);
  answers = [lamp(1, "Better.")];
  await readPart(universe, store, settings, { chat: chat(), from: 1, to: 2, replace: true });
  assert.deepEqual(texts(), ["From another chat.", "Better."]);
  assert.equal(look(0, false).readUpTo, 2);
});

test("what happened in the chat stays out of the world, and is told once", async () => {
  const { universe, store } = fresh(), read = (from: number, to: number, replace = false) => readPart(universe, store, settings, { chat: chat(), from, to, replace }), stories = () => proposals(universe, store).stories.map((s) => s.text);
  answers = ["<story>Odile lets Nell in.</story>", `${fact({ entry: "Harbor", text: "The fog bell is broken: its rope is rotten.", answer: "yes", message: 3 })}\n<story>She promises her the spare room.</story>`];
  assert.deepEqual(await read(1, 2), { added: 0, small: 0, story: true, cut: false });
  await read(3, 4);
  assert.deepEqual(stories(), ["Odile lets {{user}} in.\nShe promises her the spare room."]);
  assert.match(got[1]![1]!.content, /already happened[^\n]*\nOdile lets \{\{user\}\} in\./);
  assert.equal(proposals(universe, store).open[0]!.isAnswer, true);
  // Told anew when these messages are read again.
  answers = ["<story>Nell comes in.</story>"];
  await read(1, 2);
  assert.doesNotMatch(got[2]![1]!.content, /already happened/);
  assert.deepEqual(stories(), ["{{user}} comes in.\nShe promises her the spare room."]);
  answers = ["<story>Again.</story>"];
  await read(1, 2, true);
  assert.deepEqual(stories(), ["Again."]);
  forgetStory(universe, store, "chat-1");
  assert.deepEqual(stories(), []);
});

test("a reset forgets the chats, and changes no card", async () => {
  const { universe, store } = fresh(), read = () => readPart(universe, store, settings, { chat: chat(), from: 1, to: 4 }), paths = universe.paths();
  answers = [`${NEW}${fact({ entry: "Harbor", text: "Its bell buoys are tuned by hand." })}<story>They met.</story>`, NEW];
  await read();
  assert.deepEqual(proposals(universe, store).chats, [{ name: "Odile - evening", upTo: 4 }]);
  refuseProposal(universe, store, proposals(universe, store).open[0]!.id);
  resetLearning(universe, store);
  assert.deepEqual(proposals(universe, store), { open: [], refused: [], stories: [], chats: [], hasLog: false });
  assert.equal(lookAtChat(universe, store, settings, { chat: chat() }).readUpTo, 0);
  assert.deepEqual(universe.paths(), paths);
  assert.equal((await read()).added, 1);
});

test("reading a whole chat again also forgets what was refused from it", async () => {
  const { universe, store } = fresh(), other = readChat(jsonl([["Odile Marsh", "x"]], "other"), "Another.jsonl")!, refused = () => proposals(universe, store).refused.map((p) => p.name);
  answers = [NEW, fact({ entry: "Harbor", text: "From another chat.", message: 1 }), "<none/>", NEW];
  await readPart(universe, store, settings, { chat: chat(), from: 1, to: 4 });
  await readPart(universe, store, settings, { chat: other, from: 1, to: 1 });
  for (const p of proposals(universe, store).open) refuseProposal(universe, store, p.id);
  const look = (from: number) => lookAtChat(universe, store, settings, { chat: chat(), from, replace: true });
  assert.deepEqual([look(1).refused, look(2).refused], [1, 0]);
  assert.doesNotMatch(look(1).first, /Tobias Wren: Tobias/);
  await readPart(universe, store, settings, { chat: chat(), from: 2, to: 4, replace: true });
  assert.deepEqual(refused(), ["Harbor", "Tobias Wren"]);
  assert.equal((await readPart(universe, store, settings, { chat: chat(), from: 1, to: 4, replace: true })).added, 1);
  assert.deepEqual(refused(), ["Harbor"]);
});

test("the export has what helps to find a problem, and nothing private but quotes", async () => {
  const { universe, store } = fresh(), secret = { ...settings, key: "sk-secret" };
  answers = [`${NEW}${fact({ entry: "Harbor", weight: 1, text: "A hook hangs near the door.", message: 1 })}`, "Once upon a time…"];
  await readPart(universe, store, secret, { chat: chat(), from: 1, to: 4, language: "French" });
  await assert.rejects(readPart(universe, store, secret, { chat: chat(), from: 1, to: 4 }));
  const [wren] = proposals(universe, store).open;
  acceptProposal(universe, store, { id: wren!.id, text: "He tunes them." });
  const file = exportLearning(universe, store), [good, bad] = file.readings, text = JSON.stringify(file);
  assert.deepEqual([file.proposals.shown.length, file.proposals.small.length, file.proposals.accepted[0]!.text], [0, 1, "He tunes them."]);
  assert.match(file.proposals.accepted[0]!.proposed!, /lost an ear/);
  assert.deepEqual([good!.model, good!.language, good!.from, good!.to, good!.error, good!.calls.length], ["m", "French", 1, 4, undefined, 1]);
  assert.match(good!.calls[0]!.answer!, /<fact>/);
  assert.deepEqual([bad!.calls[0]!.answer, /not read/.test(bad!.error!)], ["Once upon a time…", true]);
  // Neither the key, nor a folder, nor what nobody quoted.
  for (const no of ["sk-secret", dir, "I am Nell"]) assert.ok(!text.includes(no), no);
});

test("a new person gets a card in the place where they live, and is never a small detail", async () => {
  const { universe, store } = fresh();
  answers = [`${fact({ entry: "Tobias Wren", type: "character", inside: "harbor", weight: 2, text: "Tobias Wren tunes the bell buoys. He lost an ear." })
    .replace("</fact>", '<quote message="4">Tobias Wren tunes the bell buoys.</quote>\n<quote message="4">He lost an ear to one of them.</quote>\n</fact>')}
    ${fact({ entry: "Odile Marsh", weight: 3, text: "She never sleeps in summer.", message: 1 })}${fact({ entry: "Harbor", weight: 3, text: "A hook hangs near the door.", message: 1 })}`];
  assert.deepEqual(await readPart(universe, store, settings, { chat: chat(), from: 1, to: 4 }).then(({ added, small }) => [added, small]), [2, 1]);
  const { open } = proposals(universe, store), wren = open.find((p) => p.name === "Tobias Wren")!, harbor = universe.loadAll().find((c) => c.name === "Harbor")!;
  assert.deepEqual([wren.kind, wren.inside, wren.passages.map((q) => [q.message, q.isExact])], ["new", harbor.rel, [[4, true], [4, true]]]);
  const { path } = acceptProposal(universe, store, { id: wren.id, text: wren.text });
  assert.match(path!, /harbor\/tobias-wren\.md$/);
  assert.ok(universe.loadAll().find((c) => c.rel === path)!.tags.includes("character"));
});

test("the export has no name of the user, however it is written", async () => {
  const { universe, store } = fresh();
  answers = [`${fact({ entry: "Harbor", text: "The pier is closed.", message: 2, quote: "I am Nell, a painter" })}<story>Nell Ashby, or nell_a, met Odile. ASHBY paints. Nellie waves to {{user}}.</story>`];
  await readPart(universe, store, settings, { chat: chat(), from: 1, to: 4 });
  const text = JSON.stringify(exportLearning(universe, store));
  assert.doesNotMatch(text, /nell(?!ie)|ashby/i);
  assert.match(text, /Nellie waves to \{\{user\}\}\./);
  assert.match(text, /I am \{\{user\}\}, a painter/);
});

test("a chat of a group in another kind of story is read as well", async () => {
  const file = (name: string) => readFileSync(fileURLToPath(new URL(`../../src/test/fantasy/${name}`, import.meta.url)), "utf8"), root = join(dir, "fantasy");
  const universe = createWorld("The Hollow North", root), store = new LearnStore(join(dir, "learned-fantasy")), read = readChat(file("chat.jsonl"), "The road north.jsonl")!, last = read.messages.length;
  assert.deepEqual(importJson(universe, JSON.parse(file("lorebook.json"))).errors, []);
  const view = lookAtChat(universe, store, settings, { chat: read });
  assert.deepEqual([view.you, view.others, view.parts.length], [["Rowan Ashdown"], ["Ysolt Brandt", "Pip Thistlewick", "Korrin Vale"], 1]);
  assert.match(view.first, /\[23\] Korrin Vale: [\s\S]*Cassius Thorne/);
  const said = (n: number, quote: string) => `<quote message="${n}">${quote}</quote>`;
  answers = [`<fact><entry>Hushwater</entry><type>location</type><weight>5</weight><text>Nobody speaks above a whisper in Hushwater, because the ice listens. Nobody stays two nights.</text>${said(13, "nobody speaks above a whisper in Hushwater")}${said(15, "Nobody stays two.")}</fact>
    <fact><entry>Cassius Thorne</entry><type>character</type><inside>Lanternford</inside><weight>3</weight><text>Cassius Thorne, a bookbinder, buys drowned things.</text>${said(23, "He buys drowned things")}</fact>
    <fact><entry>Korrin Vale</entry><weight>4</weight><text>Korrin was a captain at the siege of Hale.</text>${said(6, "I was a captain at the siege of Hale.")}</fact>
    <fact><entry>Rowan Ashdown</entry><type>character</type><weight>4</weight><text>Rowan has a scar.</text>${said(5, "the old burn scar")}</fact>
    <story>Pip owes Rowan twelve silver.</story>`];
  assert.deepEqual(await readPart(universe, store, settings, { chat: read, from: 1, to: last }), { added: 3, small: 0, story: true, cut: false });
  const { open, stories } = proposals(universe, store);
  assert.deepEqual(open.map((p) => [p.name, p.kind, p.type, p.inside !== undefined]), [["Hushwater", "new", "locations", false], ["Cassius Thorne", "new", "characters", true], ["Korrin Vale", "card", "lore", false]]);
  assert.ok(open.every((p) => p.passages.every((q) => q.isExact)));
  assert.equal(stories[0]!.text, "Pip owes {{user}} twelve silver.");
});

test("only the demo world offers its example chat", () => {
  const { universe } = fresh(), chats = join(dir, "chats");
  assert.equal(exampleChat(universe, chats), undefined);
  mkdirSync(chats);
  writeFileSync(join(chats, "A foggy evening.jsonl"), jsonl(LINES));
  assert.equal(exampleChat(universe, chats), undefined);
  writeFileSync(universe.settings, `${readFileSync(universe.settings, "utf8")}demo: "x"\n`);
  assert.deepEqual(exampleChat(universe, chats), { name: "A foggy evening.jsonl", path: join(chats, "A foggy evening.jsonl") });
});

test("the example chat of the demo world can be read", () => {
  const demoWorld = new Universe(demo), { name, path } = exampleChat(demoWorld)!, read = readChat(readFileSync(path, "utf8"), name)!;
  const view = lookAtChat(demoWorld, new LearnStore(join(dir, "learned-demo")), settings, { chat: read });
  assert.deepEqual([view.you, view.others, view.bots], [["Robin"], ["Odile Marsh", "Bram Tillery"], ["Bram Tillery", "Odile Marsh"]]);
  assert.ok(view.messages > 40 && view.parts.length >= 1);
});

test("the file of the proposals starts with the name of the world", () => {
  assert.deepEqual([proposalsFile("Isle: the/end?", "2026-01-02"), proposalsFile("??", "2026-01-02")], ["Isle the end - proposals - 2026-01-02.json", "world - proposals - 2026-01-02.json"]);
});
