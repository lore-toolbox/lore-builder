import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { listBots, saveBot, setBotImage } from "../core/bots.js";
import { contentId, type LibraryImage } from "../core/library.js";
import { readIndex } from "../core/library-index.js";
import { isShelf, nameHere, type RepoFiles, type Shelved, Shelves } from "../core/library-layout.js";
import { readPage, savePage } from "../core/page.js";
import { Publisher } from "../core/publish.js";
import { isOurReadme, sealed } from "../core/readme.js";
import { exportBot } from "../core/sillytavern.js";
import { shareId } from "../core/shared-world.js";
import { Universe } from "../core/universe.js";

const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", ODILE = "odile-marsh.yaml";
const DEMO = fileURLToPath(new URL("../../demo", import.meta.url)), dir = mkdtempSync(join(tmpdir(), "lore-layout-"));
Object.assign(process.env, { GIT_AUTHOR_NAME: "Demo", GIT_AUTHOR_EMAIL: "demo@example.invalid", GIT_COMMITTER_NAME: "Demo", GIT_COMMITTER_EMAIL: "demo@example.invalid" });
after(() => rmSync(dir, { recursive: true, force: true }));

const bot = (path: string, name: string, world = "", id = ""): Shelved => ({ path, key: id ? `${id}/${name.toLowerCase()}.yaml` : `~${name}\n`, image: { path, name, creator: "", world, cards: 1, hasTree: id !== "", scenario: "" } satisfies LibraryImage });
const file = (n: number) => ({ id: String(n), size: 1 });
/** Moves everything to its place. Then, nothing moves again. */
function arranged(images: Shelved[], others: string[] = [], pages: { folder: string; world: string }[] = [], ours: string[] = []) {
  const files: RepoFiles = new Map([...images.map((i) => i.path), ...others].map((p, n) => [p, file(n)])), before = [...files.values()].map((f) => f.id), kept = before.length - ours.length;
  const shelves = new Shelves(files, images, pages), moves = shelves.arrange((p) => ours.includes(p));
  assert.equal(new Set([...files.values()].map((f) => f.id)).size, kept, "nothing is lost");
  const now = images.map((i) => ({ ...i, path: moves.find((m) => m.from === i.path)?.to ?? i.path }));
  assert.deepEqual(new Shelves(new Map(files), now, pages).arrange(() => false), []);
  return [...files.keys()].sort();
}

test("the bots of a world share its folder, and two worlds of the same name do not", () => {
  assert.deepEqual(arranged([bot("Sea - Ann/Sea - Ann.png", "Ann", "Sea", "world-one"), bot("Sea - Bo.png", "Bo", "Sea", "world-one"), bot("Ann - Sea/Ann - Sea.png", "Ann", "Sea", "world-two"), bot("Sea - Ann 3/Sea - Ann 3.png", "Ann", "Sea", "world-six")]),
    ["Sea 2/bots/Ann.png", "Sea 3/bots/Ann.png", "Sea 3/bots/Bo.png", "Sea/bots/Ann.png"]);
  // The one that has a page keeps its folder.
  assert.deepEqual(arranged([bot("A/A.png", "Ann", "Sea", "world-one"), bot("B/B.png", "Bo", "Sea", "world-two")], ["Sea/page.json"], [{ folder: "Sea", world: "world-two" }]), ["Sea 2/bots/A.png", "Sea/bots/B.png", "Sea/page.json"]);
});

test("a bot without a world, or from elsewhere, has a clear place too", () => {
  assert.deepEqual(arranged([bot("Ann/Ann.png", "Ann"), bot("Bo.png", "Bo"), bot("cards/Cy.png", "Cy"), bot("Dan/Dan.png", "Dan", "Dan's book"), bot("My dear Eve.png", "Eve", "Sea", "world-one")]),
    ["Dan's book/bots/Dan.png", "Sea/bots/My dear Eve.png", "Without a world/bots/Ann.png", "Without a world/bots/Bo.png", "cards/Without a world/bots/Cy.png"]);
  // Two with the same name, without anything that tells them apart.
  assert.deepEqual(arranged([bot("Ann/Ann.png", "Ann"), bot("Ann.png", "Ann")]), ["Without a world/bots/Ann 2.png", "Without a world/bots/Ann.png"]);
  // A folder that someone made stays around the world.
  assert.deepEqual(arranged([bot("Coast/Sea - Ann/Sea - Ann.png", "Ann", "Sea", "world-one"), bot("Coast/Sea - Bo.png", "Bo", "Sea", "world-one")]), ["Coast/Sea/bots/Ann.png", "Coast/Sea/bots/Bo.png"]);
});

