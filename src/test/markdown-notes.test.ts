import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { crc32, deflateRawSync } from "node:zlib";
import { listBackups } from "../core/backup.js";
import { build } from "../core/export.js";
import { lint } from "../core/lint.js";
import { addMarkdownNotes, lookAtNotes, type NoteFile, plainText } from "../core/markdown-notes.js";
import { readNotes } from "../core/notes.js";
import { Universe } from "../core/universe.js";
import { createWorld } from "../core/worlds.js";
import { readZip } from "../core/zip.js";

const DEMO = fileURLToPath(new URL("../../demo", import.meta.url)), dir = mkdtempSync(join(tmpdir(), "lore-vault-"));
after(() => rmSync(dir, { recursive: true, force: true }));
let made = 0;
const empty = () => createWorld("Pinefall", join(dir, `world-${++made}`));
const demo = () => { const root = join(dir, `world-${++made}`); cpSync(DEMO, root, { recursive: true }); return new Universe(root); };

/** An invented vault, with what such vaults usually have. */
const VAULT: NoteFile[] = Object.entries({
  "Pinefall vault/Home.md": "# Home\n- [[Sawmill]]\n- [[Greta Lunn]]",
  "Pinefall vault/People/Greta Lunn.md": "---\naliases: [the miller, Greta]\ntags: [npc, wip]\nage: 48\nhome: \"[[Sawmill]]\"\ncssclasses: wide\nsummary: Runs the [[Sawmill]] alone\n---\n# Greta Lunn\n![[greta.png]]\nGreta runs the [[Places/Sawmill|old mill]] since the flood. %%She opened the gates herself.%%\n\n> [!quote] Her motto\n> Wood does not lie.\n",
  "Pinefall vault/People/Crew/Oskar.md": "Oskar works for [[Greta Lunn]].",
  "Pinefall vault/People/Stub.md": "",
  "Pinefall vault/Places/Places.md": "All the places.",
  "Pinefall vault/Places/Sawmill/Sawmill.md": "A mill on the [[Black River]].",
  "Pinefall vault/Places/Sawmill/Log pond.md": "---\ntype: location\n---\nDeep and cold.",
  "Pinefall vault/Places/Sawmill/Rusty axe.md": "---\ntype: Item\nparent: [[Greta Lunn]]\n---\nIts handle is new.",
  "Pinefall vault/Places/Upstream/Black River.md": "It floods in spring.",
  "Pinefall vault/Notes/Idea.md": "---\ntags: [unclosed\n---\nA bridge?",
  "Pinefall vault/Templates/Person.md": "Name: ",
  "Pinefall vault/.obsidian/plugins/x.md": "no",
  "Pinefall vault/People/greta.png": "no",
}).map(([path, text]) => ({ path, text }));

test("Obsidian's own marks leave a plain text, and what is hidden comes apart", () => {
  const plain = (s: string) => plainText(s).text;
  assert.equal(plain("[[Harbor|the harbor]], [[Places/Harbor]], [[Harbor#History]], [[#Rooms]], ![[Harbor]] and ![[map.png|300]]."), "the harbor, Harbor, Harbor, Rooms, Harbor and .");
  assert.equal(plain("[site](https://a.example/x_(y)) ![pic](a.png) ==bold== a == b ^block-1"), "site  bold a == b");
  assert.equal(plain("| [[Harbor\\|here]] |"), "| here |");
  assert.equal(plain("Mood:: tense\nIn the text:: too"), "Mood: tense\nIn the text: too");
  assert.equal(plain("> [!secret]- For later\n> It sank."), "> For later\n> It sank.");
  assert.equal(plain("a\n```dataview\nLIST\n```\n```js\nx[[y]]\n```"), "a\n\n```js\nx[[y]]\n```");
  assert.deepEqual(plainText("One %%two\nlines [[X|y]]%% three.<!-- four -->"), { text: "One  three.", hidden: ["two\nlines y", "four"] });
});

