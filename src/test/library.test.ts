import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { after, test } from "node:test";
import { crc32, deflateSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { createBot, listBots, saveBot, setBotImage } from "../core/bots.js";
import { readCharacter, worldFromCharacter } from "../core/character-file.js";
import { downloadWorld } from "../core/download.js";
import { colorsOf, isNoImage, noImage } from "../core/no-image.js";
import { chunksOf } from "../core/png.js";
import { contentId, describe, Library, type LibraryImage, matchImages } from "../core/library.js";
import { LibraryFolder } from "../core/library-folder.js";
import { byWorld, readIndex } from "../core/library-index.js";
import { botFile, isFormerBotFile } from "../core/names.js";
import { type LibraryFile, libraryPath, Publisher } from "../core/publish.js";
import { libraryReadmes } from "../core/readme.js";
import { exportBot } from "../core/sillytavern.js";
import { Universe } from "../core/universe.js";
import { RecentWorlds } from "../core/worlds.js";
import { DEFAULTS } from "../core/config.js";
import { createLoreServer } from "../server.js";

const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", ODILE = "odile-marsh.yaml", PATH = "Saltmere - Odile Marsh.png";
const DEMO = fileURLToPath(new URL("../../demo", import.meta.url)), dir = mkdtempSync(join(tmpdir(), "lore-library-"));
Object.assign(process.env, { GIT_AUTHOR_NAME: "Demo", GIT_AUTHOR_EMAIL: "demo@example.invalid", GIT_COMMITTER_NAME: "Demo", GIT_COMMITTER_EMAIL: "demo@example.invalid" });
after(() => rmSync(dir, { recursive: true, force: true }));
let made = 0;
const repo = join(dir, "library.git");
execFileSync("git", ["init", "-q", "--bare", "-b", "main", repo]);
const git = (...args: string[]) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8" }).trim();
const filesIn = () => git("ls-tree", "-r", "--name-only", "main").split("\n").filter((f) => !isAround(f) && !f.endsWith("README.md"));
/** What the tool makes from the images, besides the README files. */
const isAround = (path: string) => path === "library.json" || path.startsWith("thumbnails/");
const computer = () => new Publisher(join(dir, `home-${++made}`), async () => "private");
function newWorld() {
  const u = new Universe(join(dir, `world-${++made}`));
  cpSync(DEMO, u.root, { recursive: true, filter: (f) => !/(bram-tillery|ines-corran)\.(yaml|png)$/.test(f) }); // one bot is enough here
  setBotImage(u, ODILE, PIXEL);
  return u;
}
/** Where an image is in the repo: in its own folder. */
const inRepo = (file: string) => `${file.replace(/\.png$/, "")}/${file}`;
const folderOf = () => new LibraryFolder(join(dir, `library-${++made}`), join(dir, `saved-${made}`));
const imageOf = (u: Universe, bot = ODILE): LibraryFile => { const { fileName, data } = exportBot(u, bot, true).png!; return { bot, name: fileName, image: Buffer.from(data, "base64") }; };
const scenario = describe("", imageOf(newWorld()).image)!.image.scenario;
const edit = (u: Universe, text: string) => writeFileSync(u.file("locations/harbor.md"), `${u.read("locations/harbor.md")}\n${text}\n`);
async function publish(p: Publisher, folder: LibraryFolder, file: string, to = repo) {
  const image = { name: file, image: folder.read(file) }, local = folder.list().identified, plan = await p.libraryPlan(to, image, local);
  await p.publishImage(to, image, local, plan.id);
  return plan;
}
const stateOf = async (p: Publisher, folder: LibraryFolder) => {
  const { state, others } = await p.libraryState(repo, folder.list().identified);
  return { images: Object.fromEntries(Object.entries(state.images).map(([file, i]) => [file, `${i.isSame ? "same" : "changed"} ${i.path}`])), others: others.map(([path]) => path) };
};

test("a bot is saved to the library, then its new version takes its place", () => {
  const u = newWorld(), folder = folderOf();
  assert.deepEqual([folder.list().images, folder.trash(), folder.count()], [[], [], 0]);
  assert.deepEqual(folder.saveBot(u, imageOf(u)), { file: PATH, kind: "added" });
  assert.equal(folder.saveBot(u, imageOf(u)).kind, "same");
  const { id, updatedAt: _, ...image } = folder.list().images[0]!;
  assert.deepEqual(image, { path: PATH, name: "Odile Marsh", creator: "", world: "Saltmere", cards: 13, hasTree: true, isOurs: true, scenario, demo: 1, tags: ["Mystery", "Slow burn", "Slice of life"], worldFolder: basename(u.root), bot: { root: u.root, file: ODILE } });
  edit(u, "It smells of tar.");
  assert.equal(folder.saveBot(u, imageOf(u)).kind, "changed");
  assert.notEqual(folder.list().images[0]!.id, id);
  // Another name: the former file goes away.
  saveBot(u, ODILE, listBots(u).bots[0]!.hash, { name: "Odile" });
  assert.equal(folder.saveBot(u, imageOf(u)).file, "Saltmere - Odile.png");
  assert.deepEqual([folder.count(), folder.trash()], [1, []]);
  // Renamed by hand, it keeps its name.
  renameSync(join(folder.root, "Saltmere - Odile.png"), join(folder.root, "My Odile.png"));
  edit(u, "Gulls everywhere.");
  assert.deepEqual(folder.saveBot(u, imageOf(u)), { file: "My Odile.png", kind: "changed" });
  // Another world with the same names is another image.
  const other = newWorld();
  writeFileSync(join(folder.root, PATH), folder.read("My Odile.png"));
  assert.equal(folder.saveBot(other, imageOf(other)).file, "Saltmere - Odile Marsh 2.png");
});

test("images are dropped in, removed and restored, and what a friend sent is never lost", () => {
  const u = newWorld(), folder = folderOf(), first = imageOf(u).image;
  folder.saveBot(u, imageOf(u));
  assert.deepEqual(folder.add("copy.png", first), { file: PATH, isNew: false });
  assert.throws(() => folder.add("x.png", Buffer.from(PIXEL, "base64")), /no character/);
  edit(u, "Changed by a friend.");
  const theirs = imageOf(u).image;
  assert.deepEqual(folder.add("../../From: a friend.png", theirs), { file: "From a friend.png", isNew: true });
  assert.deepEqual(folder.list().images.map((i) => i.isOurs), [false, true]);
  // Their version, put by hand in place of ours, stays there: ours goes next to it.
  writeFileSync(join(folder.root, PATH), theirs);
  edit(u, "Changed here.");
  assert.deepEqual(folder.saveBot(u, imageOf(u)), { file: "Saltmere - Odile Marsh 2.png", kind: "added" });
  assert.ok(folder.read(PATH).equals(theirs));

  writeFileSync(join(folder.root, "plain.png"), Buffer.from(PIXEL, "base64"));
  assert.deepEqual(folder.list().others, ["plain.png"]);
  folder.remove(PATH);
  folder.remove("From a friend.png");
  assert.equal(folder.trash().length, 2);
  assert.deepEqual(folder.restore(folder.trash().find((t) => t.name === "From a friend")!.item), { file: "From a friend.png" });
  folder.remove("From a friend.png");
  for (const wrong of ["../saved.png", ".trash", "", undefined]) assert.throws(() => folder.remove(wrong), /no longer in the library/);
  assert.throws(() => folder.restore("../x.png"), /no longer in the trash/);
  folder.emptyTrash();
  assert.deepEqual([folder.trash(), folder.count()], [[], 2]);
});

test("a saved bot follows in the library, unless its image was removed", () => {
  const u = newWorld(), folder = folderOf(), auto = { isAuto: true };
  assert.equal(folder.saveBot(u, imageOf(u), auto).kind, "added");
  edit(u, "It smells of tar.");
  assert.equal(folder.saveBot(u, imageOf(u), auto).kind, "changed");
  folder.remove(PATH);
  assert.deepEqual([folder.saveBot(u, imageOf(u), auto).kind, folder.count()], ["removed", 0]);
  folder.restore(folder.trash()[0]!.item);
  edit(u, "Gulls everywhere.");
  assert.deepEqual(folder.saveBot(u, imageOf(u), auto), { file: PATH, kind: "changed" });
  folder.remove(PATH);
  assert.equal(folder.saveBot(u, imageOf(u)).kind, "added"); // asked for
  // A new bot with the file of a former one is not a version of it.
  folder.forget(u.root, ODILE);
  edit(u, "Another one.");
  assert.equal(folder.saveBot(u, imageOf(u), auto).file, "Saltmere - Odile Marsh 2.png");
});

test("an image copied from the repo is replaced by the next version of its bot", () => {
  const u = newWorld(), folder = folderOf();
  folder.addFromGit(PATH, imageOf(u).image); // published by version 0.4
  assert.equal(folder.list().images[0]!.isOurs, true);
  edit(u, "It smells of tar.");
  assert.deepEqual(folder.saveBot(u, imageOf(u), { isAuto: true }), { file: PATH, kind: "changed" });
  assert.equal(folder.count(), 1);
});

test("a renamed bot or world, and a name of version 0.4, never leave a second file, here or on git", async () => {
  const own = join(dir, "names.git"), u = newWorld(), folder = folderOf(), p = computer(), old = "Odile Marsh - Saltmere.png";
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", own]);
  const files = () => execFileSync("git", ["-C", own, "-c", "core.quotePath=false", "ls-tree", "-r", "--name-only", "main"], { encoding: "utf8" }).trim().split("\n").filter((f) => !isAround(f) && !f.endsWith("/README.md"));
  folder.addFromGit(old, imageOf(u).image);
  // As the first versions did: at the root, next to a file of the owner.
  const work = join(dir, "names");
  mkdirSync(work);
  writeFileSync(join(work, old), folder.read(old));
  writeFileSync(join(work, "README.md"), "Mine");
  for (const args of [["init", "-q", "-b", "main"], ["add", "."], ["commit", "-qm", "First"], ["push", "-q", own, "main"]]) execFileSync("git", ["-C", work, "-c", "user.name=A", "-c", "user.email=a@example.org", ...args]);
  assert.deepEqual(files(), [old, "README.md"]);
  const { state } = await p.libraryState(own, folder.list().identified);
  assert.deepEqual([state.images[old]!.path, state.images[old]!.isSame], [old, false]); // to be moved
  assert.equal((await p.libraryPlan(own, { name: old, image: folder.read(old) }, folder.list().identified)).kind, "same");
  edit(u, "It smells of tar.");
  folder.saveBot(u, imageOf(u), { isAuto: true });
  assert.deepEqual(folder.list().images.map((i) => i.path), [PATH]);
  assert.equal((await publish(p, folder, PATH, own)).was, old);
  assert.deepEqual(files(), ["README.md", inRepo(PATH)]);
  // Without a copy here, as after version 0.4.
  const empty = folderOf();
  saveBot(u, ODILE, listBots(u).bots[0]!.hash, { name: "Élodie: the \"keeper\"?" });
  writeFileSync(u.settings, readFileSync(u.settings, "utf8").replace(/^name:.*$/m, "name: Saltmere / North"));
  for (const f of [folder, empty]) {
    f.saveBot(u, imageOf(u), { isAuto: true });
    assert.deepEqual(f.list().images.map((i) => i.path), ["Saltmere North - Élodie the keeper.png"]);
  }
  await publish(p, empty, "Saltmere North - Élodie the keeper.png", own);
  assert.deepEqual(files(), ["README.md", inRepo("Saltmere North - Élodie the keeper.png")]);
});

test("the images named as version 0.5 did take the name of their world first, here and on git", async () => {
  const own = join(dir, "former.git"), work = join(dir, "former"), u = newWorld(), folder = folderOf(), p = computer(), former = "Odile Marsh - Saltmere.png";
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", own]);
  const { image, bot } = imageOf(u);
  folder.saveBot(u, { bot, image, name: former });
  const [before] = folder.list().images;
  mkdirSync(join(work, "Odile Marsh - Saltmere"), { recursive: true });
  writeFileSync(join(work, inRepo(former)), image);
  const first = "2026-02-03T10:00:00Z", as = { env: { ...process.env, GIT_COMMITTER_DATE: first, GIT_AUTHOR_DATE: first } };
  for (const args of [["init", "-q", "-b", "main"], ["add", "."], ["commit", "-qm", "First"], ["push", "-q", own, "main"]]) execFileSync("git", ["-C", work, "-c", "user.name=A", "-c", "user.email=a@example.org", ...args], as);
  const list = () => readIndex(execFileSync("git", ["-C", own, "show", "main:library.json"], { encoding: "utf8" }))!;

  folder.renameFormer();
  const { images } = folder.list();
  assert.deepEqual(images.map((i) => i.path).filter((f) => f.includes("Saltmere")).sort(), [PATH]);
  assert.deepEqual([images[0]!.updatedAt, images[0]!.isOurs, folder.savedAs(u, ODILE)!.file], [before!.updatedAt, true, PATH]);
  assert.equal(folder.saveBot(u, imageOf(u)).kind, "same");
  const { state } = await p.libraryState(own, folder.list().identified);
  assert.deepEqual([state.images[PATH]!.path, state.images[PATH]!.isSame], [inRepo(former), false]);
  assert.equal((await publish(p, folder, PATH, own)).was, inRepo(former));
  // The dates in the list are those of the image, not of its name.
  assert.deepEqual(list().map((i) => [i.path, i.added, i.updated]), [[inRepo(PATH), first, first]]);
  assert.equal((await p.libraryState(own, folder.list().identified)).state.images[PATH]!.isSame, true);
  edit(u, "It smells of tar.");
  folder.saveBot(u, imageOf(u));
  await publish(p, folder, PATH, own);
  assert.equal(list()[0]!.added, first);
  assert.ok(list()[0]!.updated! > first);
});

test("a library goes by world, then by bot", () => {
  const of = (name: string, world: string): LibraryImage => ({ path: `${name}.png`, name, creator: "", world, cards: 2, hasTree: true, scenario: "" });
  const images = [of("Alone", ""), of("Wren", "Saltmere"), of("Mia", "Ashford"), of("Bram", "Saltmere")];
  assert.deepEqual([...images].sort(byWorld).map((i) => i.name), ["Mia", "Bram", "Wren", "Alone"]);
  const page = libraryReadmes(images, () => undefined).get("README.md")!;
  assert.deepEqual([...page.matchAll(/^## (.*)$|<strong>(.*?)<\/strong>/gm)].map((m) => m[1] ?? m[2]), ["Ashford", "Mia", "Saltmere", "Bram", "Wren", "Without a world", "Alone"]);
  assert.deepEqual([botFile("Bram", "Saltmere"), botFile("Bram", "")], ["Saltmere - Bram", "Bram"]);
  assert.deepEqual([["Bram - Saltmere", true], ["Bram - Saltmere 2", true], ["Saltmere - Bram", false], ["My Bram", false]].map(([f, is]) => isFormerBotFile(f as string, "Bram", "Saltmere") === is), [true, true, true, true]);
  assert.equal(isFormerBotFile("Bram - Bram", "Bram", "Bram"), false);
});

test("each image has its own folder in the repo, and never the one of another", () => {
  const to = (name: string, was: string | undefined, files: string[], images = files) => libraryPath(name, was, files, images).path;
  assert.equal(to("A - W.png", undefined, []), "A - W/A - W.png");
  assert.equal(to("A - W.png", "A - W.png", ["A - W.png"]), "A - W/A - W.png"); // from the root
  assert.equal(to("A - W.png", "A - W/A - W.png", ["A - W/A - W.png"]), "A - W/A - W.png");
  assert.equal(to("B - W.png", "A - W/A - W.png", ["A - W/A - W.png"]), "B - W/B - W.png");
  // A folder that someone made stays around it.
  assert.equal(to("A - W.png", "Sea/A - W.png", ["Sea/A - W.png", "Sea/C.png"]), "Sea/A - W/A - W.png");
  assert.equal(to("B - W.png", "Sea/A - W/A - W.png", ["Sea/A - W/A - W.png"]), "Sea/B - W/B - W.png");
  // The folder, or the file, of another one.
  assert.equal(to("A - W.png", undefined, ["a - w/a - w.png"]), "A - W 2/A - W 2.png");
  assert.equal(to("A - W.png", "A - W 2/A - W 2.png", ["A - W/A - W.png", "A - W 2/A - W 2.png"]), "A - W 2/A - W 2.png");
  assert.equal(to("A - W.png", undefined, ["A - W/other.png"]), "A - W 2/A - W 2.png");
  assert.equal(to("A - W.png", undefined, ["A - W"], []), "A - W 2/A - W 2.png");
  // What was left there by hand, without a character.
  assert.equal(to("A - W.png", undefined, ["A - W/README.md", "A - W/map.png"], []), "A - W/A - W.png");
});

test("what someone added next to an image follows it when it gets another name", async () => {
  const u = newWorld(), folder = folderOf(), p = computer(), own = join(dir, "beside.git"), work = join(dir, "beside");
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", own]);
  folder.saveBot(u, imageOf(u));
  await publish(p, folder, PATH, own);
  execFileSync("git", ["clone", "-q", own, work]);
  writeFileSync(join(work, "Saltmere - Odile Marsh", "README.md"), "Mine");
  for (const args of [["add", "."], ["commit", "-qm", "Mine"], ["push", "-q", "origin", "main"]]) execFileSync("git", ["-C", work, "-c", "user.name=A", "-c", "user.email=a@example.org", ...args]);
  saveBot(u, ODILE, listBots(u).bots[0]!.hash, { name: "Odile" });
  folder.saveBot(u, imageOf(u));
  await publish(p, folder, "Saltmere - Odile.png", own);
  assert.deepEqual(execFileSync("git", ["-C", own, "-c", "core.quotePath=false", "ls-tree", "-r", "--name-only", "main"], { encoding: "utf8" }).trim().split("\n").filter((f) => !isAround(f)), ["README.md", "Saltmere - Odile/README.md", "Saltmere - Odile/Saltmere - Odile.png"]);
});

test("the repo presents its images, and what someone wrote there stays", async () => {
  const own = join(dir, "gallery.git"), work = join(dir, "gallery"), u = newWorld(), folder = folderOf(), p = computer(), wren = createBot(u, "Wren <Ashby>");
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", own]);
  const read = (path: string) => execFileSync("git", ["-C", own, "show", `main:${path}`], { encoding: "utf8" });
  const files = () => execFileSync("git", ["-C", own, "ls-tree", "-r", "--name-only", "main"], { encoding: "utf8" }).trim().split("\n").filter((f) => !isAround(f));
  folder.saveBot(u, imageOf(u));
  assert.equal((await publish(p, folder, PATH, own)).gallery, "ours");
  const home = "Saltmere - Odile Marsh/README.md";
  assert.deepEqual(files(), ["README.md", home, inRepo(PATH)]);
  assert.match(read(home), /^# Odile Marsh\n\n!\[Odile Marsh\]\(Saltmere%20-%20Odile%20Marsh\.png\)\n\n\*\*Saltmere, 13 cards\*\*/);
  folder.saveBot(u, imageOf(u, wren));
  const other = folder.list().images.find((i) => i.name.startsWith("Wren"))!.path;
  await publish(p, folder, other, own);
  assert.match(read("README.md"), /href="Saltmere%20-%20Odile%20Marsh"><img src="thumbnails\/[0-9a-f]{40}\.jpg"[\s\S]*Wren &lt;Ashby&gt;/);

  // One that its owner changed stays, and moves with its image. The others follow.
  const as = ["-c", "user.name=A", "-c", "user.email=a@example.org"];
  execFileSync("git", ["clone", "-q", own, work]);
  writeFileSync(join(work, home), "Mine");
  for (const args of [["commit", "-qam", "Mine"], ["push", "-q", "origin", "main"]]) execFileSync("git", ["-C", work, ...as, ...args]);
  saveBot(u, ODILE, listBots(u).bots.find((b) => b.file === ODILE)!.hash, { name: "Odile" });
  folder.saveBot(u, imageOf(u));
  await publish(p, folder, "Saltmere - Odile.png", own);
  assert.equal(read("Saltmere - Odile/README.md"), "Mine");
  assert.ok(!files().some((f) => f.startsWith("Saltmere - Odile Marsh")) && !read("README.md").includes("Odile Marsh"));

  // Without its image, a README made here leaves too.
  const { ids } = await p.libraryState(own, []);
  await p.removeImage(own, inRepo(other), ids[inRepo(other)]!);
  await p.removeImage(own, "Saltmere - Odile/Saltmere - Odile.png", ids["Saltmere - Odile/Saltmere - Odile.png"]!);
  assert.deepEqual(files(), ["Saltmere - Odile/README.md"]);
  execFileSync("git", ["-C", work, "pull", "-q"]);
  writeFileSync(join(work, "README.md"), "My bots");
  for (const args of [["add", "."], ["commit", "-qm", "Mine"], ["push", "-q", "origin", "main"]]) execFileSync("git", ["-C", work, ...as, ...args]);
  assert.equal((await publish(p, folder, "Saltmere - Odile.png", own)).gallery, "theirs");
  assert.equal(read("README.md"), "My bots");
});

test("a bot without an image gets a drawing, which never becomes its image", () => {
  const u = newWorld();
  setBotImage(u, ODILE, null);
  const { image } = imageOf(u);
  assert.equal(readCharacter(image).image, undefined);
  assert.ok(isNoImage(image));
  // As SillyTavern writes it again: other bytes, with transparency, and the same colors.
  const chunks = chunksOf(noImage()), head = Buffer.from(chunks[0]!.data), width = head.readUInt32BE(0), height = head.readUInt32BE(4);
  const other = (color: number) => {
    const rows = Buffer.alloc((width * 4 + 1) * height, color), out = [head.subarray(0, 9), Buffer.from([6, 0, 0, 0])];
    for (let y = 0; y < height; y++) rows[y * (width * 4 + 1)] = 0;
    return [Buffer.concat(out), rows] as const;
  };
  const png = ([ihdr, rows]: readonly [Buffer, Buffer]) => {
    const part = (type: string, data: Buffer) => { const size = Buffer.alloc(4), body = Buffer.concat([Buffer.from(type), data]), sum = Buffer.alloc(4); size.writeUInt32BE(data.length); sum.writeUInt32BE(crc32(body)); return [size, body, sum]; };
    return Buffer.concat([noImage().subarray(0, 8), ...part("IHDR", ihdr), ...part("IDAT", deflateSync(rows)), ...part("IEND", Buffer.alloc(0))]);
  };
  assert.ok(!isNoImage(png(other(80)))); // another picture of the same size
  const [ihdr, rows] = other(255), colors = colorsOf(noImage())!;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) colors.copy(rows, y * (width * 4 + 1) + 1 + x * 4, (y * width + x) * 3, (y * width + x) * 3 + 3);
  assert.ok(isNoImage(png([ihdr, rows])));
});

test("each image is published on its own, and its state is known", async () => {
  const u = newWorld(), folder = folderOf(), p = computer(), wren = createBot(u, "Wren / Ashby");
  setBotImage(u, wren, PIXEL);
  folder.saveBot(u, imageOf(u));
  folder.saveBot(u, imageOf(u, wren));
  const image = { name: PATH, image: folder.read(PATH) }, plan = await p.libraryPlan(repo, image, folder.list().identified);
  assert.deepEqual([plan.path, plan.kind, plan.visibility], [inRepo(PATH), "added", "private"]);
  assert.throws(() => filesIn()); // a plan sends nothing
  assert.deepEqual(await stateOf(p, folder), { images: {}, others: [] });
  await publish(p, folder, PATH);
  assert.deepEqual(filesIn(), [inRepo(PATH)]); // the other one stays here
  assert.deepEqual((await stateOf(p, folder)).images, { [PATH]: `same ${inRepo(PATH)}` });
  assert.equal(folder.list().images[0]!.id, git("rev-parse", `main:${inRepo(PATH)}`));

  edit(u, "It smells of tar.");
  folder.saveBot(u, imageOf(u));
  assert.deepEqual((await stateOf(p, folder)).images, { [PATH]: `changed ${inRepo(PATH)}` });
  await assert.rejects(p.publishImage(repo, image, folder.list().identified, plan.id), /changed in the meantime/);
  assert.equal((await publish(p, folder, PATH)).kind, "changed");
  saveBot(u, ODILE, listBots(u).bots.find((b) => b.file === ODILE)!.hash, { name: "Odile" });
  folder.saveBot(u, imageOf(u));
  assert.equal((await publish(p, folder, "Saltmere - Odile.png")).was, inRepo(PATH));
  assert.deepEqual(filesIn(), [inRepo("Saltmere - Odile.png")]);
  saveBot(u, ODILE, listBots(u).bots.find((b) => b.file === ODILE)!.hash, { name: "Odile Marsh" });
  folder.saveBot(u, imageOf(u));
  await publish(p, folder, PATH);
});

test("an image tells its scenario, and when it last changed", async () => {
  const u = newWorld(), folder = folderOf(), p = computer(), own = join(dir, "dates.git"), [bot] = listBots(u).bots;
  assert.ok(scenario && !scenario.includes("{{"));
  saveBot(u, ODILE, bot!.hash, { scenario: `{{user}} meets\n\n{{char}} <b>here</b>. ${"More words. ".repeat(60)}` });
  folder.saveBot(u, imageOf(u));
  const text = folder.list().images[0]!.scenario;
  assert.ok(text.startsWith("User meets Odile Marsh <b>here</b>. More words.") && text.endsWith("…") && text.length < 290);

  execFileSync("git", ["init", "-q", "--bare", "-b", "main", own]);
  const dated = async (date: string, file: string) => {
    Object.assign(process.env, { GIT_COMMITTER_DATE: date });
    try { await publish(p, folder, file, own); } finally { delete process.env.GIT_COMMITTER_DATE; }
  };
  await dated("2026-01-02T03:04:05Z", PATH);
  folder.add("Élodie \"two\".png", imageOf(newWorld()).image);
  await dated("2026-02-03T04:05:06Z", "Élodie two.png");
  const { others, dates } = await p.libraryState(own, []), first = Date.parse("2026-01-02T03:04:05Z");
  assert.deepEqual(Object.fromEntries(Object.entries(dates).filter(([f]) => !isAround(f) && !f.endsWith("README.md"))), { [inRepo(PATH)]: first, [inRepo("Élodie two.png")]: Date.parse("2026-02-03T04:05:06Z") });
  // Copied here, it keeps that date, until its content changes. A new name is not a change.
  const copy = folderOf(), shown = () => copy.list().images.map((i) => [i.path, i.updatedAt === first]);
  copy.addFromGit("Old name.png", others.find(([path]) => path === inRepo(PATH))![1], dates[inRepo(PATH)]);
  assert.deepEqual(shown(), [["Old name.png", true]]);
  copy.saveBot(u, imageOf(u), { isAuto: true });
  assert.deepEqual(shown(), [[PATH, true]]);
  copy.remove(PATH);
  copy.restore(copy.trash()[0]!.item);
  assert.deepEqual(shown(), [[PATH, true]]);
  edit(u, "It smells of tar.");
  copy.saveBot(u, imageOf(u), { isAuto: true });
  assert.deepEqual(shown(), [[PATH, false]]);
});

test("another world with the same names never takes the place of the first", async () => {
  const other = newWorld(), folder = folderOf(), before = git("rev-parse", `main:${inRepo(PATH)}`), wren = createBot(other, "Wren / Ashby");
  folder.saveBot(other, imageOf(other));
  assert.equal((await publish(computer(), folder, PATH)).path, inRepo("Saltmere - Odile Marsh 2.png"));
  assert.equal(git("rev-parse", `main:${inRepo(PATH)}`), before);
  setBotImage(other, wren, PIXEL);
  folder.saveBot(other, imageOf(other, wren));
  assert.equal((await publish(computer(), folder, "Saltmere - Wren Ashby.png")).path, inRepo("Saltmere - Wren Ashby.png"));
});

test("what is only on git is shown, copied here, and taken off", async () => {
  const folder = folderOf(), p = computer(), all = ["Saltmere - Odile Marsh 2.png", PATH, "Saltmere - Wren Ashby.png"];
  assert.deepEqual(await stateOf(p, folder), { images: {}, others: all.map(inRepo) }); // an empty library, after version 0.4
  const { others, ids } = await p.libraryState(repo, []);
  for (const [path, file] of others) folder.add(path, file);
  assert.deepEqual(await stateOf(p, folder), { images: Object.fromEntries(all.map((f) => [f, `same ${inRepo(f)}`])), others: [] });
  await assert.rejects(p.removeImage(repo, inRepo(PATH), "0".repeat(40)), /changed on git/);
  await p.removeImage(repo, inRepo(PATH), ids[inRepo(PATH)]!);
  assert.deepEqual(filesIn(), all.filter((f) => f !== PATH).map(inRepo));
  assert.equal(folder.count(), 3); // still here
  await p.removeImage(repo, inRepo(PATH), ids[inRepo(PATH)]!); // already done
  assert.equal((await publish(p, folder, PATH)).kind, "added");
});

test("a version from a friend does not take the place of the one that is on git", () => {
  const at = (path: string, id: string, key = "w/odile") => ({ path, id, key });
  const found = matchImages([at("A friend.png", "2"), at("Odile.png", "3"), at("Twin.png", "9", "~Bram\n")], [at("cards/Odile.png", "1"), at("Bram.png", "8", "~Bram\n")]);
  assert.deepEqual([...found].map(([file, r]) => [file, r.path]), [["Odile.png", "cards/Odile.png"]]);
  // Even when theirs has the name that ours had.
  const ours = matchImages([at("Odile.png", "2"), { ...at("Odile 2.png", "3"), isOurs: true }], [at("Odile.png", "1")]);
  assert.deepEqual([...ours.keys()], ["Odile 2.png"]);
});

test("a library is opened from a link, without the other files", async () => {
  const work = join(dir, "work");
  execFileSync("git", ["clone", "-q", repo, work]);
  writeFileSync(join(work, "plain.png"), Buffer.from(PIXEL, "base64"));
  writeFileSync(join(work, "broken.png"), "x");
  writeFileSync(join(work, "README.md"), "Mine");
  execFileSync("git", ["-C", work, "add", "."]);
  execFileSync("git", ["-C", work, "commit", "-q", "-m", "More"]);
  execFileSync("git", ["-C", work, "push", "-q", "origin", "main"]);

  const library = new Library(), view = library.open((await computer().libraryState(repo, [])).others);
  assert.deepEqual(view.images.map((i) => i.path), ["Saltmere - Odile Marsh 2.png", PATH, "Saltmere - Wren Ashby.png"].map(inRepo));
  assert.deepEqual(view.images[1], { path: inRepo(PATH), name: "Odile Marsh", creator: "", world: "Saltmere", cards: 13, hasTree: true, scenario, demo: 1, tags: ["Mystery", "Slow burn", "Slice of life"], content: git("rev-parse", `main:${inRepo(PATH)}`), key: view.images[1]!.key, size: library.image(view.id, inRepo(PATH))!.length });
  assert.equal(readCharacter(library.image(view.id, inRepo(PATH))!).world!.name, "Saltmere");
  assert.deepEqual([library.image("x", inRepo(PATH)), library.image(view.id, "README.md"), library.image("", inRepo(PATH))], [undefined, undefined, undefined]);

  const archive = execFileSync("git", ["-C", repo, "archive", "--format=tar.gz", "--prefix=library-1/", "main"], { maxBuffer: 1e8 });
  const server = createServer((_, res) => res.end(archive));
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  try {
    const got = await downloadWorld("https://github.com/a/library", { into: join(dir, "got"), base: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
    assert.ok("worlds" in got);
    assert.deepEqual([got.worlds, got.images!.map(([p]) => p)], [[], view.images.map((i) => i.path)]);
    assert.ok(got.images![1]![1].equals(library.image(view.id, inRepo(PATH))!));
  } finally { server.close(); }
});

test("an empty library says so", async () => {
  const empty = join(dir, "empty.git");
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", empty]);
  const { others } = await computer().libraryState(empty, []);
  assert.throws(() => new Library().open(others), /no image with a character/);
  await assert.rejects(computer().libraryState("", []), /Choose a git repo/);
  assert.ok(!readFileSync(join(DEMO, "world.yaml"), "utf8").includes("share_id"));
});

test("the library gets the image of each bot made before it, and the worlds stay as they are", async () => {
  const home = join(dir, `home-${++made}`), folder = new LibraryFolder(join(home, "Library"), home), recent = new RecentWorlds(join(home, "recent.json"));
  const old = newWorld(), other = newWorld(), broken = newWorld(), given = newWorld();
  const settle = (u: Universe, name: string) => writeFileSync(u.settings, readFileSync(u.settings, "utf8").replace(/^name: .*/m, `name: ${name}`).replace(/^share_id: .*\n/m, ""));
  settle(old, "Old"); settle(other, "Other"); settle(broken, "Broken"); settle(given, "Given");
  writeFileSync(broken.settings, "name: [");
  for (const u of [old, other, broken, given]) recent.add(u.root);
  // Version 0.4 published one, and a friend sent another, which is now a world here.
  folder.addFromGit("Odile Marsh.png", imageOf(old).image);
  const sent = readCharacter(imageOf(given).image);
  assert.ok(sent.world);
  folder.add("From a friend.png", imageOf(given).image);
  const all = () => [old, other, broken, given].map((u) => (readdirSync(u.root, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
    .map((f) => join(f.parentPath, f.name)).sort().map((f) => `${f} ${contentId(readFileSync(f))}`)));
  const before = all(), start = async () => {
    const server = createLoreServer(recent, { ...DEFAULTS }, { configFile: join(home, "config.yaml"), folder });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const url = `http://localhost:${(server.address() as AddressInfo).port}/api`;
    return { library: async () => (await fetch(`${url}/library`)).json() as Promise<any>, files: async () => (await (await fetch(`${url}/library`)).json() as { images: { path: string }[] }).images.map((i) => i.path),
      post: async (path: string, u: Universe, body: unknown) => (await fetch(`${url}/${path}`, { method: "POST", headers: { "Content-Type": "application/json", "X-World": encodeURIComponent(u.root) }, body: JSON.stringify(body) })).json() as Promise<any>,
      stop: () => { server.close(); server.closeAllConnections(); } };
  };
  let page = await start();
  try {
    const files = ["From a friend.png", "Old - Odile Marsh.png", "Other - Odile Marsh.png"];
    assert.deepEqual((await page.files()).sort(), files);
    assert.deepEqual(all(), before);
    assert.equal(folder.list().identified.find((i) => i.path === files[0])!.isOurs, false);
    page.stop(); page = await start(); // nothing is made twice
    assert.deepEqual((await page.files()).sort(), files);
    edit(other, "It smells of tar.");
    assert.deepEqual((await page.files()).sort(), files);
    // Its world gets the id of that image, which is then still the same one.
    assert.equal((await page.post("library/save", other, { file: ODILE })).kind, "same");
    assert.match(readFileSync(other.settings, "utf8"), new RegExp(`share_id: ${folder.shareIds()[other.root]}`));
    folder.remove(files[2]);
    folder.emptyTrash();
    edit(other, "Gulls everywhere.");
    assert.deepEqual((await page.files()).sort(), files.slice(0, 2));
    // The page tells it, and can put it back, as well as the one that could not be made. The one that a friend sent counts as there, and leads to no bot.
    const shown = await page.library(), unmade = { root: broken.root, world: broken.name, bot: ODILE, name: "Odile Marsh" };
    assert.deepEqual(shown.missing, [unmade, { root: other.root, world: "Other", bot: ODILE, name: "Odile Marsh" }]);
    assert.match((await page.post("library/save", broken, { file: ODILE })).error, /./);
    assert.equal(shown.images.find((i: { path: string }) => i.path === files[0]).bot, undefined);
    await page.post("library/save", other, { file: ODILE });
    assert.deepEqual([(await page.library()).missing, (await page.files()).sort()], [[unmade], files]);
  } finally { page.stop(); }
});

test("an image of the repo that was removed here does not come back by itself", () => {
  const u = newWorld(), folder = folderOf(), first = { isAuto: true };
  folder.addFromGit(PATH, imageOf(u).image);
  folder.remove(PATH);
  assert.deepEqual([folder.saveBot(u, imageOf(u), first).kind, folder.saveBot(u, imageOf(u), { isAuto: true }).kind, folder.count()], ["removed", "removed", 0]);
  folder.forget(u.root, ODILE); // another bot has its file
  assert.equal(folder.saveBot(u, imageOf(u), first).kind, "added");
});

test("the first image of a bot that is already on git is a version of that one", async () => {
  const u = newWorld(), elsewhere = folderOf(), here = folderOf(), p = computer(), first = { isAuto: true };
  const { file } = elsewhere.saveBot(u, imageOf(u));
  const { path } = await publish(p, elsewhere, file);
  assert.equal(here.saveBot(u, imageOf(u), first).kind, "added");
  assert.deepEqual((await stateOf(p, here)).images, { [PATH]: `same ${path}` });
  edit(u, "It smells of tar.");
  here.saveBot(u, imageOf(u), { isAuto: true });
  const { images, others } = await stateOf(p, here);
  assert.deepEqual([images, others.includes(path)], [{ [PATH]: `changed ${path}` }, false]);
});

test("a bot imported from someone else gets its own image once something changed, and the original stays", async () => {
  const home = join(dir, `home-${++made}`), folder = new LibraryFolder(join(home, "Library"), home), recent = new RecentWorlds(join(home, "recent.json"));
  const author = newWorld(), sent = imageOf(author);
  folder.add("Theirs.png", sent.image);
  const server = createLoreServer(recent, { ...DEFAULTS }, { configFile: join(home, "config.yaml"), folder });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const url = `http://localhost:${(server.address() as AddressInfo).port}/api`;
  const ask = async (path: string, u?: Universe, body?: unknown) => (await fetch(`${url}/${path}`, { headers: { "Content-Type": "application/json", ...(u && { "X-World": encodeURIComponent(u.root) }) }, ...(body !== undefined && { method: "POST", body: JSON.stringify(body) }) })).json() as Promise<any>;
  const images = async () => { const { images: all, missing } = await ask("library"); return [all.map((i: any) => [i.path, i.bot?.root, i.copies?.map((c: any) => c.root), i.hasOther]), missing.map((m: any) => m.root)]; };
  const own = "Saltmere - Odile Marsh.png", original = folder.read("Theirs.png");
  try {
    const u = new Universe(worldFromCharacter(readCharacter(sent.image), join(home, "copy")));
    await ask("state?opening", u); // as the page does
    const theirs = (...copies: string[]) => ["Theirs.png", undefined, copies, undefined];
    assert.deepEqual(await images(), [[theirs(u.root)], []]);
    await ask("create", u, { name: "Not ready", to: "_drafts" }); // a draft is not in its image
    assert.deepEqual(await images(), [[theirs(u.root)], []]);
    // Only a card changes.
    edit(u, "It smells of tar.");
    const both = [[own, u.root, undefined, true], theirs(u.root)];
    assert.deepEqual(await images(), [both, []]);
    edit(u, "Gulls everywhere.");
    assert.deepEqual(await images(), [both, []]);
    assert.ok(readCharacter(folder.read(own)).world!.cards.some((c) => c.body.includes("Gulls everywhere.")));
    // Removed on purpose, it only comes back when asked.
    folder.remove(own);
    edit(u, "Nets dry there.");
    assert.deepEqual(await images(), [[theirs(u.root)], [u.root]]);
    await ask("library/save", u, { file: ODILE });
    assert.deepEqual(await images(), [both, []]);
    assert.ok(folder.read("Theirs.png").equals(original));
    // A copy without changes does not take the place of an original that is removed.
    const second = new Universe(worldFromCharacter(readCharacter(sent.image), join(home, "second")));
    await ask("state?opening", second);
    assert.deepEqual(await images(), [[both[0], theirs(u.root, second.root)], []]);
    folder.remove("Theirs.png");
    assert.deepEqual(await images(), [[[own, u.root, undefined, undefined]], []]);
    // The form of the bot counts too.
    const [bot] = listBots(second).bots;
    assert.equal((await ask("bot/save", second, { file: ODILE, hash: bot!.hash, fields: { personality: "Curt." } })).library.kind, "added");
  } finally { server.closeAllConnections(); server.close(); }
});
