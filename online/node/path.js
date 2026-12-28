export const sep = "/";
function clean(path) {
  const parts = [];
  for (const part of path.split("/")) if (part === "..") parts.pop(); else if (part && part !== ".") parts.push(part);
  return (path.startsWith("/") ? "/" : "") + parts.join("/");
}
export const isAbsolute = (path) => path.startsWith("/");
export const join = (...parts) => clean(parts.filter(Boolean).join("/")) || ".";
export const resolve = (...parts) => clean(parts.reduce((all, p) => (isAbsolute(p) ? p : `${all}/${p}`), "/"));
export const dirname = (path) => { if (/^\/+$/.test(path)) return "/"; const at = path.replace(/\/+$/, "").lastIndexOf("/"); return at < 0 ? "." : path.slice(0, at) || "/"; };
export const basename = (path, end = "") => { const name = path.replace(/\/+$/, "").split("/").at(-1); return end && name.endsWith(end) ? name.slice(0, -end.length) : name; };
export function relative(from, to) {
  const a = resolve(from).split("/").filter(Boolean), b = resolve(to).split("/").filter(Boolean);
  while (a.length && a[0] === b[0]) { a.shift(); b.shift(); }
  return [...a.map(() => ".."), ...b].join("/");
}