test("a vault becomes a tree of cards, and nothing is lost on the way", () => {
  const u = empty(), before = u.paths(), view = lookAtNotes(u, { files: VAULT });
  assert.deepEqual(view.folders, [
    { folder: "", place: "_inbox", count: 1 }, { folder: "Notes", place: "_inbox", count: 1 }, { folder: "People", place: "characters", count: 3 },
    { folder: "Places", place: "locations", count: 5 }, { folder: "Templates", place: "skip", count: 1 },
  ]);
  assert.deepEqual(view.items.filter((i) => !i.isOn).map((i) => [i.name, i.why]).sort(), [["Crew", undefined], ["Places", "index"], ["Stub", "empty"], ["Upstream", undefined]]);
  assert.deepEqual(view.damaged, ["Notes/Idea.md"]);
  assert.deepEqual(u.paths(), before); // looking writes nothing

  const { cards, toSort } = addMarkdownNotes(u, { files: VAULT });
  assert.deepEqual([cards, toSort, listBackups(u).length], [10, 2, 1]);
  assert.deepEqual(u.paths().filter((p) => !before.includes(p)), [
    "_inbox/home.md", "_inbox/idea.md", "characters/crew.md", "characters/crew/oskar.md", "characters/greta-lunn.md", "characters/greta-lunn/rusty-axe.md",
    "locations/sawmill.md", "locations/sawmill/log-pond.md", "locations/upstream.md", "locations/upstream/black-river.md",
  ]);
  const greta = u.loadAll().find((c) => c.name === "Greta Lunn")!;
  assert.deepEqual([greta.keys, greta.summary, greta.tags], [["Greta Lunn", "the miller", "Greta"], "Runs the Sawmill alone", ["character"]]);
  assert.equal(greta.text, "Greta runs the old mill since the flood.\n\n> Her motto\n> Wood does not lie.\n\n{{children}}");
  assert.equal(readNotes(u, greta.rel), "age: 48\nhome: Sawmill\ntags: npc, wip\n\nShe opened the gates herself.");
  assert.deepEqual(u.loadAll().find((c) => c.name === "Rusty axe")!.tags, ["item"]);
  assert.match(readNotes(u, "_inbox/idea.md"), /unclosed/);
  assert.ok(!build(u).json!.includes("opened the gates"));
  assert.deepEqual(lint(u.loadAll(), u.config()).filter((p) => p.level === "error"), []);
});

test("one chooses where a folder goes, and which notes to take", () => {
  const u = empty(), only = (path: string) => VAULT.map((f) => bare(f.path)).filter((p) => p !== path);
  const bare = (p: string) => p.replace("Pinefall vault/", "");
  addMarkdownNotes(u, { files: VAULT, places: { "": "skip", Notes: "lore", Places: "skip" }, ticks: { "People/Stub.md": true, "People/Greta Lunn.md": false } });
  assert.deepEqual(u.paths().filter((p) => p !== "_index.md"), ["characters/crew.md", "characters/crew/oskar.md", "characters/stub.md", "lore/idea.md"]);
  const none = Object.fromEntries(only("").map((p) => [p, false]));
  assert.throws(() => addMarkdownNotes(u, { files: VAULT, ticks: none }), /ticked/);
  // What is inside a note that is left out goes up.
  const v = empty();
  addMarkdownNotes(v, { files: VAULT, ticks: { ...none, "Places/Sawmill/Log pond.md": true } });
  assert.deepEqual(v.paths(), ["_index.md", "locations/log-pond.md"]);
  for (const files of [undefined, [], [{ path: "a.txt", text: "" }], [{ path: "a.md" }]]) assert.throws(() => lookAtNotes(u, { files: files as never }), /notes|note/);
});