test("what someone added is kept, next to its bot", () => {
  assert.deepEqual(arranged([bot("Sea - Ann/Sea - Ann.png", "Ann", "Sea", "world-one")], ["Sea - Ann/README.md", "Sea - Ann/more/notes.txt", "Sea/mine.txt", "other.md"]),
    ["Sea/Ann/README.md", "Sea/Ann/more/notes.txt", "Sea/bots/Ann.png", "Sea/mine.txt", "other.md"]);
  assert.deepEqual(arranged([bot("Sea - Ann/Sea - Ann.png", "Ann", "Sea", "world-one")], ["Sea - Ann/README.md"], [], ["Sea - Ann/README.md"]), ["Sea/bots/Ann.png"]);
  // A folder with other capitals would be the same one on Windows, and a world published with its files is not touched.
  assert.deepEqual(arranged([bot("Sea - Ann.png", "Ann", "Sea", "world-one")], ["sea/mine.txt"]), ["Sea 2/bots/Ann.png", "sea/mine.txt"]);
  assert.deepEqual(arranged([bot("Sea - Ann.png", "Ann", "Sea", "world-one")], ["Sea/world.yaml"]), ["Sea 2/bots/Ann.png", "Sea/world.yaml"]);
  // The folder of a bot can also be the one of a world, or have other bots.
  assert.deepEqual(arranged([bot("Sea/Sea.png", "Sea"), bot("Sea/Cy/Cy.png", "Cy")], ["Sea/mine.txt"]), ["Sea/Without a world/bots/Cy.png", "Sea/mine.txt", "Without a world/bots/Sea.png"]);
  assert.deepEqual([isShelf("Sea", ["Sea/bots/Ann.png"]), isShelf("Sea", ["Sea/bots/Ann.png", "Sea/world.yaml"]), isShelf("Sea", ["Sea/x.md", "Seaside/page.json"])], [true, false, false]);
});

test("a new version takes the place of the former one, and a world with a new name keeps everything", () => {
  const ann = bot("Sea/bots/Ann.png", "Ann", "Sea", "world-one"), bo = bot("Sea/bots/Bo.png", "Bo", "Sea", "world-one");
  const put = (from: Shelved, name: string, world: string, others: string[] = []) => {
    const files: RepoFiles = new Map([ann.path, bo.path, ...others].map((p, n) => [p, file(n)])), next = bot("", name, world, "world-one");
    const { path, folderWas } = new Shelves(files, [ann, bo], []).put(`${world} - ${name}.png`, next, file(9), from.path);
    assert.equal(files.get(path)!.id, "9");
    return [path, folderWas, [...files.keys()].sort()];
  };
  assert.deepEqual(put(ann, "Ann", "Sea"), ["Sea/bots/Ann.png", undefined, ["Sea/bots/Ann.png", "Sea/bots/Bo.png"]]);
  assert.deepEqual(put(ann, "Anna", "Sea"), ["Sea/bots/Anna.png", undefined, ["Sea/bots/Anna.png", "Sea/bots/Bo.png"]]);
  assert.deepEqual(put(ann, "Bo", "Sea"), ["Sea/bots/Bo 2.png", undefined, ["Sea/bots/Bo 2.png", "Sea/bots/Bo.png"]]);
  assert.deepEqual(put(ann, "Ann", "Coast", ["Sea/mine.txt"]), ["Coast/bots/Ann.png", "Sea", ["Coast/bots/Ann.png", "Coast/bots/Bo.png", "Coast/mine.txt"]]);
  assert.deepEqual([nameHere("Sea 2/bots/Ann.png", ann.image), nameHere("x/Ann.png", ann.image), nameHere("Without a world/bots/Ann.png", { ...ann.image, world: "" })], ["Sea - Ann.png", "Ann.png", "Ann.png"]);
});

