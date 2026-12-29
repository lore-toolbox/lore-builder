import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { backUp } from "../core/backup.js";
import { setBotImage } from "../core/bots.js";
import { moveCard } from "../core/edit.js";
import { addPicture, pageFile, picturePath, readmeOf, readPage, removePicture, savePage, sourceOf } from "../core/page.js";
import { isOurReadme } from "../core/readme.js";
import { forReaders, pageBlocks, type PageChoices, toHtml, toMarkdown, TO_ADD } from "../core/page-format.js";
import { hash, Universe } from "../core/universe.js";
import { isWorldFile, worldFiles } from "../core/world-files.js";

const DEMO = fileURLToPath(new URL("../../demo", import.meta.url)), dir = mkdtempSync(join(tmpdir(), "lore-page-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]).toString("base64");
const HARBOR = "locations/harbor.md", ODILE = "odile-marsh.yaml";
let made = 0;
function newWorld() {
  const u = new Universe(join(dir, `world-${++made}`));
  cpSync(DEMO, u.root, { recursive: true, filter: (f) => f !== join(DEMO, "page") });
  return u;
}
const source = { name: "Saltmere", cards: [
  { path: "locations/a.md", name: "Harbor <1>", summary: "Where {{user}} lands\n{{children}}", label: "Locations" },
  { path: "characters/b.md", name: "Wren", summary: "", label: "Characters" },
  { path: "c.md", name: "Fog", summary: "It *hides*", label: "Others" },
], bots: [{ file: ODILE, name: "Odile", notes: "{{char}} waits.", hasImage: true }] };

test("nothing goes on the page by itself, and the author's order is kept", () => {
  const u = newWorld(), { choices } = readPage(u);
  assert.deepEqual(choices, { picture: true, items: [] });
  assert.equal(toMarkdown(pageBlocks(choices, sourceOf(u)), TO_ADD), "# Saltmere\n\n[Image: Map of Saltmere]\n\n*Made with [Lore Builder](https://github.com/lore-toolbox/lore-builder)*\n");

  const page: PageChoices = { items: [{ card: "c.md" }, { bot: ODILE, picture: true }, { card: "locations/a.md", picture: true }, { card: "gone.md" }, { card: "characters/b.md", text: "Hers." }], headings: { Locations: "Lieux" }, noCredit: true };
  assert.equal(toMarkdown(pageBlocks(page, source), TO_ADD), ["# Saltmere", "## More", "### Fog", "It *hides*", "## Who you chat with", "### Odile", "[Image: Odile]", "Odile waits.",
    "## Lieux", "### Harbor \\<1\\>", "[Image: Harbor 1>]", "Where you lands", "## Characters", "### Wren", "Hers."].join("\n\n") + "\n");
});

test("a text cannot put anything but its own words in the page", () => {
  const html = (intro: string) => toHtml(pageBlocks({ intro, items: [], noCredit: true }, source), TO_ADD).replace("<h1>Saltmere</h1>\n", "").trim();
  assert.equal(html("<script>x</script> & \"y\""), "<p>&lt;script&gt;x&lt;/script&gt; &amp; &quot;y&quot;</p>");
  assert.equal(html("One **two** *three*\nfour\n- a\n- b\n\n## Five"), "<p>One <strong>two</strong> <em>three</em><br>four</p>\n<ul><li>a</li><li>b</li></ul>\n<p><strong>Five</strong></p>");
  assert.equal(html("[here](https://a.example/x*y*z) [no](javascript:x)"), "<p><a href=\"https://a.example/x*y*z\">here</a> [no](javascript:x)</p>");
  assert.equal(html("[a](https://a.example/\"onclick=\"x)"), "<p><a href=\"https://a.example/&quot;onclick=&quot;x\">a</a></p>");
  assert.equal(toHtml(pageBlocks({ title: "<b>", items: [], noCredit: true }, source), TO_ADD), "<h1>&lt;b&gt;</h1>\n");
  assert.ok(!toMarkdown(pageBlocks({ intro: "<img onerror=x>", items: [] }, source), TO_ADD).includes("<img"));
  assert.equal(toMarkdown(pageBlocks({ intro: "One\ntwo\n- a\n- b\nend", items: [], noCredit: true }, source), TO_ADD), "# Saltmere\n\nOne  \ntwo\n\n- a\n- b\n\nend\n");
  assert.equal(forReaders("A\n\n{{children:location}}\n\n{{char}} and {{user}}", "Odile"), "A\n\nOdile and you");
});

test("the choices are kept, checked, and follow the cards", () => {
  const u = newWorld();
  assert.ok(!existsSync(join(u.root, "page")));
  const saved = savePage(u, "", { title: "Hi", intro: " ", picture: "../x.jpg", items: [{ card: HARBOR, text: "By the sea", picture: "harbor.jpg" }, { card: HARBOR }, { bot: ODILE, picture: true }, { card: "a", bot: "b" }, null], headings: { Locations: "", Items: "Things" }, odd: 1 });
  assert.deepEqual(saved.choices, { title: "Hi", items: [{ card: HARBOR, text: "By the sea", picture: "harbor.jpg" }, { bot: ODILE, picture: true }], headings: { Items: "Things" } });
  assert.throws(() => savePage(u, "", { items: [] }), /changed elsewhere/);
  const { path } = moveCard(u, HARBOR, hash(u.read(HARBOR)), "items");
  assert.equal(readPage(u).choices.items[0]!.card, path);
  assert.ok(existsSync(join(backUp(u), "page", "page.yaml")));
  writeFileSync(join(u.root, "page", "page.yaml"), "items: [");
  assert.throws(() => readPage(u), /page.yaml cannot be read/);
  assert.doesNotThrow(() => moveCard(u, path, hash(u.read(path)), "locations"));
});

test("pictures are next to the choices, and inside the page that is downloaded", () => {
  const u = newWorld();
  assert.equal(addPicture(u, "Map of Élan!", JPEG), "map-of-elan.jpg");
  assert.equal(addPicture(u, "map of elan", JPEG), "map-of-elan-2.jpg");
  for (const wrong of [PIXEL, "", undefined]) assert.throws(() => addPicture(u, "x", wrong), /as a JPEG/);
  for (const wrong of ["../world.yaml", "page.yaml", "../bots/x.png", ".x.jpg", "a/b.jpg", undefined]) assert.throws(() => picturePath(u, wrong), /not a picture/);
  setBotImage(u, ODILE, PIXEL);
  savePage(u, "", { picture: "map-of-elan.jpg", items: [{ bot: ODILE, picture: true }, { card: HARBOR, picture: true }, { card: "characters/odile-marsh.md", picture: "gone.jpg" }] });
  const html = pageFile(u);
  assert.deepEqual([...html.matchAll(/src="data:image\/(\w+);base64,([^"]+)"/g)].map((m) => [m[1], m[2] === JPEG]), [["jpeg", true], ["png", false]]);
  assert.ok(html.startsWith("<!DOCTYPE html>") && !html.includes("[Image:"));
  removePicture(u, "map-of-elan-2.jpg");
  assert.deepEqual(worldFiles(u).filter((f) => f.startsWith("page/")), ["page/map-of-elan.jpg", "page/page.yaml"]);
  assert.deepEqual(["README.md", "page/x.html", "page/readme/a.png", "page/a.PNG"].map(isWorldFile), [false, false, false, false]);
});

test("a README made here is known, until someone changes it", () => {
  const u = newWorld();
  savePage(u, "", { items: [{ bot: ODILE, picture: true }] });
  assert.equal(readmeOf(u), undefined);
  setBotImage(u, ODILE, PIXEL);
  savePage(u, readPage(u).hash, { picture: true, items: [{ bot: ODILE, picture: true }], readme: true });
  const files = readmeOf(u)!, text = files.get("README.md")!.toString();
  assert.deepEqual([...files.keys()], ["page/readme/odile-marsh.png", "README.md"]);
  assert.ok(text.includes("![Odile Marsh](page/readme/odile-marsh.png)") && !text.includes("[Image:"));
  assert.ok(!isOurReadme(text, "library"));
  assert.deepEqual([text, text.replaceAll("\n", "\r\n"), text.replace("Odile", "Odette"), "# Mine", `${text}\nMore`].map((t) => isOurReadme(t, "page")), [true, true, false, false, false]);
});
