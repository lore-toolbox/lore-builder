/** The online demo runs the program in the browser, with stand-ins for the modules of Node: they must do the same. */
import assert from "node:assert/strict";
import * as realCrypto from "node:crypto";
import * as realFs from "node:fs";
import { tmpdir } from "node:os";
import * as realPath from "node:path";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { crc32 } from "node:zlib";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const standIn = (name: string): Promise<any> => import(new URL(`../../online/node/${name}.js`, import.meta.url).href);

test("the online demo has everything the program takes from Node", async () => {
  const files = realFs.readdirSync(join(ROOT, "lib"), { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".js") && !/^(test\b|cli\.js)/.test(f));
  for (const file of files) {
    for (const [, names, module] of realFs.readFileSync(join(ROOT, "lib", file), "utf8").matchAll(/^import \{([^}]*)\} from "node:(\w+)"/gm)) {
      const there = await standIn(module!);
      for (const name of names!.split(",").map((n) => n.trim().split(" as ")[0]!)) assert.ok(name in there, `online/node/${module}.js has no ${name}, that ${file} needs`);
    }
  }
});

test("the stand-ins for hashes, bytes and paths give what Node gives", async () => {
  const mine = await standIn("crypto"), zlib = await standIn("zlib"), path = await standIn("path"), { Buffer: Bytes } = await standIn("buffer");
  for (const size of [0, 1, 55, 56, 63, 64, 65, 1000, 20_001]) {
    const data = realCrypto.randomBytes(size), bytes = Bytes.from(data);
    for (const kind of ["sha1", "sha256"]) assert.equal(mine.createHash(kind).update(data).digest("hex"), realCrypto.createHash(kind).update(data).digest("hex"));
    assert.equal(zlib.crc32(data), crc32(data));
    for (const encoding of ["base64", "hex", "latin1", "utf8"] as const) {
      const text = data.toString(encoding);
      assert.equal(bytes.toString(encoding), text);
      assert.deepEqual([...Bytes.from(text, encoding)], [...Buffer.from(text, encoding)]);
    }
  }
  for (const [a, b] of [["/a/b", "c.md"], ["/a/b/", "../c"], ["/", "x"], ["/a", "."]] as const) {
    assert.equal(path.join(a, b), realPath.posix.join(a, b));
    assert.equal(path.relative(a, `/${b}`), realPath.posix.relative(a, `/${b}`));
    for (const of of ["dirname", "basename"] as const) assert.equal(path[of](a), realPath.posix[of](a));
  }
});

test("the files in memory behave like the ones on disk", async () => {
  const disk = realFs.mkdtempSync(join(tmpdir(), "lore-online-")), memory = await standIn("fs");
  const steps = (fs: any, root: string) => {
    const seen: unknown[] = [], at = (p: string) => `${root}/${p}`;
    const step = (action: () => unknown) => { try { seen.push(action() ?? "done"); } catch (e) { seen.push((e as NodeJS.ErrnoException).code === "ERR_FS_EISDIR" ? "EISDIR" : (e as NodeJS.ErrnoException).code); } };
    const list = () => step(() => fs.readdirSync(root, { recursive: true }).sort());
    fs.mkdirSync(at("w/a/b"), { recursive: true });
    step(() => fs.writeFileSync(at("w/a/one.md"), "é one"));
    step(() => fs.writeFileSync(at("w/none/x.md"), "x"));
    step(() => fs.writeFileSync(at("w/a/one.md"), "x", { flag: "wx" }));
    step(() => fs.readFileSync(at("w/a/one.md"), "utf8"));
    step(() => fs.readFileSync(at("w/a"), "utf8"));
    step(() => fs.statSync(at("w/a/one.md")).size);
    step(() => fs.statSync(at("nothing")));
    step(() => fs.existsSync(at("w/a/b")));
    step(() => fs.mkdirSync(at("w/a")));
    step(() => fs.cpSync(at("w"), at("copy"), { recursive: true }));
    step(() => fs.renameSync(at("w/a"), at("w/z")));
    step(() => fs.renameSync(at("w/z"), at("copy")));
    list();
    step(() => fs.rmdirSync(at("copy")));
    step(() => fs.rmSync(at("copy")));
    step(() => fs.rmSync(at("copy"), { recursive: true }));
    step(() => fs.rmSync(at("copy")));
    step(() => fs.rmSync(at("copy"), { force: true }));
    step(() => fs.readdirSync(at("w/z"), { withFileTypes: true }).map((f: realFs.Dirent) => [f.name, f.isFile(), f.isDirectory()]).sort());
    list();
    return seen;
  };
  memory.mkdirSync("/m", { recursive: true });
  try { assert.deepEqual(steps(memory, "/m"), steps(realFs, disk)); }
  finally { realFs.rmSync(disk, { recursive: true }); }
});

test("what the online demo keeps is light: a copy of its own files is only named", async () => {
  const { bringBack, keep, mkdirSync, readFileSync, rmSync, writeFileSync } = await standIn("fs"), picture = realCrypto.randomBytes(9000);
  for (const folder of ["/app/demo", "/kept/world"]) mkdirSync(folder, { recursive: true });
  writeFileSync("/app/demo/map.jpg", picture);
  writeFileSync("/kept/world/map.jpg", picture);
  writeFileSync("/kept/world/mine.md", "é mine");
  writeFileSync("/kept/world/empty.md", "");
  const kept = keep("/kept");
  assert.ok(kept.length < 1000);
  rmSync("/kept/world", { recursive: true });
  bringBack(kept);
  assert.deepEqual([...readFileSync("/kept/world/map.jpg")], [...picture]);
  assert.deepEqual(["mine.md", "empty.md"].map((f) => readFileSync(`/kept/world/${f}`, "utf8")), ["é mine", ""]);
});
