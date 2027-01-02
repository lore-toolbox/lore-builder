/** Makes the online demo, a folder of files for any web host: npm run build && node scripts/online-demo.mjs [folder] */
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), ".."), out = process.argv[2] ?? join(ROOT, "release", "online-demo");
const list = (dir) => readdirSync(join(ROOT, dir), { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name).slice(ROOT.length + 1).replaceAll("\\", "/")).sort();
const put = (from, to = from) => { mkdirSync(dirname(join(out, to)), { recursive: true }); cpSync(join(ROOT, from), join(out, to)); };

rmSync(out, { recursive: true, force: true });
const program = list("lib").filter((f) => f.endsWith(".js") && !/^lib\/(test\/|cli\.js)/.test(f));
const yaml = list("node_modules/yaml/browser").filter((f) => f.endsWith(".js")), shims = list("online").filter((f) => f.endsWith(".js"));
for (const f of program) put(f);
for (const f of yaml) put(f, f.replace("node_modules/yaml/browser", "yaml"));
for (const f of shims) put(f, f.replace("online/", ""));
put("web/style.css", "style.css");
put("web/icon.svg", "icon.svg");
put("node_modules/yaml/LICENSE", "yaml/LICENSE");

// Without the demo of the experimental features.
const demo = [...list("demo"), ...list("demos")].filter((f) => !/^demos?\/(.*\/)?(dist\/|\.)/.test(f) && !f.startsWith("demos/brackenhold-levels/")), isImage = (f) => /\.(png|jpg)$/.test(f), images = [...demo.filter(isImage), "web/no-image.png"];
images.forEach((f) => put(f));
const texts = Object.fromEntries([...demo.filter((f) => !isImage(f)), "package.json"].map((f) => [f, readFileSync(join(ROOT, f), "utf8")]));
writeFileSync(join(out, "files.json"), JSON.stringify({ texts, images }));

const node = Object.fromEntries(["child_process", "crypto", "dns", "fs", "http", "https", "net", "os", "path", "url", "zlib"].map((m) => [`node:${m}`, `./node/${m}.js`]));
const { version } = JSON.parse(texts["package.json"]);
const head = `<script type="importmap">${JSON.stringify({ imports: { ...node, yaml: "./yaml/index.js" } })}</script>
${[...program, ...yaml.map((f) => f.replace("node_modules/yaml/browser", "yaml"))].map((f) => `  <link rel="modulepreload" href="${f}">`).join("\n")}
  <script type="module" src="start.js" onerror="document.getElementById('connection').textContent = 'The demo did not start. Reload the page, or try a newer browser.'"></script>
  <style>#demo { display: flex; flex-wrap: wrap; gap: .3rem 1rem; align-items: center; justify-content: center; padding: .35rem 1rem; background: var(--accent); color: var(--on-accent, #fff); font-size: .85rem } #demo a { color: inherit; font-weight: 600 } #demo-worlds { display: flex; gap: .7rem } #demo-worlds a[aria-current] { text-decoration: none } #demo .small { display: none } @media (max-width: 1000px) { #demo .small { display: inline } } #demo button { font: inherit; color: var(--text); padding: .1rem .6rem }</style>`;
const banner = `<div id="demo"><span>Online demo. Change anything: it all stays in this tab, and goes away with it.<span class="small"> It is made for a large screen: here, the card and the simulator are below the tree.</span></span> <span id="demo-worlds"></span> <button id="demo-again">Start again</button> <a href="https://lore-toolbox.github.io/lore-builder/download.html">Get Lore Builder</a></div>`;
const swap = (text, from, to) => { if (!text.includes(from)) throw new Error(`web/index.html no longer has ${from}`); return text.replace(from, () => to); };
let page = readFileSync(join(ROOT, "web/index.html"), "utf8");
page = swap(page, `<script type="module" src="app.js"></script>`, head);
page = swap(page, "<body>", `<body data-guest="This is only a demo, in your browser. To do this, get Lore Builder on your computer: it is free.">\n  ${banner}`);
page = swap(page, "{{version}}", version);
const status = `<span id="connection" role="status">`, late = "The demo did not start. Reload the page, or try a newer browser.";
page = swap(page, status, `${status}Loading the demo…`);
page = swap(page, "</body>", `<script>addEventListener("unhandledrejection", () => { const c = document.getElementById("connection"); if (c.textContent) c.textContent = ${JSON.stringify(late)}; });</script>\n</body>`);
writeFileSync(join(out, "index.html"), page);
console.log(`${out}: ${list("lib").length ? readdirSync(out, { recursive: true }).length : 0} files`);
