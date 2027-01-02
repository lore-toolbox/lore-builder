import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { WORLD_HEADER } from "../api.js";
import { aiContext } from "../core/ai.js";
import { backUp, restoreBackup } from "../core/backup.js";
import { listBots } from "../core/bots.js";
import { cardImageFiles, cardImages, cardImagesOf, lostCardImages, setCardImage } from "../core/card-images.js";
import { deleteWorld, restoreWorld } from "../core/deleted.js";
import { duplicateWorld } from "../core/duplicate.js";
import { createCard, moveCard, removeCard, saveCard } from "../core/edit.js";
import { build } from "../core/export.js";
import { cleanImage } from "../core/image-file.js";
import { versionOf } from "../core/notes.js";
import { buildSillyTavern, exportBot } from "../core/sillytavern.js";
import { listTrash, restoreCard } from "../core/trash.js";
import { Universe } from "../core/universe.js";
import { isWorldFile, worldFiles } from "../core/world-files.js";
import { openDemo, RecentWorlds } from "../core/worlds.js";
import { createLoreServer } from "../server.js";

const DEMO = fileURLToPath(new URL("../../demo", import.meta.url)), dir = mkdtempSync(join(tmpdir(), "lore-images-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const ODILE = "characters/odile-marsh.md", HARBOR = "locations/harbor.md", BELL = "locations/harbor/drowned-bell.md";
const PNG = readFileSync(join(DEMO, "bots/bram-tillery.png")), JPG = readFileSync(join(DEMO, "page/map-of-saltmere.jpg"));
/** One pixel. */
const WEBP = Buffer.from("UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==", "base64");

let made = 0;
function fresh() {
  const root = join(dir, `world-${++made}`);
  cpSync(DEMO, root, { recursive: true, filter: (f) => f !== join(DEMO, "card-images") }); // each test gives its own
  return new Universe(root);
}
const give = (u: Universe, rel: string, image: Buffer) => setCardImage(u, rel, { data: image.toString("base64") });
const at = (u: Universe, file: string) => join(cardImagesOf(u), file);
const remove = (u: Universe, rel: string, to?: "trash" | "inbox") => removeCard(u, rel, versionOf(u, rel), to);

test("a card has one image, next to the world, and its file does not change", () => {
  const u = fresh(), text = u.read(ODILE), version = versionOf(u, ODILE);
  give(u, ODILE, PNG);
  assert.deepEqual([...cardImages(u)], [[ODILE, "characters/odile-marsh.png"]]);
  assert.deepEqual([u.read(ODILE), versionOf(u, ODILE)], [text, version]); // what is typed on the card stays
  give(u, ODILE, JPG);
  assert.deepEqual(cardImageFiles(u), ["characters/odile-marsh.jpg"]);
  setCardImage(u, ODILE, { bot: "odile-marsh.yaml" });
  assert.deepEqual(cardImageFiles(u), ["characters/odile-marsh.png"]);
  assert.throws(() => give(u, ODILE, Buffer.from("<svg/>")), /PNG, a JPEG or a WebP/);
  assert.throws(() => give(u, "../world.md", PNG), /no longer there/);
  assert.throws(() => setCardImage(u, ODILE, { bot: "../x.yaml" }), /invalid bot file/);
  assert.equal(cardImageFiles(u).length, 1); // a refusal changes nothing
  setCardImage(u, ODILE, { data: null });
  assert.ok(!existsSync(cardImagesOf(u)));
});

test("a photo keeps its pixels, and nothing else that it says", () => {
  const segment = (marker: number, content: Buffer) => { const size = Buffer.alloc(2); size.writeUInt16BE(content.length + 2); return Buffer.concat([Buffer.from([0xff, marker]), size, content]); };
  // Little endian: the camera was turned (6), and its maker.
  const tiff = Buffer.from("49492a0008000000020012010300010000000600000010010200040000004d414b0000000000", "hex"), exif = segment(0xe1, Buffer.concat([Buffer.from("Exif\0\0"), tiff, Buffer.from("GPS-SECRET")]));
  const photo = Buffer.concat([JPG.subarray(0, 2), exif, segment(0xfe, Buffer.from("COMMENT-SECRET")), segment(0xe1, Buffer.from("http://ns.adobe.com/xap/1.0/\0XMP-SECRET")), JPG.subarray(2), Buffer.from("VIDEO-SECRET")]);
  const { type, image } = cleanImage(photo);
  assert.equal(type, "jpg");
  assert.ok(!/SECRET|MAK/.test(image.toString("latin1")));
  assert.equal(image.length, cleanImage(JPG).image.length + 36);
  assert.equal(image.subarray(2 + 4, 2 + 10).toString("latin1"), "Exif\0\0");
  assert.equal(image[2 + 4 + 6 + 8 + 2 + 9], 6); // still turned the same way
  assert.deepEqual(cleanImage(image).image, image); // and it is stable
  assert.deepEqual(cleanImage(cleanImage(JPG).image).image, cleanImage(JPG).image);
  const start = (b: Buffer) => b.indexOf(Buffer.from([0xff, 0xda]));
  assert.deepEqual(image.subarray(start(image)), JPG.subarray(start(JPG)));

  const chunk = (name: string, content: Buffer) => { const size = Buffer.alloc(4); size.writeUInt32LE(content.length); return Buffer.concat([Buffer.from(name), size, content, Buffer.alloc(content.length % 2)]); };
  const long = Buffer.concat([Buffer.from("RIFF\0\0\0\0WEBP", "latin1"), chunk("VP8X", Buffer.from([0x0c, 0, 0, 0, 0, 0, 0, 0, 0, 0])), WEBP.subarray(12), chunk("EXIF", Buffer.from("GPS-SECRET"))]);
  long.writeUInt32LE(long.length - 8, 4);
  const web = cleanImage(long).image;
  assert.ok(!web.toString("latin1").includes("SECRET"));
  assert.deepEqual([web[20], web.readUInt32LE(4)], [0, web.length - 8]);
  assert.deepEqual(cleanImage(WEBP).image, WEBP);

  for (const broken of [JPG.subarray(0, JPG.length >> 1), PNG.subarray(0, 200), WEBP.subarray(0, 20), Buffer.from([0xff, 0xd8, 0xff]), Buffer.from([0xff, 0xd8, 0xff, 0xd9])]) assert.throws(() => cleanImage(broken), /damaged/);
});

test("the image follows its card when it moves, goes to the trash can and comes back", () => {
  const u = fresh();
  give(u, HARBOR, JPG); give(u, BELL, PNG); give(u, ODILE, WEBP);
  const { path } = moveCard(u, HARBOR, versionOf(u, HARBOR), "_drafts");
  assert.deepEqual(cardImageFiles(u), ["_drafts/harbor.jpg", "_drafts/harbor/drowned-bell.png", "characters/odile-marsh.webp"]);
  assert.ok(!existsSync(at(u, "locations")));
  const { path: back } = moveCard(u, path, versionOf(u, path), "locations");
  saveCard(u, ODILE, versionOf(u, ODILE), { fields: { tags: ["faction"] } }); // another type, another section
  assert.ok(cardImages(u).has("factions/odile-marsh.md"));

  const sizes = () => cardImageFiles(u).map((f) => [f, readFileSync(at(u, f)).length]), before = sizes();
  remove(u, back, "trash");
  assert.deepEqual(cardImageFiles(u), ["factions/odile-marsh.webp"]);
  assert.deepEqual(listTrash(u).filter((t) => t.path.startsWith("locations")).filter((t) => t.kind !== "card" || !t.path.endsWith(".md")), []); // an image is not an item of its own
  restoreCard(u, listTrash(u).find((t) => t.path === back)!.file, true);
  assert.deepEqual(sizes(), before);
  assert.deepEqual(lostCardImages(u), []);

  // Another card at the same place does not take it, and the first one comes back with it.
  remove(u, "factions/odile-marsh.md");
  const other = createCard(u, { name: "Odile Marsh", to: "factions" });
  give(u, other, PNG);
  const again = restoreCard(u, listTrash(u).find((t) => t.path === "factions/odile-marsh.md")!.file);
  assert.deepEqual([cardImages(u).get(other), cardImages(u).get(again)?.endsWith(".webp")], ["factions/odile-marsh.png", true]);
});

test("an image without its card is told, and a new card does not take it", () => {
  const u = fresh();
  give(u, ODILE, PNG);
  rmSync(u.file(ODILE));
  assert.match(lostCardImages(u)[0]!.message, /card-images\/characters\/odile-marsh.png/);
  assert.equal(createCard(u, { name: "Odile Marsh", to: "characters" }), "characters/odile-marsh-2.md");
  give(u, HARBOR, PNG);
  writeFileSync(at(u, "locations/harbor.webp"), WEBP); // by hand
  assert.match(lostCardImages(u).find((p) => p.path === HARBOR)!.message, /harbor.webp does not show/);
});

test("copies, backups and the trash can of worlds have the images", () => {
  const u = fresh();
  give(u, ODILE, PNG);
  const copy = duplicateWorld(u, "Another town", join(dir, "copy"));
  assert.deepEqual(readFileSync(at(copy, "characters/odile-marsh.png")), readFileSync(at(u, "characters/odile-marsh.png")));
  const backup = backUp(u);
  give(u, ODILE, JPG);
  restoreBackup(u, backup.split(/[\\/]/).at(-1)!);
  assert.deepEqual(cardImageFiles(u), ["characters/odile-marsh.png"]);
  const demo = openDemo(join(dir, "demos"), u.root, "Images");
  assert.deepEqual(cardImageFiles(new Universe(demo.root)), ["characters/odile-marsh.png"]);
  setCardImage(new Universe(demo.root), ODILE, { data: null });
  assert.ok(openDemo(join(dir, "demos"), u.root, "Images").isEdited);
  const recent = new RecentWorlds(join(dir, "recent.json")), { folder } = deleteWorld(u, u.name, recent);
  assert.ok(!existsSync(cardImagesOf(u)));
  assert.deepEqual(cardImageFiles(new Universe(restoreWorld(folder, recent))), ["characters/odile-marsh.png"]);
});

test("no export and no AI has the images: everything is the same with or without them", () => {
  const u = fresh(), all = () => JSON.stringify([build(u).json, buildSillyTavern(u, false).json, aiContext(u, { path: ODILE, edit: { fields: {} } }), ...listBots(u).bots.map((b) => exportBot(u, b.file, true, false, undefined, true))]);
  all(); // gives its ids to the world
  const before = all();
  for (const p of u.paths()) give(u, p, PNG);
  assert.equal(all(), before);
});

test("the images are files of the world that can be shared, but no other file is", () => {
  const u = fresh();
  give(u, ODILE, PNG);
  assert.ok(worldFiles(u).includes("card-images/characters/odile-marsh.png"));
  for (const p of ["card-images/x.svg", "card-images/x.md", "card-images/../world.yaml.png", "card-images/.x/y.png", "card-images/con.png"]) assert.ok(!isWorldFile(p), p);
  mkdirSync(at(u, ".hidden"), { recursive: true });
  writeFileSync(at(u, "notes.txt"), "x");
  assert.deepEqual(worldFiles(u).filter((p) => p.startsWith("card-images/")), ["card-images/characters/odile-marsh.png"]);
  assert.ok(readdirSync(cardImagesOf(u)).includes("notes.txt"));
});

test("the page sees the image, and nothing outside of the world", async () => {
  const u = fresh(), server = createLoreServer(new RecentWorlds(join(dir, "recent-2.json")));
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`, headers = { [WORLD_HEADER]: encodeURIComponent(u.root), "Content-Type": "application/json" };
  const imageOf = async () => ((await (await fetch(`${base}/api/state`, { headers })).json()) as { cards: { path: string; image?: string }[] }).cards.find((c) => c.path === ODILE)!.image;
  const get = (path: string) => fetch(`${base}/api/card/image?${new URLSearchParams({ world: u.root, path })}`);
  try {
    assert.equal(await imageOf(), undefined);
    assert.equal((await get(ODILE)).status, 404);
    const post = await fetch(`${base}/api/card/image`, { method: "POST", headers, body: JSON.stringify({ path: ODILE, data: JPG.toString("base64") }) });
    assert.equal(post.status, 200);
    assert.ok(await imageOf());
    const got = await get(ODILE);
    assert.equal(got.headers.get("content-type"), "image/jpeg");
    assert.deepEqual(Buffer.from(await got.arrayBuffer()), cleanImage(JPG).image);
    cpSync(join(DEMO, "bots/bram-tillery.png"), join(dir, "outside.png"));
    assert.equal((await get("../../outside.md")).status, 404);
  } finally { server.close(); server.closeAllConnections(); }
});
