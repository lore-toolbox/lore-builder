import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const dir = mkdtempSync(join(tmpdir(), "lore-start-")), root = fileURLToPath(new URL("../..", import.meta.url)), running: ChildProcess[] = [];
after(async () => {
  for (const p of running) if (p.exitCode === null) await new Promise((done) => { p.on("exit", done); p.kill(); });
  rmSync(dir, { recursive: true, force: true });
});

/** A copy of the program, with the same version but another content. */
function copy(name: string, change: string) {
  const to = join(dir, name);
  mkdirSync(to);
  for (const part of ["lib", "web", "package.json"]) cpSync(join(root, part), join(to, part), { recursive: true });
  symlinkSync(join(root, "node_modules"), join(to, "node_modules"), "dir");
  if (change) appendFileSync(join(to, "web", "style.css"), change);
  return to;
}
async function run(program: string, port: number, until: RegExp) {
  const p = spawn(process.execPath, [join(program, "lib", "cli.js"), "start", "--no-open", "--port", String(port)], { env: { ...process.env, HOME: dir, USERPROFILE: dir } });
  running.push(p);
  let out = "";
  await new Promise<void>((done, failed) => {
    const timer = setTimeout(() => failed(new Error(`not started: ${out}`)), 15_000);
    const read = (chunk: Buffer) => { out += chunk; if (until.test(out)) { clearTimeout(timer); done(); } };
    p.stdout!.on("data", read); p.stderr!.on("data", read);
  });
  return { p, out };
}
const listen = (server: Server) => new Promise<number>((done) => server.listen(0, "127.0.0.1", () => done((server.address() as AddressInfo).port)));
const STARTED = /Keep this window open/, home = async (port: number) => (await fetch(`http://localhost:${port}/api/home`)).json() as Promise<{ build: string }>;

test("a copy with another content takes the place of the one that runs, and the same one is opened again", async () => {
  const probe = createServer(), port = await listen(probe);
  await new Promise((done) => probe.close(done));
  const [old, fresh] = [copy("old", ""), copy("new", "/* new */")];
  const first = await run(old, port, STARTED), { build } = await home(port), stopped = new Promise((done) => first.p.on("exit", done));
  const second = await run(fresh, port, STARTED);
  assert.equal(await stopped, 0);
  assert.match(second.out, /It was stopped, and this one takes its place/);
  assert.match(second.out, new RegExp(`Address: http://localhost:${port}\\n`));
  const now = await home(port);
  assert.notEqual(now.build, build);
  assert.match((await run(fresh, port, /already running/)).out, new RegExp(`localhost:${port}\\n`));
  assert.equal(second.p.exitCode, null);
  assert.equal((await home(port)).build, now.build);
});

test("a copy that cannot be asked to stop is named, and never opened", async () => {
  const older = createServer((req, res) => { res.statusCode = req.url === "/api/home" ? 200 : 404; res.end(JSON.stringify({ app: "lore-builder", version: "0.4.0" })); });
  const port = await listen(older);
  try {
    const { out } = await run(copy("other", ""), port, STARTED);
    assert.match(out, new RegExp(`\\(0\\.4\\.0\\) still runs at http://localhost:${port}\\.`));
    assert.doesNotMatch(out, new RegExp(`Address: http://localhost:${port}\\n`));
  } finally { older.close(); older.closeAllConnections(); }
});