/** A repo as version 0.7.0 left it, with a page and two bots, and what its owner changed. */
function former() {
  const u = new Universe(join(dir, "world")), repo = join(dir, "former.git"), work = join(dir, "work");
  cpSync(DEMO, u.root, { recursive: true, filter: (f) => f !== join(DEMO, "page") });
  const git = (...args: string[]) => execFileSync("git", ["-C", repo, "-c", "core.quotePath=false", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const imageOf = (file: string) => { const { fileName, data } = exportBot(u, file, true).png!; return { name: fileName, image: Buffer.from(data, "base64") }; };
  const bots = listBots(u).bots.map((b) => imageOf(b.file)), world = { id: shareId(u), universe: u }, portrait = Buffer.from(PIXEL, "base64"), map = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1]);
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", repo]);
  execFileSync("git", ["clone", "-q", repo, work], { stdio: "ignore" });
  const write = (path: string, content: string | Buffer) => { mkdirSync(dirname(join(work, path)), { recursive: true }); writeFileSync(join(work, path), content); };
  for (const { name, image } of bots) { const title = name.replace(".png", ""); write(`${title}/${name}`, image); write(`${title}/README.md`, sealed(`# ${title}`, "library")); }
  const page = sealed("# Saltmere\n\nFog.\n\n![Map of Saltmere](map-of-saltmere.jpg)\n\n## Who you chat with\n\n### Odile Marsh\n\n![Odile Marsh](odile-marsh.png)\n\nShe keeps the light.\n\n*Made with [Lore Builder](https://github.com/vmorsiani/lore-builder)*", "page");
  write("Saltmere/README.md", page);
  write("Saltmere/map-of-saltmere.jpg", map);
  write("Saltmere/odile-marsh.png", portrait);
  write("Saltmere/page.json", JSON.stringify({ format: "lore-builder-page", version: 1, world: world.id, name: "Saltmere", files: { "README.md": contentId(Buffer.from(page)), "map-of-saltmere.jpg": contentId(map), "odile-marsh.png": contentId(portrait) } }));
  write("Saltmere - Bram Tillery/README.md", "Mine");
  write("Saltmere/notes.txt", "Mine");
  write("README.md", sealed("# Library", "library"));
  const send = () => { for (const args of [["add", "-A"], ["commit", "-qm", "By hand"], ["push", "-q", "origin", "HEAD:main"]]) execFileSync("git", ["-C", work, ...args]); };
  send();
  return { u, repo, git, world, bots, imageOf, work, write, send, read: (path: string) => git("show", `main:${path}`), files: () => git("ls-tree", "-r", "--name-only", "main").trim().split("\n").filter((f) => !f.startsWith("thumbnails/")) };
}

