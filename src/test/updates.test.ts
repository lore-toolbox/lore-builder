import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import type { UpdateView } from "../api.js";
import { DEFAULTS } from "../core/config.js";
import { isNewer, Updates } from "../core/updates.js";
import { RecentWorlds } from "../core/worlds.js";
import { createLoreServer } from "../server.js";

const asked: string[] = [];
let answer = { status: 200, body: '{"tag_name":"v99.0.1","html_url":"https://example.com/elsewhere"}' };
const github = createServer((req, res) => { asked.push(JSON.stringify([req.method, req.url, req.headers])); res.writeHead(answer.status); res.end(answer.body); });
await new Promise<void>((done) => github.listen(0, "127.0.0.1", done));
const address = `http://127.0.0.1:${(github.address() as AddressInfo).port}/latest`, dir = mkdtempSync(join(tmpdir(), "lore-updates-"));
after(() => { github.close(); github.closeAllConnections(); rmSync(dir, { recursive: true }); });

test("versions are compared as numbers", () => {
  assert.ok(isNewer("v0.10.0", "0.9.9") && isNewer("1.0.0", "0.99.0") && isNewer("0.7.1", "0.7.0"));
  assert.ok(!isNewer("0.7.0", "0.7.0") && !isNewer("0.6.9", "0.7.0") && !isNewer("soon", "0.7.0"));
});

test("GitHub is only asked on a click, or once a day if the user wants it", async () => {
  const configFile = join(dir, "config.yaml"), server = createLoreServer(new RecentWorlds(join(dir, "recent.json")), DEFAULTS, { configFile, updates: new Updates(address) });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const post = async (path: string, body: object) => {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { status: res.status, data: await res.json() as UpdateView & { error?: string } };
  };
  try {
    assert.equal((await post("updates", {})).data.found, undefined);
    assert.equal(asked.length, 0, "off at first");

    const { data } = await post("updates", { isAsked: true });
    assert.deepEqual(data.found, { latest: "99.0.1", isNew: true, web: "https://github.com/vmorsiani/lore-builder/releases/tag/v99.0.1" });
    assert.equal(data.isAutomatic, false);
    assert.equal(asked.length, 1);
    assert.ok(!asked[0]!.includes(data.version), "the version here is not sent");

    await post("tool/updates", { isOn: true });
    assert.match(readFileSync(configFile, "utf8"), /^check_updates: true$/m);
    assert.equal((await post("updates", {})).data.found?.isNew, true);
    assert.equal(asked.length, 1, "already asked today");

    answer = { status: 200, body: '{"tag_name":"<b>new</b>"}' };
    assert.equal((await post("updates", { isAsked: true })).status, 400);
    answer = { status: 403, body: "{}" };
    assert.match((await post("updates", { isAsked: true })).data.error!, /wait a little/);
  } finally { server.close(); server.closeAllConnections(); }
});

test("a day later, GitHub is asked again", async () => {
  answer = { status: 200, body: '{"tag_name":"v0.0.1"}' };
  let now = 0;
  const updates = new Updates(address, () => now), before = asked.length;
  assert.equal((await updates.today("0.7.0")).isNew, false);
  now = 23 * 3600_000; await updates.today("0.7.0");
  assert.equal(asked.length, before + 1);
  now = 25 * 3600_000; await updates.today("0.7.0");
  assert.equal(asked.length, before + 2);
});
