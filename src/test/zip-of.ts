import { crc32, deflateRawSync } from "node:zlib";

/** A zip with these files, as most programs write them. */
export function zipOf(files: [path: string, content: string | Buffer][], flags = 0x800): Blob {
  const parts: Buffer[] = [], list: Buffer[] = [];
  let at = 0;
  files.forEach(([path, content], i) => {
    const name = Buffer.from(path), raw = Buffer.from(content as string), isPacked = i % 2 === 0, data = isPacked ? deflateRawSync(raw) : raw;
    const common = Buffer.alloc(26);
    [[20, 0], [flags, 2], [isPacked ? 8 : 0, 4]].forEach(([v, o]) => common.writeUInt16LE(v!, o!));
    [[crc32(raw), 10], [data.length, 14], [raw.length, 18]].forEach(([v, o]) => common.writeUInt32LE(v!, o!));
    common.writeUInt16LE(name.length, 22);
    const head = Buffer.concat([Buffer.from("PK\x03\x04", "latin1"), common, name, data]), end = Buffer.alloc(14);
    end.writeUInt32LE(at, 10);
    list.push(Buffer.concat([Buffer.from("PK\x01\x02\x14\x00", "latin1"), common, end, name]));
    parts.push(head);
    at += head.length;
  });
  const all = Buffer.concat(list), end = Buffer.alloc(22);
  end.write("PK\x05\x06", "latin1");
  end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(all.length, 12); end.writeUInt32LE(at, 16);
  return new Blob([Buffer.concat([...parts, all, end])]);
}
