import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { deflateSync } from "node:zlib";
import { createBot } from "../core/bots.js";
import { readCharacter } from "../core/character-file.js";
import { DemoSource } from "../core/demo.js";
import { LibraryList, OFFICIAL, RemoteLibraries } from "../core/libraries.js";
import { LibraryFolder } from "../core/library-folder.js";
import { formatIndex, readIndex } from "../core/library-index.js";
import { Publisher } from "../core/publish.js";
import { exportBot } from "../core/sillytavern.js";
import { isJpeg, thumbnailOf } from "../core/thumbnail.js";
import { Universe } from "../core/universe.js";
import { DEMO, openDemo, RecentWorlds } from "../core/worlds.js";
import { DEFAULTS } from "../core/config.js";
import { createLoreServer } from "../server.js";

Object.assign(process.env, { GIT_AUTHOR_NAME: "Demo", GIT_AUTHOR_EMAIL: "demo@example.invalid", GIT_COMMITTER_NAME: "Demo", GIT_COMMITTER_EMAIL: "demo@example.invalid" });
const dir = mkdtempSync(join(tmpdir(), "lore-libraries-")), ODILE = "odile-marsh.yaml", PATH = "Saltmere/bots/Odile Marsh.png", LINK = "https://github.com/ana/library";
const repo = join(dir, "library.git");
execFileSync("git", ["init", "-q", "--bare", "-b", "main", repo]);
const git = (...args: string[]) => execFileSync("git", ["-C", repo, ...args], { maxBuffer: 1e8, stdio: ["ignore", "pipe", "ignore"] });
/** Gives the files of the repo as GitHub does, and remembers which ones were asked. */
const asked: string[] = [];
const github = createServer((req, res) => {
  const path = decodeURIComponent(req.url!);
  asked.push(path);
  if (path.startsWith("/ana/library/tar.gz/")) return void res.end(git("archive", "--format=tar.gz", "--prefix=library-1/", "main"));
  try { res.end(git("show", `main:${path.replace("/ana/library/HEAD/", "")}`)); } catch { res.statusCode = 404; res.end(); }
});
await new Promise<void>((done) => github.listen(0, "127.0.0.1", done));
const site = `http://127.0.0.1:${(github.address() as AddressInfo).port}`, sites = { files: site, archives: site };
after(() => { github.closeAllConnections(); github.close(); rmSync(dir, { recursive: true, force: true }); });

let made = 0;
const newFolder = () => new LibraryFolder(join(dir, `library-${++made}`), join(dir, `home-${made}`));
const world = new Universe(join(dir, "world")), publisher = new Publisher(join(dir, "ana"), async () => "public"), ana = newFolder();
cpSync(DEMO, world.root, { recursive: true });
const imageOf = (bot = ODILE) => { const { fileName, data } = exportBot(world, bot, true).png!; return { bot, name: fileName, image: Buffer.from(data, "base64") }; };
async function publish(bot = ODILE) {
  const { file } = ana.saveBot(world, imageOf(bot)), image = { name: file, image: ana.read(file) }, local = ana.list().identified;
  await publisher.publishImage(repo, image, local, (await publisher.libraryPlan(repo, image, local)).id);
}
const edit = (text: string) => writeFileSync(world.file("locations/harbor.md"), `${world.read("locations/harbor.md")}\n${text}\n`);

test("a library is looked at through its list, and an image is only downloaded when asked", async () => {
  await publish();
  await publish(createBot(world, "Wren Ashby"));
  asked.length = 0;
  const remote = new RemoteLibraries(sites), view = (await remote.view(LINK))!, [odile] = view.images;
  assert.deepEqual([view.hasList, view.images.map((i) => i.name), odile!.path, odile!.cards, odile!.hasSmall], [true, ["Odile Marsh", "Wren Ashby"], PATH, 15, true]);
  const small = (await remote.small(view.id, PATH))!;
  assert.ok(isJpeg(small) && small.length < 60_000);
  assert.equal(asked.filter((p) => /\.png$|tar\.gz/.test(p)).length, 0);
  assert.equal(readCharacter((await remote.image(view.id, PATH))!).world!.name, "Saltmere");
  assert.equal((await remote.view(LINK))!.id, view.id); // for the cache of the browser
  assert.deepEqual([await remote.image("x", PATH), await remote.image(view.id, "README.md"), await remote.small(view.id, "library.json")], [undefined, undefined, undefined]);
  assert.equal((await publisher.libraryState(repo, ana.list().identified)).state.isBehind, false);
});