test("a card that is there does not change, and can get new ones inside", () => {
  const u = demo(), before = u.read("characters/odile-marsh.md");
  const files = [
    { path: "Odile Marsh.md", text: "Another Odile." },
    { path: "Harbor/Rope walk.md", text: "Long and dusty." },
    { path: "../../../evil.md", text: "Out." },
    { path: "Tide bell.md", text: "---\nparent: '[[Saltmere]]'\ntype: item\n---\nIt rings." },
    { path: "Loop A.md", text: "---\nparent: Loop B\n---\nA" }, { path: "Loop B.md", text: "---\nup: '[[Loop A]]'\n---\nB" },
  ];
  assert.deepEqual(lookAtNotes(u, { files }).items.filter((i) => i.why).map((i) => [i.name, i.why, i.twin]), [["Odile Marsh", "twin", "characters/odile-marsh.md"]]);
  addMarkdownNotes(u, { files });
  assert.equal(u.read("characters/odile-marsh.md"), before);
  assert.ok(existsSync(u.file("locations/harbor/rope-walk.md")) && existsSync(u.file("items/tide-bell.md")));
  assert.ok(!existsSync(join(dir, "evil.md")) && !u.loadAll().some((c) => c.name === "evil"));
  assert.equal(u.loadAll().filter((c) => c.name.startsWith("Loop")).length, 2);
  addMarkdownNotes(u, { files, ticks: Object.fromEntries(files.map((f, i) => [f.path, i === 0])) }); // asked for
  assert.equal(u.read("characters/odile-marsh.md"), before);
  assert.equal(u.loadAll().filter((c) => c.name === "Odile Marsh").length, 2);
});

/** A zip with these files, as most programs write them. */
function zipOf(files: [path: string, text: string][], flags = 0x800): Blob {
  const parts: Buffer[] = [], list: Buffer[] = [];
  let at = 0;
  files.forEach(([path, text], i) => {
    const name = Buffer.from(path), raw = Buffer.from(text), isPacked = i % 2 === 0, data = isPacked ? deflateRawSync(raw) : raw;
    const common = Buffer.alloc(26);
    [[20, 0], [flags, 2], [isPacked ? 8 : 0, 4]].forEach(([v, o]) => common.writeUInt16LE(v!, o!));
    [[crc32(raw), 10], [data.length, 14], [raw.length, 18]].forEach(([v, o]) => common.writeUInt32LE(v!, o!));
    common.writeUInt16LE(name.length, 22);
    const head = Buffer.concat([Buffer.from("PK\x03\x04", "latin1"), common, name, data]), end = Buffer.alloc(14);
    end.writeUInt32LE(at, 10);
    list.push(Buffer.concat([Buffer.from("PK\x01\x02\x14\x00", "latin1"), common, end, name]));
    parts.push(head);
    at += head.length;
  });
  const all = Buffer.concat(list), end = Buffer.alloc(22);
  end.write("PK\x05\x06", "latin1");
  end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(all.length, 12); end.writeUInt32LE(at, 16);
  return new Blob([Buffer.concat([...parts, all, end])]);
}

test("only the notes of a zip are read, and a wrong one says so", async () => {
  const isMd = (p: string) => p.endsWith(".md"), files: [string, string][] = [["Vault/Été.md", "Chaud. ".repeat(500)], ["Vault/b.md", "Plain"], ["Vault/map.png", "x"], ["Vault/c.md", ""]];
  assert.deepEqual(await readZip(zipOf(files), isMd), files.filter(([p]) => isMd(p)).map(([path, text]) => ({ path, text })));
  await assert.rejects(readZip(zipOf(files, 0x801), isMd), /password/);
  await assert.rejects(readZip(zipOf(files), isMd, 1000), /too large/);
  await assert.rejects(readZip(new Blob(["not a zip"]), isMd), /damaged/);
  await assert.rejects(readZip(zipOf(files).slice(200), isMd), /damaged/);
});

test("a zip made by another program is read too", { skip: !has("zip") }, async () => {
  const root = join(dir, "zipped");
  for (const { path, text } of VAULT) { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text); }
  execFileSync("zip", ["-q", "-r", "vault.zip", "Pinefall vault"], { cwd: root });
  const files = await readZip(new Blob([readFileSync(join(root, "vault.zip"))]), (p) => p.endsWith(".md"));
  assert.deepEqual(lookAtNotes(empty(), { files }), lookAtNotes(empty(), { files: VAULT }));
});
function has(program: string) { try { execFileSync(program, ["-v"], { stdio: "ignore" }); return true; } catch { return false; } }
