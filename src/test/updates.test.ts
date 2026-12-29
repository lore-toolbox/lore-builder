import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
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

test("GitHub is asked at most once a day, says nothing of the user, and a closed message stays closed", async () => {
  const configFile = join(dir, "config.yaml"), file = join(dir, "kept", "updates.json");
  const start = async () => {
    const server = createLoreServer(new RecentWorlds(join(dir, "recent.json")), DEFAULTS, { configFile, updates: new Updates(address, file) });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const post = async (path: string, body: object = {}, headers = {}) => {
      const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
      return { status: res.status, data: await res.json() as any };
    };
    return { post, stop: () => { server.close(); server.closeAllConnections(); } };
  };
  const first = await start(), web = "https://github.com/lore-toolbox/lore-builder/releases/tag/v99.0.1";
  try {
    assert.equal((await first.post("tool/updates/today", {}, { "X-Forwarded-For": "203.0.113.7" })).status, 403, "not for another device");
    assert.equal(asked.length, 0);
    assert.deepEqual((await first.post("tool/updates/today")).data.found, { latest: "99.0.1", isNew: true, web, isClosed: false });
    assert.equal(asked.length, 1);
    await first.post("tool/updates/close", { latest: "99.0.1" });
  } finally { first.stop(); }

  const next = await start();
  try {
    assert.equal((await next.post("tool/updates/today")).data.found.isClosed, true);
    assert.equal(asked.length, 1, "not again the same day, even after a new start");

    const { data } = await next.post("updates");
    assert.deepEqual([data.found, data.isAutomatic], [{ latest: "99.0.1", isNew: true, web }, true]);
    assert.equal(asked.length, 2, "a click asks at once");
    assert.ok(!asked.some((a) => a.includes(data.version)), "the version here is not sent");

    assert.equal((await next.post("tool/updates", { isOn: false })).data.updates.isOn, false);
    assert.match(readFileSync(configFile, "utf8"), /^check_updates: false$/m);
    assert.equal((await next.post("tool/updates/today")).data.found, undefined, "off");

    answer = { status: 200, body: '{"tag_name":"<b>new</b>"}' };
    assert.equal((await next.post("updates")).status, 400);
    answer = { status: 403, body: "{}" };
    assert.match((await next.post("updates")).data.error, /wait a little/);
  } finally { next.stop(); }
});

test("a day later, GitHub is asked again, and a newer version gives a new message", async () => {
  answer = { status: 200, body: '{"tag_name":"v0.8.0"}' };
  let now = 1000;
  const file = join(dir, "day.json"), updates = new Updates(address, file, () => now), before = asked.length;
  assert.equal((await updates.today("0.7.0"))!.isNew, true);
  updates.close("0.8.0");
  now += 23 * 3600_000;
  assert.equal((await updates.today("0.7.0"))!.isClosed, true);
  assert.equal((await updates.today("0.8.0"))!.isNew, false, "once updated, without asking again");
  assert.equal(asked.length, before + 1);
  now += 2 * 3600_000;
  answer = { status: 200, body: '{"tag_name":"v0.9.0"}' };
  assert.equal((await updates.today("0.7.0"))!.isClosed, false);
  assert.equal(asked.length, before + 2);

  // An answer of no use counts for the day too. No answer at all does not: one was offline.
  now += 25 * 3600_000;
  answer = { status: 500, body: "" };
  await assert.rejects(updates.today("0.7.0"));
  await updates.today("0.7.0");
  assert.equal(asked.length, before + 3);
  const offline = new Updates("http://127.0.0.1:1/", join(dir, "offline.json"), () => now);
  await assert.rejects(offline.today("0.7.0"), /cannot be reached/);
  await assert.rejects(offline.today("0.7.0"), /cannot be reached/);
  writeFileSync(file, "{ damaged");
  answer = { status: 200, body: '{"tag_name":"v0.9.0"}' };
  assert.equal((await updates.today("0.7.0"))!.latest, "0.9.0");
});
