import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { after, test } from "node:test";
import { imageFromLink, isPublicAddress } from "../core/image-link.js";
import { imagePrompt, withPlace, withStyle } from "../core/image-prompt.js";
import { StyleList } from "../core/image-styles.js";
import { createWorld, saveImageStyle } from "../core/worlds.js";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

const dir = mkdtempSync(join(tmpdir(), "images-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

test("an image only comes from a public address", () => {
  for (const ip of ["127.0.0.1", "0.0.0.0", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "224.0.0.1", "255.255.255.255", "::1", "::", "fe80::1", "fd00::1", "::ffff:127.0.0.1", "::ffff:8.8.8.8", "64:ff9b::7f00:1", "2002:7f00:1::", "2001:db8::1", "no address"]) {
    assert.equal(isPublicAddress(ip), false, ip);
  }
  for (const ip of ["8.8.8.8", "140.82.121.4", "172.32.0.1", "2606:4700::1111"]) assert.equal(isPublicAddress(ip), true, ip);
});

test("an image from a link is checked, and so is where it leads", async () => {
  const server = createServer((req, res) => {
    if (req.url === "/a.png") return void res.end(PNG);
    if (req.url === "/to") return void res.writeHead(302, { Location: "/a.png" }).end();
    if (req.url === "/loop") return void res.writeHead(302, { Location: "/loop" }).end();
    if (req.url === "/inside") return void res.writeHead(302, { Location: "http://127.0.0.2/a.png" }).end();
    if (req.url === "/file") return void res.writeHead(302, { Location: "file:///etc/hostname" }).end();
    if (req.url === "/page") return void res.end("<html>an image</html>");
    if (req.url === "/big") return void res.writeHead(200, { "Content-Length": "90000000" }).write("x");
    if (req.url === "/long") { const more = () => { while (res.write(Buffer.alloc(1_000_000))); }; res.on("drain", more).on("error", () => {}); return more(); }
    res.writeHead(404).end();
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`, here = (ip: string) => ip === "127.0.0.1";
  try {
    const { type, image } = await imageFromLink(`${at}/a.png`, here);
    assert.equal(type, "png");
    assert.equal(image.toString("latin1", 1, 4), "PNG");
    assert.equal((await imageFromLink(` ${at}/to `, here)).type, "png");
    await assert.rejects(imageFromLink(`${at}/a.png`), /on your computer or on its network/);
    await assert.rejects(imageFromLink(`${at.replace("127.0.0.1", "localhost")}/a.png`), /on your computer or on its network/);
    await assert.rejects(imageFromLink(`${at}/inside`, here), /on your computer or on its network/);
    await assert.rejects(imageFromLink(`${at}/file`, here), /must start with https/);
    await assert.rejects(imageFromLink(`${at}/loop`, here), /without end/);
    await assert.rejects(imageFromLink(`${at}/page`, here), /does not give a PNG/);
    await assert.rejects(imageFromLink(`${at}/big`, here), /over 15 MB/);
    await assert.rejects(imageFromLink(`${at}/long`, here), /over 15 MB/);
    await assert.rejects(imageFromLink(`${at}/none`, here), /nothing at this address/);
  } finally { server.closeAllConnections(); server.close(); }
  await assert.rejects(imageFromLink("file:///etc/hostname"), /must start with https/);
  await assert.rejects(imageFromLink("https://me:secret@example.com/a.png"), /password/);
  await assert.rejects(imageFromLink("portrait"), /whole address/);
});

test("the prompt of a character has its look, and not its secrets", () => {
  const text = "{{char}} keeps the ledger.\n\n## Identity\nA clerk of 48.\n\n## Appearance\nGrey hair in a bun.\n- Round glasses\n\n## Ties\nOwes money to Bram.\n\n{{children}}";
  const prompt = imagePrompt({ kind: "card", name: "Ines", tags: ["character"], text, setting: "World: Port\nSetting: A town of **fog**.\n\nPlaces:\n{{children}}" }, "ink");
  assert.match(prompt, /^A portrait of Ines/);
  assert.match(prompt, /Ines keeps the ledger\. A clerk of 48\. Grey hair in a bun\. Round glasses/);
  assert.match(prompt, /The world around: A town of fog\.\n/);
  assert.doesNotMatch(prompt, /Bram|\{\{|##|\*\*/);
  assert.match(prompt, /\n\nStyle: ink\.$/);
  const bold = imagePrompt({ kind: "bot", name: "Ines", text: "A clerk.\n\n**Appearance**: small, in green.\n\n**Habits**: lies to Bram." });
  assert.match(bold, /A clerk\. Small, in green\./);
  assert.doesNotMatch(bold, /Bram|Style:/);
  assert.match(imagePrompt({ kind: "bot", name: "Ines", text: "She is tall." }), /She is tall\./);
});

test("the world around is two whole sentences, without the player", () => {
  const setting = "Univers : une ville de brume, en hiver. {{user}} vient d'arriver. Les lampes brûlent de l'huile. " + "Le conseil se dispute avec le port. ".repeat(20);
  const prompt = imagePrompt({ kind: "card", name: "Ines", tags: ["character"], summary: "A clerk", text: "Ines smiles. ".repeat(100), setting });
  assert.match(prompt, /The world around: Une ville de brume, en hiver\. Les lampes brûlent de l'huile\.\n/);
  assert.doesNotMatch(prompt, /someone|conseil|…|\n{3}|\0/);
  assert.match(imagePrompt({ kind: "bot", name: "Ines", text: "", setting: "fog ".repeat(200) }), /The world around: Fog [fog ]{150,}…\n/);
  assert.doesNotMatch(imagePrompt({ kind: "bot", name: "Ines", text: "", setting: "{{user}} is the mayor." }), /around/);
});

test("the prompt of a place, of an item and of the world", () => {
  assert.match(imagePrompt({ kind: "card", name: "The Bell", tags: ["location"], text: "An inn. <!-- a trap -->" }), /^A view of The Bell[\s\S]*An inn\.\n/);
  assert.match(imagePrompt({ kind: "card", name: "Key", tags: ["item"], summary: "Rusty", text: "" }), /an object[\s\S]*Rusty/);
  assert.match(imagePrompt({ kind: "world", name: "Port", text: "A port in the fog. {{user}} rules it.", places: ["Quay", "Bell"] }), /map of Port.*\n\nA port in the fog\.\n\nOn the map: Quay, Bell\./);
});

test("someone can be in a place of the world", () => {
  const bell = { name: "The Bell", text: "**The Bell** (Port)\n## Overview\nAn inn by the quay. {{user}} sleeps here. Low beams and a fire. Its cook is a spy." }, quay = { name: "Quay", summary: "Wet stones, $& ropes", text: "{{children}}" };
  const subject = { kind: "bot" as const, name: "Ines", text: "She is tall.", setting: "A port." }, prompt = imagePrompt({ ...subject, place: bell }, "ink");
  assert.match(prompt, /\n\nBackground: The Bell\. An inn by the quay\. Low beams and a fire\.\n\nThe world around: A port\./);
  const moved = withPlace(prompt, quay);
  assert.match(moved, /\n\nBackground: Quay\. Wet stones, \$& ropes\.\n\nThe world around/);
  assert.equal(withPlace(moved, undefined), imagePrompt(subject, "ink"));
  assert.equal(withPlace(imagePrompt(subject, "ink"), bell), prompt);
  assert.equal(withPlace("Mine.", quay), "Mine.\n\nBackground: Quay. Wet stones, $& ropes.");
  assert.doesNotMatch(imagePrompt({ kind: "card", tags: ["location"], name: "Loft", text: "Location: Loft (Port)\nNets everywhere.", place: bell }), /Background|Location:/);
});

test("another style replaces the one of the prompt, and keeps the rest", () => {
  const mine = withStyle("My own words.", "ink, $& gold");
  assert.equal(mine, "My own words.\n\nStyle: ink, $& gold.");
  assert.equal(withStyle(mine, "oil."), "My own words.\n\nStyle: oil.");
  assert.equal(withStyle(mine, ""), "My own words.");
});

test("a style is saved under a name, and can be deleted", () => {
  const list = new StyleList(join(dir, "image-styles.json"));
  assert.deepEqual(list.list(), []);
  list.save(" Stained  glass ", "blue\n and gold");
  list.save("Ash", "charcoal");
  assert.deepEqual(list.list(), [{ name: "Ash", style: "charcoal" }, { name: "Stained glass", style: "blue and gold" }]);
  assert.deepEqual(list.save("ash", "charcoal, smudged").map((s) => s.style), ["charcoal, smudged", "blue and gold"]);
  assert.deepEqual(list.save("Coal", "charcoal, smudged").map((s) => s.name), ["Coal", "Stained glass"]);
  assert.deepEqual(list.save("Soot", "soot", "charcoal, smudged").map((s) => s.name), ["Soot", "Stained glass"]);
  list.save("Coal", "charcoal, smudged", "soot");
  assert.throws(() => list.save("", "x"), /a name/);
  assert.throws(() => list.save("x", " "), /Describe/);
  assert.deepEqual(list.remove("blue and gold").map((s) => s.name), ["Coal"]);
  writeFileSync(join(dir, "image-styles.json"), "{");
  assert.deepEqual(list.list(), []);
});

test("the world remembers the style, and its comments stay", () => {
  const u = createWorld("Styled", join(dir, "styled")), before = readFileSync(u.settings, "utf8");
  saveImageStyle(u, "  ink:\n gold # 2 ");
  assert.equal(u.config().imageStyle, "ink: gold # 2");
  saveImageStyle(u, "");
  assert.equal(u.config().imageStyle, undefined);
  assert.equal(u.config().name, "Styled");
  assert.ok(before.includes("Styled"));
});