test("a downloaded image keeps its origin, and its new version is only offered", async () => {
  const mine = newFolder(), remote = new RemoteLibraries(sites), view = (await remote.view(LINK))!, origin = { link: LINK, path: PATH };
  assert.deepEqual(mine.matchLibrary(LINK, view.images), [undefined, undefined]);
  const { file } = mine.addFromLibrary(origin, (await remote.image(view.id, PATH))!), [stored] = mine.list().images;
  assert.deepEqual([stored!.path, stored!.isOurs, stored!.origin], ["Saltmere - Odile Marsh.png", false, origin]);
  assert.deepEqual(mine.matchLibrary(LINK, view.images)[0], { file, isOld: false });
  edit("It smells of tar.");
  await publish();
  const next = (await remote.view(LINK))!;
  assert.deepEqual(mine.matchLibrary(LINK, next.images)[0], { file, isOld: true });
  assert.equal(mine.list().images[0]!.id, stored!.id); // still the one that was downloaded
  assert.equal(mine.addFromLibrary(origin, (await remote.image(next.id, PATH))!).file, file);
  assert.deepEqual([mine.list().images.length, mine.trash().length, mine.matchLibrary(LINK, next.images)[0]], [1, 1, { file, isOld: false }]);
  // The one who made it does not get an offer for it.
  edit("And of rope.");
  ana.saveBot(world, imageOf());
  assert.deepEqual(ana.matchLibrary(LINK, next.images).map((h) => h?.isOld), [false, false]);
  // An image that only moved there is not a new version, and the next one is found at its new place, also without the id of a world.
  // So is one that was downloaded when the official library was at another address.
  for (const owner of ["vmorsiani", "lore-toolbox"]) {
    const former = new LibraryFolder(join(dir, `former-${owner}`), join(dir, `former-${owner}-home`));
    former.addFromLibrary({ link: `https://github.com/${owner}/lore-builder-library`, path: next.images[0]!.path }, (await remote.image(next.id, next.images[0]!.path))!);
    assert.deepEqual(former.matchLibrary(OFFICIAL.link, next.images)[0]?.isOld, false);
    assert.equal(former.list().images[0]!.origin!.link, OFFICIAL.link);
  }
  const moved = next.images.map((i) => ({ ...i, path: `Sea/${i.path}`, key: "~x" }));
  assert.deepEqual(mine.matchLibrary(LINK, moved)[0], { file, isOld: false });
  assert.deepEqual(mine.matchLibrary(LINK, moved.map((i) => ({ ...i, content: `${i.content}1` })))[0], { file, isOld: true });
});

