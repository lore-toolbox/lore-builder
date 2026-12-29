/** The files of the online demo: a small node:fs in memory. Only what Lore Builder uses. */
import { dirname, resolve } from "./path.js";
import { fileURLToPath } from "./url.js";

/** Folders have no data. */
const all = new Map([["/", { mtimeMs: 0 }]]);
const at = (path) => resolve(path instanceof URL ? fileURLToPath(path) : String(path));
const fail = (code, path) => { throw Object.assign(new Error(`${code}: ${path}`), { code }); };
const find = (path) => all.get(at(path)) ?? fail("ENOENT", path);
const inside = (dir) => { const start = dir === "/" ? "/" : `${dir}/`; return [...all.keys()].filter((p) => p !== dir && p.startsWith(start)); };
const touch = (path) => { const parent = all.get(dirname(path)); if (parent) parent.mtimeMs = Date.now(); };
const statsOf = (path, file) => ({ ...file, size: file.data?.length ?? 0, isFile: () => file.data !== undefined, isDirectory: () => file.data === undefined, isSymbolicLink: () => false, name: path.slice(path.lastIndexOf("/") + 1), parentPath: dirname(path) });

export const existsSync = (path) => all.has(at(path));
export const chmodSync = () => {};
export function statSync(path, { throwIfNoEntry = true } = {}) {
  const file = all.get(at(path));
  return file ? statsOf(at(path), file) : throwIfNoEntry ? fail("ENOENT", path) : undefined;
}
export const lstatSync = statSync;
/** There are no links here. */
export const realpathSync = (path) => { find(path); return at(path); };
let made = 0;
export const mkdtempSync = (start) => { const path = `${start}${++made}`; mkdirSync(path, { recursive: true }); return path; };
export function mkdirSync(path, { recursive = false } = {}) {
  const dir = at(path), there = all.get(dir);
  if (there) { if (!recursive || there.data) fail("EEXIST", path); return; }
  if (!all.has(dirname(dir))) recursive ? mkdirSync(dirname(dir), { recursive }) : fail("ENOENT", path);
  all.set(dir, { mtimeMs: Date.now() });
  touch(dir);
}
export function readFileSync(path, options) {
  const { data } = find(path), encoding = typeof options === "string" ? options : options?.encoding;
  if (!data) fail("EISDIR", path);
  return encoding ? Buffer.from(data).toString(encoding) : Buffer.from(data);
}
export function writeFileSync(path, data, options) {
  const file = at(path);
  if (!all.has(dirname(file))) fail("ENOENT", path);
  if (all.has(file) && options?.flag === "wx") fail("EEXIST", path);
  if (all.has(file) && !all.get(file).data) fail("EISDIR", path);
  if (!all.has(file)) touch(file);
  all.set(file, { data: Buffer.from(data), mtimeMs: Date.now() });
}
export const copyFileSync = (from, to) => writeFileSync(to, readFileSync(from));
export function cpSync(from, to) {
  const start = at(from), end = at(to);
  if (find(from).data) { mkdirSync(dirname(end), { recursive: true }); return copyFileSync(from, to); }
  mkdirSync(end, { recursive: true });
  for (const path of inside(start).sort()) all.get(path).data ? copyFileSync(path, end + path.slice(start.length)) : mkdirSync(end + path.slice(start.length), { recursive: true });
}
export function renameSync(from, to) {
  const start = at(from), end = at(to), file = find(from);
  if (start === end) return;
  if (!all.has(dirname(end))) fail("ENOENT", to);
  if (!file.data && inside(end).length) fail("ENOTEMPTY", to);
  for (const path of [start, ...inside(start)]) { all.set(end + path.slice(start.length), all.get(path)); all.delete(path); }
  touch(start); touch(end);
}
export function readdirSync(path, { recursive = false, withFileTypes = false } = {}) {
  const dir = at(path), start = dir === "/" ? 1 : dir.length + 1;
  if (find(path).data) fail("ENOTDIR", path);
  const found = inside(dir).filter((p) => recursive || !p.slice(start).includes("/")).sort();
  return found.map((p) => (withFileTypes ? statsOf(p, all.get(p)) : p.slice(start)));
}
export function rmdirSync(path) {
  if (find(path).data) fail("ENOTDIR", path);
  if (inside(at(path)).length) fail("ENOTEMPTY", path);
  all.delete(at(path));
  touch(at(path));
}
export function rmSync(path, { recursive = false, force = false } = {}) {
  const file = at(path);
  if (!all.has(file)) return force ? undefined : fail("ENOENT", path);
  if (!all.get(file).data && !recursive) fail("EISDIR", path);
  for (const p of [file, ...inside(file)]) all.delete(p);
  touch(file);
}
export const utimesSync = (path, _, mtime) => { find(path).mtimeMs = mtime instanceof Date ? mtime.getTime() : Number(mtime) * 1000; };

/** What is below a folder, to keep it while the page opens another world. A copy of a file of the program is only named: the browser keeps about 5 million characters. */
export function keep(dir) {
  const own = new Map(inside("/app").flatMap((p) => { const { data } = all.get(p); return data ? [[textOf(data), p]] : []; }));
  return JSON.stringify(inside(dir).map((p) => { const { data, mtimeMs } = all.get(p); if (!data) return [p, mtimeMs]; const text = textOf(data), same = own.get(text); return same ? [p, mtimeMs, null, same] : [p, mtimeMs, text]; }));
}
const textOf = (data) => Buffer.from(data).toString("base64");
export function bringBack(kept) {
  for (const [path, mtimeMs, text, same] of JSON.parse(kept)) {
    const data = same ? all.get(same)?.data : text !== undefined ? Buffer.from(text, "base64") : undefined;
    if (data || text === undefined) all.set(path, { mtimeMs, ...(data && { data }) });
  }
}