test("a repo of version 0.7.0 moves when asked, in one change, and nothing is lost", async () => {
  const { u, repo, git, world, bots, imageOf, work, write, send, read, files } = former(), p = new Publisher(join(dir, "home"), async () => "private"), state = async () => (await p.libraryState(repo, [], undefined, [world])).state;
  const start = git("rev-parse", "main"), before = await state(), ids = () => new Set(git("ls-tree", "-r", "main").trim().split("\n").map((l) => l.split(/\s/)[2]!)), content = ids();
  assert.deepEqual(before.moves.map((m) => `${m.from} → ${m.to}`), [
    "Saltmere/map-of-saltmere.jpg → Saltmere/images/map-of-saltmere.jpg", "Saltmere/odile-marsh.png → Saltmere/images/portrait-odile-marsh.png",
    "Saltmere - Bram Tillery/Saltmere - Bram Tillery.png → Saltmere/bots/Bram Tillery.png", "Saltmere - Bram Tillery/README.md → Saltmere/Bram Tillery/README.md",
    "Saltmere - Ines Corran/Saltmere - Ines Corran.png → Saltmere/bots/Ines Corran.png", "Saltmere - Odile Marsh/Saltmere - Odile Marsh.png → Saltmere/bots/Odile Marsh.png"]);
  assert.deepEqual([before.isBehind, before.pages[0]!.folder], [false, "Saltmere"]);
  // Nothing else goes out before, and nothing moves by itself.
  for (const refused of [() => p.libraryPlan(repo, bots[0]!, []), () => p.refreshLibrary(repo), () => p.pagePlan(repo, world), () => p.removePage(repo, "Saltmere", before.pages[0]!.id)]) await assert.rejects(refused, /not in the folder of their world yet/);
  assert.equal(git("rev-parse", "main"), start);

  // The repo refuses, as when the connection stops: it is as before, and the same click works later.
  const hook = join(repo, "hooks/pre-receive");
  mkdirSync(dirname(hook), { recursive: true });
  writeFileSync(hook, "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  await assert.rejects(p.arrangeLibrary(repo, before.movesId));
  assert.equal(git("rev-parse", "main"), start);
  rmSync(hook);
  assert.deepEqual((await state()).moves, before.moves);

  await assert.rejects(p.arrangeLibrary(repo, "0"), /changed in the meantime/);
  await p.arrangeLibrary(repo, before.movesId);
  assert.equal(git("rev-list", "--count", `${start.trim()}..main`).trim(), "1");
  assert.deepEqual(files(), ["README.md", "Saltmere/Bram Tillery/README.md", "Saltmere/README.md", "Saltmere/bots/Bram Tillery.png", "Saltmere/bots/Ines Corran.png", "Saltmere/bots/Odile Marsh.png",
    "Saltmere/images/map-of-saltmere.jpg", "Saltmere/images/portrait-odile-marsh.png", "Saltmere/notes.txt", "Saltmere/page.json", "library.json"]);
  for (const { image } of bots) assert.ok(ids().has(contentId(image)) && content.has(contentId(image)));
  assert.equal(read("Saltmere/Bram Tillery/README.md"), "Mine");
  const page = read("Saltmere/README.md");
  assert.ok(isOurReadme(page, "page"));
  assert.match(page, /\(images\/map-of-saltmere\.jpg\)[\s\S]*### Odile Marsh\n\n!\[Odile Marsh\]\(images\/portrait-odile-marsh\.png\)\n\n<!-- get odile-marsh\.yaml -->\n\n\[\*\*Download this bot\*\*\]\(bots\/Odile%20Marsh\.png\?raw=true\)[\s\S]*She keeps the light\.\n\n<!-- about odile[\s\S]*## Bots of this world\n\n### Bram Tillery[\s\S]*### Ines Corran[\s\S]*<!-- \/others -->\n\n\*Made with/);
  assert.equal(page.match(/Download this bot\*\*\]/g)!.length, 3);
  assert.deepEqual(readIndex(read("library.json"))!.map((i) => i.path), ["Saltmere/bots/Bram Tillery.png", "Saltmere/bots/Ines Corran.png", "Saltmere/bots/Odile Marsh.png"]);
  const now = await state();
  assert.deepEqual([now.moves, now.isBehind], [[], false]);
  await p.arrangeLibrary(repo, before.movesId); // already done
  assert.equal(git("rev-list", "--count", `${start.trim()}..main`).trim(), "1");

  // The page then takes its bots along, and follows each of them.
  const { choices, hash } = readPage(u);
  savePage(u, hash, { ...choices, intro: "Fog.", items: [{ bot: ODILE, picture: true }] });
  await p.publishPage(repo, world, (await p.pagePlan(repo, world)).id);
  assert.equal((await state()).pages[0]!.isSame, true);
  const { others, ids: at } = await p.libraryState(repo, []);
  assert.equal(others.length, 3);
  await p.removeImage(repo, "Saltmere/bots/Odile Marsh.png", at["Saltmere/bots/Odile Marsh.png"]!);
  assert.ok(!read("Saltmere/README.md").includes("Odile%20Marsh.png"));
  assert.deepEqual([(await state()).pages[0]!.isSame, (await state()).isBehind], [true, false]);
  // Without its page, the folder keeps its bots, and what the owner wrote.
  await p.removePage(repo, "Saltmere", (await state()).pages[0]!.id);
  assert.match(read("Saltmere/README.md"), /^# Saltmere\n\n[^\n]+\n\n## Bram Tillery/);
  assert.ok(files().includes("Saltmere/notes.txt") && !files().some((f) => f.startsWith("Saltmere/images/")));

  // The world with all its files, in the same repo, does not go among them.
  const plan = await p.plan(u, repo);
  assert.deepEqual([plan.folder, plan.replaces], ["Saltmere 2", false]);
  await assert.rejects(p.plan(u, repo, { folder: "Saltmere" }), /has the bots of a library/);
  await p.publish(u, repo, {}, plan.id);
  setBotImage(u, ODILE, PIXEL);
  const after = await state();
  assert.deepEqual([after.moves, after.isBehind], [[], false]);

  // A bot with a new name, then the world.
  saveBot(u, ODILE, listBots(u).bots.find((b) => b.file === ODILE)!.hash, { name: "Odile" });
  const send1 = async () => { const image = imageOf(ODILE), local = [{ path: image.name, id: contentId(image.image), key: `${world.id}/${ODILE}` }], done = await p.libraryPlan(repo, image, local); await p.publishImage(repo, image, local, done.id); return done; };
  assert.equal((await send1()).path, "Saltmere/bots/Odile.png");
  writeFileSync(u.settings, readFileSync(u.settings, "utf8").replace(/^name:.*$/m, "name: North Shore"));
  const renamed = await send1();
  assert.deepEqual([renamed.path, renamed.folderWas], ["North Shore/bots/Odile.png", "Saltmere"]);
  assert.ok(files().includes("North Shore/notes.txt") && !files().some((f) => f.startsWith("Saltmere/")));
  assert.match(read("README.md"), /## \[North Shore\]\(North%20Shore\)/);

  // As version 0.7.0 does with this layout: a folder inside bots/.
  execFileSync("git", ["-C", work, "pull", "-q", "--rebase", "origin", "main"]);
  const old = "North Shore/bots/North Shore - Odile";
  mkdirSync(join(work, old), { recursive: true });
  cpSync(join(work, "North Shore/bots/Odile.png"), join(work, old, "North Shore - Odile.png"));
  rmSync(join(work, "North Shore/bots/Odile.png"));
  write(`${old}/README.md`, sealed("# Odile", "library"));
  rmSync(join(work, "North Shore/README.md"));
  send();
  const mixed = await state();
  assert.deepEqual(mixed.moves, [{ from: `${old}/North Shore - Odile.png`, to: "North Shore/bots/Odile.png" }]);
  await p.arrangeLibrary(repo, mixed.movesId);
  assert.ok(files().includes("North Shore/README.md") && !files().some((f) => f.startsWith(old)));
});
