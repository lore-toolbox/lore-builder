import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Home, Preview, State } from "../api.js";
import { Universe } from "../core/universe.js";
import { RecentWorlds } from "../core/worlds.js";
import { DEFAULTS } from "../core/config.js";
import { LibraryFolder } from "../core/library-folder.js";
import { createLoreServer } from "../server.js";

const dir = mkdtempSync(join(tmpdir(), "lore-server-"));
cpSync(fileURLToPath(new URL("../../demo", import.meta.url)), dir, { recursive: true, filter: (f) => !/(bram-tillery|ines-corran)\.(yaml|png)$/.test(f) }); // one bot is enough here
const universe = new Universe(dir), server = createLoreServer(new RecentWorlds(join(dir, "recent.json")), undefined, { configFile: join(dir, "config.yaml"), folder: new LibraryFolder(join(dir, "Library of tests"), join(dir, "tests")) });
const world = { "X-World": encodeURIComponent(dir) };
let base = "";

before(async () => {
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
after(() => { server.close(); server.closeAllConnections(); rmSync(dir, { recursive: true, force: true }); });

const post = (path: string, body: unknown, headers = {}) =>
  fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json", ...world, ...headers }, body: JSON.stringify(body) });
const getState = async () => (await (await fetch(`${base}/api/state`, { headers: world })).json()) as State;

test("save writes the file, and a stale hash is a conflict", async () => {
  const card = (await getState()).cards[0]!;
  const body = { path: card.path, hash: card.hash, edit: { fields: { name: "Renamed" } } };
  assert.equal((await post("/api/save", body)).status, 200);
  assert.match(universe.read(card.path), /name: Renamed/);
  assert.equal((await post("/api/save", body)).status, 409);
});

test("preview takes the unsaved draft into account without writing it", async () => {
  const path = "characters/odile-marsh.md", before = universe.read(path);
  const res = await post("/api/preview", { text: "zeppelin", path, edit: { fields: { keys: ["zeppelin"] }, body: "Short." } });
  const preview = (await res.json()) as Preview;
  assert.deepEqual(preview.hits.filter((h) => h.chance === undefined).map((h) => h.path), [path]);
  assert.equal(preview.open?.rendered, "Short.");
  assert.equal(universe.read(path), before);
});

test("the page shows the version", async () => {
  const { version } = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
  const html = await (await fetch(`${base}/`)).text();
  assert.ok(html.includes(`data-version="${version}"`));
  assert.ok(!html.includes("{{"));
});

test("a request needs an existing world, and opening one makes it recent", async () => {
  const state = (root: string) => fetch(`${base}/api/state?opening`, { headers: { "X-World": encodeURIComponent(root) } });
  const recent = async () => ((await (await fetch(`${base}/api/home`)).json()) as Home).recent.map((w) => [w.name, w.root]);
  assert.equal((await state(tmpdir())).status, 404);
  assert.deepEqual(await recent(), []);
  assert.equal((await state(dir)).status, 200);
  assert.deepEqual(await recent(), [["Saltmere", dir]]);
});

test("other websites cannot reach the API", async () => {
  assert.equal((await post("/api/build", {}, { Origin: "http://evil.example" })).status, 403);
  assert.equal((await fetch(`${base}/api/build`, { method: "POST", body: "{}" })).status, 415);
  const status = await new Promise((done) =>
    request(`${base}/api/state`, { headers: { Host: "evil.example" } }, (r) => { r.resume(); done(r.statusCode); }).end());
  assert.equal(status, 403);
});

test("a change made on disk is announced", async () => {
  const reader = (await fetch(`${base}/api/events?world=${encodeURIComponent(dir)}`)).body!.getReader();
  const next = async () => new TextDecoder().decode((await reader.read()).value);
  await next(); // sent on connection
  writeFileSync(join(dir, "world", "characters", "new.md"), "---\nname: New\n---\n");
  assert.match(await next(), /change/);
  await reader.cancel();
});

test("a listed name works through an https tunnel, and only that one", async () => {
  const tunnel = createLoreServer(new RecentWorlds(join(dir, "recent.json")), { ...DEFAULTS, hosts: ["lore.example.com"] });
  await new Promise<void>((done) => tunnel.listen(0, "127.0.0.1", done));
  const { port } = tunnel.address() as { port: number };
  const status = (host: string, origin: string) => new Promise((done) => request({ port, host: "127.0.0.1", method: "POST", path: "/api/preview",
    headers: { Host: host, Origin: origin, "Content-Type": "application/json", ...world } }, (r) => { r.resume(); done(r.statusCode); }).end('{"text":""}'));
  assert.equal(await status("lore.example.com", "https://lore.example.com"), 200);
  assert.equal(await status("lore.example.com", "https://evil.example"), 403);
  assert.equal(await status("evil.example", "https://evil.example"), 403);
  assert.equal(await status("192.168.1.10:4545", "http://192.168.1.10:4545"), 200);
  tunnel.close();
  tunnel.closeAllConnections();
});

test("the library is shared by all worlds, and only this computer can publish it", async () => {
  const folder = new LibraryFolder(join(dir, "Library"), dir), config = { ...DEFAULTS, hosts: ["lore.example.com"] };
  const own = createLoreServer(new RecentWorlds(join(dir, "recent.json")), config, { configFile: join(dir, "config.yaml"), folder });
  await new Promise<void>((done) => own.listen(0, "127.0.0.1", done));
  const { port } = own.address() as { port: number };
  const ask = (method: string, path: string, body?: unknown, host = "localhost") => new Promise<{ status: number; text: Buffer; json: any }>((done) => request({ port, host: "127.0.0.1", method, path,
    headers: { Host: host, "Content-Type": "application/json", ...world } }, (r) => {
    const parts: Buffer[] = [];
    r.on("data", (d) => parts.push(d)).on("end", () => { const text = Buffer.concat(parts); let json; try { json = JSON.parse(text.toString()); } catch { /* an image */ } done({ status: r.statusCode!, text, json }); });
  }).end(body === undefined ? undefined : JSON.stringify(body)));
  try {
    const saved = await ask("POST", "/api/library/save", { file: "odile-marsh.yaml" });
    assert.deepEqual([saved.status, saved.json.kind], [200, "added"]);
    const page = (await ask("GET", "/api/library")).json, [image] = page.images;
    assert.deepEqual([page.images.length, image.name, page.repo, page.isHere], [1, "Odile Marsh", "", true]);
    // It leads to its bot, which can be exported from there.
    assert.deepEqual([image.bot.file, page.missing], ["odile-marsh.yaml", []]);
    const { off, ...options } = (await ask("POST", "/api/bot/export/options", { file: image.bot.file })).json;
    assert.deepEqual([typeof off, options.name, options.hasImage, options.ownCard?.name, options.isWithOff], ["number", "Odile Marsh", true, "Odile Marsh", false]);
    assert.equal((await ask("POST", "/api/bot/export/options", { file: "nobody.yaml" })).status, 400);
    assert.ok((await ask("GET", `/api/library/file?file=${encodeURIComponent(image.path)}`)).text.equals(folder.read(image.path)));
    assert.equal((await ask("GET", "/api/library/file?file=..%2Fworld.yaml")).status, 400);
    assert.equal((await ask("GET", "/api/library", undefined, "lore.example.com")).json.isHere, false);
    for (const action of ["git", "plan", "publish", "take-off"]) assert.equal((await ask("POST", `/api/library/${action}`, { file: image.path }, "lore.example.com")).status, 403);
    assert.match((await ask("POST", "/api/library/git", {})).json.error, /Choose a git repo/);
    // The cards of the world are inside too, so a change shows when the library opens.
    writeFileSync(universe.file("locations/harbor.md"), `${universe.read("locations/harbor.md")}\nIt smells of tar.\n`);
    const [later] = (await ask("GET", "/api/library")).json.images;
    assert.deepEqual([later.path, later.id === image.id, later.isOurs], [image.path, false, true]);
    assert.equal((await ask("GET", "/api/library")).json.images[0].id, later.id);
    const created = (await ask("POST", "/api/bot/create", { name: "Wren" })).json.file, find = async () => ((await ask("GET", "/api/state")).json as State).bots.find((b) => b.file === created)!;
    const save = async () => (await ask("POST", "/api/bot/save", { file: created, hash: (await find()).hash, fields: { description: `Quiet. ${Math.random()}` } })).json.library.kind;
    assert.equal(await save(), "added");
    await ask("POST", "/api/library/remove", { file: "Saltmere - Wren.png" });
    assert.equal(await save(), "removed");
    assert.equal((await ask("GET", "/api/library")).json.images.length, 1);
    await ask("POST", "/api/library/empty-trash", {});
    await ask("POST", "/api/library/remove", { file: image.path });
    const [removed] = (await ask("GET", "/api/home")).json.deletedImages;
    assert.equal((await ask("POST", "/api/library/restore", { item: removed.item })).json.file, image.path);
  } finally { own.close(); own.closeAllConnections(); }
});
