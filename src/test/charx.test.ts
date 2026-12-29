import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { setBotImage } from "../core/bots.js";
import { readCharacter, viewOf, worldFromCharacter } from "../core/character-file.js";
import { isCharx, readCharx } from "../core/charx.js";
import { build } from "../core/export.js";
import { exportBot } from "../core/sillytavern.js";
import { Universe } from "../core/universe.js";
import { zipOf } from "./zip-of.js";

const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64"), ODILE = "odile-marsh.yaml";
const dir = mkdtempSync(join(tmpdir(), "lore-charx-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const bytes = async (blob?: Blob) => blob && Buffer.from(await blob.arrayBuffer());
const card = (data: object) => JSON.stringify({ spec: "chara_card_v3", spec_version: "3.0", data: { name: "Wren", ...data } });
const icon = (uri: string, name = "main") => ({ type: "icon", uri, name, ext: "png" });

test("a .charx brings the bot, its image and its world with the tree", async () => {
  const u = new Universe(join(dir, "a"));
  cpSync(fileURLToPath(new URL("../../demo", import.meta.url)), u.root, { recursive: true });
  setBotImage(u, ODILE, PIXEL.toString("base64"));
  // As a site writes it: the card again as V3, the image with the character still inside, and a gallery.
  const made = exportBot(u, ODILE, true), { data } = JSON.parse(made.json!), png = Buffer.from(made.png!.data, "base64");
  const file = zipOf([["card.json", card({ ...data, creator_notes: "", assets: [icon("embeded://assets/icon/image/main.png"), { type: "x_gallery", uri: "embeded://assets/other/image/2.jpg", name: "Map", ext: "jpg" }] })],
    ["assets/icon/image/main.png", png], ["assets/other/image/2.jpg", "x".repeat(5000)]]);
  const found = await readCharx(file), character = readCharacter((await bytes(found.card))!, await bytes(found.image)), view = viewOf(character);
  assert.deepEqual([view.name, view.world, view.isStale, found.left], ["Odile Marsh", "Saltmere", false, 1]);
  const got = new Universe(worldFromCharacter(character, join(dir, "got")));
  assert.deepEqual([got.paths(), build(got).json], [u.paths(), build(u).json]);
  assert.ok(readFileSync(join(got.bots, "odile-marsh.png")).equals(PIXEL)); // nothing but the picture
});

test("one without a picture that can be used still brings the character", async () => {
  const look = async (data: object, ...others: [string, Buffer][]) => { const { image, left } = await readCharx(zipOf([["card.json", card(data)], ...others])); return [(await bytes(image))?.length, left]; };
  assert.deepEqual(await look({}), [undefined, 0]);
  assert.deepEqual(await look({ assets: "none" }), [undefined, 0]);
  assert.deepEqual(await look({ assets: [icon("https://example.invalid/a.png")] }), [undefined, 1]); // never fetched
  assert.deepEqual(await look({ assets: [icon("embeded://gone.png")] }), [undefined, 1]);
  assert.deepEqual(await look({ assets: [icon("embeded://b.png", "other"), icon("embedded://a.png")] }, ["a.png", PIXEL], ["b.png", Buffer.from("x")]), [PIXEL.length, 1]);
  assert.deepEqual(await look({ assets: [icon(`data:image/png;base64,${PIXEL.toString("base64")}`)] }), [PIXEL.length, 0]);
  const character = readCharacter(Buffer.from(card({ character_book: { entries: [{ keys: ["fog"], content: "Thick.", enabled: true }] } })));
  assert.deepEqual([character.image, character.flat.length, existsSync(join(dir, "gone.png"))], [undefined, 1, false]);
});

test("a picture before the zip does not matter, and a wrong file says so", async () => {
  const zip = zipOf([["card.json", card({ assets: [icon("embeded://a.png")] })], ["a.png", PIXEL]]), found = await readCharx(new Blob([Buffer.alloc(3000, 7), zip]));
  assert.ok((await bytes(found.image))!.equals(PIXEL));
  for (const wrong of [new Blob(["x"]), zipOf([["other.json", "{}"]]), zipOf([["card.json", "{"]]), zipOf([["card.json", "[]"]]), zip.slice(200)]) await assert.rejects(readCharx(wrong), /damaged, or has no character/);
  assert.deepEqual(["Odile.CHARX", "a.zip"].map(isCharx), [true, false]);
});