test("a list that is missing or behind is made again, and one that is not ours stays", async () => {
  const work = join(dir, "work"), change = (run: () => void) => {
    rmSync(work, { recursive: true, force: true });
    execFileSync("git", ["clone", "-q", repo, work]);
    run();
    for (const args of [["add", "-A"], ["commit", "-qm", "By hand"], ["push", "-q", "origin", "main"]]) execFileSync("git", ["-C", work, ...args]);
  }, isBehind = async () => (await publisher.libraryState(repo, [])).state.isBehind, files = () => git("ls-tree", "-r", "--name-only", "main").toString();
  change(() => { rmSync(join(work, "library.json")); rmSync(join(work, "thumbnails"), { recursive: true }); });
  assert.equal(await new RemoteLibraries(sites).view(LINK), undefined);
  assert.equal(await isBehind(), true);
  await publisher.refreshLibrary(repo);
  assert.equal(await isBehind(), false);
  assert.equal(files().match(/thumbnails\//g)!.length, 2);
  change(() => writeFileSync(join(work, "library.json"), '{"books": []}'));
  await publish();
  assert.equal(git("show", "main:library.json").toString(), '{"books": []}');
  change(() => rmSync(join(work, "library.json")));
  await publisher.refreshLibrary(repo);
});

test("a list from anyone is checked", () => {
  const good = { path: "a/a.png", id: "a".repeat(40), key: "k", size: 5, thumbnail: "thumbnails/a.jpg", name: "A", creator: "", world: "W", cards: 2, hasTree: true, scenario: "S", added: "2026-02-03T10:00:00Z", updated: "2026-02-04T10:00:00Z" };
  assert.deepEqual(readIndex(formatIndex([good])), [good]);
  const { added: _, updated: __, ...undated } = good;
  assert.deepEqual(readIndex(formatIndex([{ ...good, added: "yesterday", updated: 3 as never }])), [undated]);
  const wrong = [{ path: "../a.png" }, { path: "/a.png" }, { path: "a\\b.png" }, { path: "a.txt" }, { id: "x" }, { name: "" }, { path: 3 }].map((w) => ({ ...good, ...w }));
  assert.deepEqual(readIndex(formatIndex(wrong as never)), []);
  assert.deepEqual(readIndex(formatIndex([{ ...good, thumbnail: "../../x.jpg", cards: -1, demo: 1.5 }])), [{ ...good, thumbnail: undefined, cards: 0 }].map(({ thumbnail: _, ...i }) => i));
  for (const text of ["", "[]", "{}", '{"format":"lore-builder-library","version":2,"images":[]}']) assert.equal(readIndex(text), undefined);
});

test("the list of libraries is kept, without doubles", () => {
  const file = join(dir, "libraries.json"), list = new LibraryList({ name: "Official", link: LINK, isOfficial: true }, file);
  assert.deepEqual(list.add("github.com/Ana/Library.git", "Other"), { name: "Official", link: LINK, isOfficial: true });
  list.add("https://github.com/bo/bots/tree/main/The%20sea/", "");
  list.add("github.com/Bo/bots/tree/main/The%20sea", " Bo's  sea ");
  assert.deepEqual(list.list().slice(1), [{ name: "Bo's sea", link: "https://github.com/Bo/bots/tree/main/The%20sea" }]);
  assert.throws(() => list.add("https://example.org/x", ""), /GitHub/);
  list.remove(list.list()[1]!.link);
  assert.equal(new LibraryList(undefined, file).list().filter((l) => !l.isOfficial).length, 0);
});

test("a small picture is made of any usual PNG", () => {
  const png = (width: number, height: number, depth: number, type: number, row: Buffer, ...more: [string, Buffer][]) => {
    const part = (kind: string, data: Buffer) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length); b.write(kind, 4, "latin1"); data.copy(b, 8); return b; };
    const head = Buffer.alloc(13); head.writeUInt32BE(width); head.writeUInt32BE(height, 4); head[8] = depth; head[9] = type;
    return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), part("IHDR", head), ...more.map(([k, d]) => part(k, d)), part("IDAT", deflateSync(Buffer.concat(Array.from({ length: height }, () => Buffer.concat([Buffer.from([0]), row]))))), part("IEND", Buffer.alloc(0))]);
  };
  const sizeOf = (jpeg: Buffer) => { const at = jpeg.indexOf(Buffer.from([0xff, 0xc0])); return [jpeg.readUInt16BE(at + 7), jpeg.readUInt16BE(at + 5)]; };
  assert.deepEqual(sizeOf(thumbnailOf(png(600, 900, 8, 2, Buffer.alloc(1800, 90)))!), [300, 450]);
  assert.deepEqual(sizeOf(thumbnailOf(png(20, 10, 1, 0, Buffer.alloc(3, 0xaa)))!), [20, 10]);
  assert.deepEqual(sizeOf(thumbnailOf(png(20, 10, 4, 3, Buffer.alloc(10, 0x01), ["PLTE", Buffer.from([255, 0, 0, 0, 0, 255])]))!), [20, 10]);
  assert.equal(thumbnailOf(png(20, 10, 8, 2, Buffer.alloc(3))), undefined);
  assert.equal(thumbnailOf(Buffer.from("x")), undefined);
});

