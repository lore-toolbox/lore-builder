import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { backUp } from "../core/backup.js";
import { DEFAULTS } from "../core/config.js";
import { duplicateWorld } from "../core/duplicate.js";
import { build } from "../core/export.js";
import { LibraryFolder } from "../core/library-folder.js";
import { Publisher } from "../core/publish.js";
import { keepShareId, shareId } from "../core/shared-world.js";
import { hash, Universe } from "../core/universe.js";
import { RecentWorlds } from "../core/worlds.js";
import { createLoreServer } from "../server.js";

const DEMO = fileURLToPath(new URL("../../demo", import.meta.url)), CLI = fileURLToPath(new URL("../cli.js", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "lore-duplicate-")), ID = "11111111-2222-4333-8444-555555555555", CARD = "characters/bram-tillery.md";
after(() => rmSync(dir, { recursive: true, force: true }));
let made = 0;
const place = (name: string) => join(dir, `${++made}-${name}`);
/** Every file of a folder, with what is in it. */
const filesOf = (root: string) => Object.fromEntries(readdirSync(root, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  .map((f) => join(f.parentPath, f.name)).map((f) => [relative(root, f).replaceAll("\\", "/"), hash(readFileSync(f))]).sort());
/** A world that was exported, shared and backed up, with a card that has an id of JanitorAI. */
function used(): Universe {
  const u = new Universe(place("original"));
  cpSync(DEMO, u.root, { recursive: true, filter: (f) => f !== join(DEMO, "card-images") });
  const card = u.loadAll().find((c) => c.rel === CARD)!;
  card.meta.id = ID;
  u.save(card);
  assert.ok(build(u, true).json);
  keepShareId(u, "abcdef01-2345-4678-89ab-cdef01234567");
  mkdirSync(join(u.trash, "x"), { recursive: true });
  backUp(u);
  return u;
}

test("a copy has the cards, notes, bots and page, and the original does not change", () => {
  const u = used(), before = filesOf(u.root), copy = duplicateWorld(u, " Saltmere, a try ", place("copy")), now = filesOf(copy.root);
  assert.deepEqual(filesOf(u.root), before);
  assert.equal(copy.name, "Saltmere, a try");
  const isPart = (f: string) => /^(world|notes|bots|page)\//.test(f);
  assert.deepEqual(Object.keys(now), [...Object.keys(before).filter(isPart), "world.yaml"].sort());
  assert.deepEqual(Object.keys(now).filter((f) => isPart(f) && now[f] !== before[f]), [`world/${CARD}`], "only the card with an id is written again");
  assert.deepEqual([...copy.config().genericKeys], [...u.config().genericKeys]);
  // Bots and levels name cards by their file.
  assert.deepEqual(copy.loadAll().map((c) => c.rel), u.loadAll().map((c) => c.rel));
});

test("nothing ties a copy to the original", () => {
  const u = used(), publisher = new Publisher(place("home"), async () => "private");
  publisher.setOwnRepo(u.root, "git@example.invalid:me/saltmere.git");
  const copy = duplicateWorld(u, "Try", place("copy"));
  assert.equal(shareId(copy), "");
  assert.ok(shareId(u));
  assert.ok(!readFileSync(copy.settings, "utf8").includes("Recognizes this world"));
  assert.equal(publisher.ownRepo(copy.root), "");
  assert.deepEqual(copy.knownIds(), {});
  assert.ok(!Object.values(copy.loadAll()).some((c) => c.id));
  assert.equal(u.loadAll().find((c) => c.rel === CARD)!.id, ID);
});

test("in the library, the bots of a copy are not versions of the original ones", async () => {
  const u = used(), home = place("home"), folder = new LibraryFolder(place("library"), home), recent = new RecentWorlds(join(home, "recent.json"));
  mkdirSync(home, { recursive: true });
  const server = createLoreServer(recent, { ...DEFAULTS }, { configFile: join(home, "config.yaml"), folder, publisher: new Publisher(home, async () => "private") });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  try {
    const post = async (path: string, root: string, body: unknown) => (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/${path}`, { method: "POST", headers: { "Content-Type": "application/json", "X-World": encodeURIComponent(root) }, body: JSON.stringify(body) })).json() as Promise<any>;
    const file = "odile-marsh.yaml", original = await post("library/save", u.root, { file });
    assert.equal(original.kind, "added");
    const image = () => hash(readFileSync(join(folder.root, original.file))), before = image();
    const { root } = await post("world/duplicate", u.root, { name: "Try", folder: place("copy") }), copy = new Universe(root);
    // A bot that changes in the copy goes there next to the original one.
    writeFileSync(join(copy.bots, file), readFileSync(join(copy.bots, file), "utf8").replace(/^name: .*/m, "name: Odile Marsh\ncreator_notes: Only a try."));
    const other = await post("library/save", root, { file });
    assert.equal(other.kind, "added");
    assert.notEqual(other.file, original.file);
    assert.equal(image(), before);
    assert.equal((await post("library/save", u.root, { file })).kind, "same");
    assert.notEqual(shareId(copy), shareId(u));
  } finally { server.close(); server.closeAllConnections(); }
});

test("an id goes away even from a card that cannot be read, and its text stays", () => {
  const u = used(), broken = `---\nname: [oops\nid: ${ID}\n---\nid: this line is text\n`;
  writeFileSync(u.file("characters/broken.md"), broken);
  const copy = duplicateWorld(u, "Try", place("copy"));
  assert.equal(copy.read("characters/broken.md"), "---\nname: [oops\n---\nid: this line is text\n");
  assert.equal(u.read("characters/broken.md"), broken);
});

test("a copy is refused under the same name, inside the original, or over something", () => {
  const u = used(), taken = place("taken"), empty = place("empty");
  assert.throws(() => duplicateWorld(u, "saltmere ", place("copy")), /another name/);
  assert.throws(() => duplicateWorld(u, "", place("copy")), /Give the copy a name/);
  assert.throws(() => duplicateWorld(u, "Try", join(u.root, "world", "try")), /inside the original/);
  assert.throws(() => duplicateWorld(u, "Try", u.root), /inside the original/);
  assert.throws(() => duplicateWorld(u, "Try", "try"), /full path/);
  mkdirSync(taken); writeFileSync(join(taken, "mine.txt"), "Mine.");
  assert.throws(() => duplicateWorld(u, "Try", taken), /not empty/);
  assert.deepEqual(readdirSync(taken), ["mine.txt"]);
  mkdirSync(empty);
  assert.equal(duplicateWorld(u, "Try", empty).name, "Try");
  assert.ok(!existsSync(`${empty}.partial`));
});

test("a link to a file becomes a file, so that the copy cannot change the original", { skip: process.platform === "win32" }, () => {
  const u = used(), outside = place("shared.md");
  writeFileSync(outside, "---\nname: Shared\nkeys: [shared]\n---\nText.\n");
  symlinkSync(outside, u.file("characters/shared.md"));
  const folder = place("shared"), loop = u.file("characters/loop");
  mkdirSync(folder);
  cpSync(outside, join(folder, "inner.md"));
  symlinkSync(folder, u.file("characters/more"));
  const copy = duplicateWorld(u, "Try", place("copy"));
  for (const path of ["characters/shared.md", "characters/more/inner.md"]) writeFileSync(copy.file(path), "Changed.");
  for (const path of [outside, join(folder, "inner.md")]) assert.match(readFileSync(path, "utf8"), /Text\./);
  symlinkSync(u.world, loop);
  const to = place("copy");
  assert.throws(() => duplicateWorld(u, "Try", to), /contains it/);
  assert.ok(!existsSync(to) && !existsSync(`${to}.partial`));
});

test("the command line duplicates a world", () => {
  const u = used(), to = place("copy"), home = place("home");
  mkdirSync(home);
  const env = { ...process.env, HOME: home, USERPROFILE: home, APPDATA: home, XDG_CONFIG_HOME: home };
  const said = execFileSync(process.execPath, [CLI, "duplicate", u.root, to, "--name", "Try"], { encoding: "utf8", env });
  assert.equal(said, `Saltmere -> ${to}\n`);
  assert.equal(new Universe(to).name, "Try");
  const failed = spawnSync(process.execPath, [CLI, "duplicate", u.root, place("copy")], { encoding: "utf8", env });
  assert.notEqual(failed.status, 0);
  assert.match(failed.stdout + failed.stderr, /Give the copy a name/);
});
