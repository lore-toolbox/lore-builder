/** The online demo: the real page and the real server, both in the browser, with files in memory. Nothing leaves the page. */
import { Buffer } from "./node/buffer.js";
import { bringBack, keep, mkdirSync, writeFileSync } from "./node/fs.js";
import { dirname } from "./node/path.js";

Object.assign(globalThis, { Buffer, process: { platform: "linux", env: {} } });
const KEPT = "lore-builder-demo", HOME = "/home/you", ONLY = document.body.dataset.guest;
/** GitHub does not let another site get a whole repo. */
const CLOSED = ["/api/world/download", "/api/updates"];

// The program and its demo world.
const write = (path, data) => { mkdirSync(dirname(`/app/${path}`), { recursive: true }); writeFileSync(`/app/${path}`, data); };
const { texts, images } = await (await fetch("files.json")).json();
for (const [path, text] of Object.entries(texts)) write(path, text);
await Promise.all(images.map(async (path) => write(path, new Uint8Array(await (await fetch(path)).arrayBuffer()))));
mkdirSync("/app/lib", { recursive: true });
mkdirSync(HOME, { recursive: true });

// Opening another world loads the page again: what was done stays until the tab is closed.
const kept = sessionStorage.getItem(KEPT);
if (kept) bringBack(kept);
let isOver = false;
addEventListener("pagehide", () => { if (!isOver) try { sessionStorage.setItem(KEPT, keep(HOME)); } catch { /* too large: the demo starts again */ } });
document.getElementById("demo-again").onclick = () => { isOver = true; sessionStorage.removeItem(KEPT); location.assign("./"); };

const [{ createLoreServer }, { DEMOS, demoNamed, openDemo }, { DemoSource }, { RemoteLibraries }] = await Promise.all(["server", "core/worlds", "core/demo", "core/libraries"].map((m) => import(`./lib/${m}.js`)));
const remote = new RemoteLibraries(), server = createLoreServer(undefined, undefined, { configFile: `${HOME}/.lore-builder/config.yaml`, remote, demo: new DemoSource(remote, "") });

/** Asks the server, as a browser does. `onData` gets each part of an answer that does not end. */
function ask(address, { method = "GET", headers = {}, body = "", signal } = {}, onData) {
  const url = new URL(address, "http://localhost/"), closers = [];
  const refusal = (code) => new Response(JSON.stringify({ error: ONLY }), { status: code });
  if (CLOSED.includes(url.pathname)) return Promise.resolve(refusal(400));
  return new Promise((done, stop) => {
    const on = (event, action) => { if (event === "close") closers.push(action); };
    signal?.addEventListener("abort", () => { closers.forEach((c) => c()); stop(new DOMException("Stopped", "AbortError")); });
    let status = 200, type = {};
    server.answer({
      method, url: url.pathname + url.search, socket: { remoteAddress: "127.0.0.1", localAddress: "127.0.0.1" }, on,
      // The visitor is like another device: no settings, no git, no key for AI.
      headers: { host: "localhost", "x-forwarded-for": "demo", ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])) },
      async *[Symbol.asyncIterator]() { if (body) yield Buffer.from(body); },
    }, {
      headersSent: false, on,
      writeHead(code, all) { this.headersSent = true; status = code; type = all; },
      write(data) { onData?.(data); },
      end(data) { done(status === 403 ? refusal(403) : new Response(data, { status, headers: type })); },
    });
  });
}

const isOurs = (address) => typeof address === "string" && address.startsWith("api/");
const online = fetch;
globalThis.fetch = (address, options) => (isOurs(address) ? ask(address, options) : online(address, options));
globalThis.EventSource = class { constructor(address) { this.stop = new AbortController(); ask(address, { signal: this.stop.signal }, (data) => this.onmessage?.({ data })).catch(() => {}); } close() { this.stop.abort(); } };
const { get, set } = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src"), shown = new Map();
Object.defineProperty(HTMLImageElement.prototype, "src", { get, set(address) {
  if (!isOurs(address)) return set.call(this, address);
  if (!shown.has(address)) shown.set(address, ask(address).then(async (res) => (res.ok ? URL.createObjectURL(await res.blob()) : "data:,")));
  shown.get(address).then((url) => set.call(this, url));
} });

// A demo world opens by itself, with something to see: ./?demo=brackenhold for another one than the first, and &card=events/storm.md for a card of it.
const START = {
  saltmere: { card: "characters/odile-marsh.md", says: "I walk to the harbor to look for Odile." },
  brackenhold: { card: "characters/sella-quickthorn.md", says: "I ask Sella to take me to the Glass Pool, far from the dragon." },
};
const query = new URLSearchParams(location.search), asked = query.get("demo"), demo = DEMOS.find((d) => d.id === asked) ?? (kept ? undefined : DEMOS[0]);
if (demo && (asked !== null || !location.search)) {
  const { root } = openDemo(undefined, demoNamed(demo.id).root, demo.name), { card, says } = START[demo.id];
  history.replaceState(null, "", `./?${new URLSearchParams({ world: root, card: query.get("card") || card })}`);
  document.getElementById("sim-text").value = says;
} else if (demo) openDemo();
const here = new URLSearchParams(location.search).get("world") ?? "";
document.getElementById("demo-worlds").append(...DEMOS.map(({ id, name, about }) => {
  const link = Object.assign(document.createElement("a"), { href: `./?demo=${id}`, textContent: name, title: about });
  if (here.endsWith(`/${name} demo`)) link.setAttribute("aria-current", "true");
  return link;
}));
await import("./lib/web/app.js");
document.getElementById("connection").textContent = "";