test("the demo of the official library is used when it is newer, and a copy never changes by itself", async () => {
  const kept = join(dir, "kept"), into = join(dir, "worlds"), remote = new RemoteLibraries(sites);
  const source = new DemoSource(remote, LINK, kept);
  await source.update();
  assert.equal(source.root, DEMO); // the same version
  const { root } = openDemo(into, source.root), before = readFileSync(join(root, "world", "locations", "harbor.md"), "utf8");
  writeFileSync(world.settings, readFileSync(world.settings, "utf8").replace(/demo_version: \d+/, "demo_version: 7"));
  await publish();
  await source.update();
  assert.equal(source.root, kept);
  assert.ok(!readFileSync(join(kept, "world.yaml"), "utf8").includes("share_id"));
  assert.ok(existsSync(join(kept, "bots", ODILE)));
  assert.deepEqual(openDemo(into, source.root), { root, isOld: true, isEdited: false });
  assert.equal(readFileSync(join(root, "world", "locations", "harbor.md"), "utf8"), before);
  assert.ok(readFileSync(join(openDemo(join(dir, "fresh"), source.root).root, "world", "locations", "harbor.md"), "utf8").includes("It smells of tar."));
  // Offline, or without an answer, what is here is used.
  const offline = new DemoSource(new RemoteLibraries({ files: "http://127.0.0.1:1", archives: "http://127.0.0.1:1" }), LINK, kept);
  await offline.update();
  assert.equal(offline.root, kept);
});

test("the page looks at a library, downloads from it, and only this computer changes the list", async () => {
  const folder = newFolder(), home = join(dir, `server-${++made}`), libraries = new LibraryList({ name: "", link: "" }, join(home, "libraries.json"));
  const server = createLoreServer(new RecentWorlds(join(home, "recent.json")), { ...DEFAULTS, hosts: ["lore.example.com"] }, { configFile: join(home, "config.yaml"), folder, libraries, remote: new RemoteLibraries(sites), publisher: new Publisher(home, async () => "private") });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  const { request } = await import("node:http");
  const ask = (method: string, path: string, body?: unknown, host = `localhost:${port}`) => new Promise<{ status: number; json: any }>((done, no) => {
    const req = request({ port, host: "127.0.0.1", method, path, headers: { host, ...(body !== undefined && { "content-type": "application/json" }) } }, async (res) => {
      const parts: Buffer[] = [];
      for await (const part of res) parts.push(part);
      const text = Buffer.concat(parts).toString();
      done({ status: res.statusCode!, json: res.headers["content-type"]?.includes("json") ? JSON.parse(text) : undefined });
    });
    req.on("error", no);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
  try {
    assert.equal((await ask("POST", "/api/libraries/add", { link: LINK }, "lore.example.com")).status, 403);
    assert.match((await ask("POST", "/api/libraries/open", { link: LINK })).json.error, /no longer in the list/);
    assert.equal((await ask("POST", "/api/libraries/add", { link: LINK, name: "Ana" })).json.name, "Ana");
    assert.deepEqual((await ask("GET", "/api/library")).json.libraries, [{ name: "Ana", link: LINK }]);
    const open = async () => (await ask("POST", "/api/libraries/open", { link: LINK })).json, view = await open();
    assert.equal(view.images[0].here, undefined);
    assert.equal((await ask("GET", `/api/library/small?id=${view.id}&path=${encodeURIComponent(PATH)}`)).status, 200);
    const { file } = (await ask("POST", "/api/libraries/download", { link: LINK, id: view.id, path: PATH })).json;
    assert.deepEqual((await open()).images[0].here, { file, isOld: false });
    assert.deepEqual((await ask("POST", "/api/libraries/updates", {})).json, {});
    edit("Gulls sleep on it.");
    await publish();
    assert.equal((await ask("POST", "/api/libraries/updates", {})).json[file].path, PATH);
    const got = (await ask("POST", "/api/world/download", { link: LINK })).json;
    assert.ok(got.library.hasList && got.library.images.length === 2);
    assert.equal((await ask("POST", "/api/world/download", { link: LINK, isWhole: true })).json.library.hasList, undefined);
    await ask("POST", "/api/libraries/remove", { link: LINK });
    assert.deepEqual([(await ask("GET", "/api/library")).json.libraries, folder.count()], [[], 1]);
  } finally { server.closeAllConnections(); server.close(); }
});
