/** Reads some files of a zip, without unpacking the others. In the browser too: a zip can be large, and only what is needed is sent. */

const END = 0x06054b50, ENTRY = 0x02014b50, END_SIZE = 22, MAX_COMMENT = 65535;
const damaged = () => new Error("This zip is damaged, or of a kind that cannot be read. Extract it, and choose its folder.");

const bytesOf = async (blob: Blob) => new DataView(await blob.arrayBuffer());

/** The files whose path is wanted, as text. `maxSize` is for one file, once unpacked. */
export async function readZip(zip: Blob, isWanted: (path: string) => boolean, maxSize = 2_000_000): Promise<{ path: string; text: string }[]> {
  return Promise.all((await unzip(zip, isWanted, maxSize)).map(async ({ path, data }) => ({ path, text: await data.text() })));
}

/** The same, with their bytes. */
export async function unzip(zip: Blob, isWanted: (path: string) => boolean, maxSize: number): Promise<{ path: string; data: Blob }[]> {
  const tailAt = Math.max(0, zip.size - END_SIZE - MAX_COMMENT), tail = await bytesOf(zip.slice(tailAt));
  let end = tail.byteLength - END_SIZE;
  while (end >= 0 && tail.getUint32(end, true) !== END) end--;
  if (end < 0) throw damaged();
  const count = tail.getUint16(end + 10, true), size = tail.getUint32(end + 12, true), said = tail.getUint32(end + 16, true);
  // Something can come before the zip, such as a picture: the places that it gives are then too small.
  const start = tailAt + end - size, before = start - said;
  if (count === 0xffff || said === 0xffffffff || start < 0 || before < 0) throw damaged();
  const list = await bytesOf(zip.slice(start, start + size)), files: { path: string; data: Blob }[] = [];
  for (let at = 0, i = 0; i < count; i++) {
    if (at + 46 > list.byteLength || list.getUint32(at, true) !== ENTRY) throw damaged();
    const flags = list.getUint16(at + 8, true), method = list.getUint16(at + 10, true), packed = list.getUint32(at + 20, true), unpacked = list.getUint32(at + 24, true);
    const nameSize = list.getUint16(at + 28, true), header = before + list.getUint32(at + 42, true);
    if (at + 46 + nameSize > list.byteLength) throw damaged();
    const path = new TextDecoder().decode(new Uint8Array(list.buffer, at + 46, nameSize)).replaceAll("\\", "/");
    at += 46 + nameSize + list.getUint16(at + 30, true) + list.getUint16(at + 32, true);
    if (path.endsWith("/") || !isWanted(path)) continue;
    if (flags & 1) throw new Error("This zip has a password. Extract it, and choose its folder.");
    if (unpacked > maxSize) throw new Error(`${path} is too large to be read here.`);
    const own = await bytesOf(zip.slice(header, header + 30));
    if (own.byteLength < 30) throw damaged();
    const from = header + 30 + own.getUint16(26, true) + own.getUint16(28, true), data = zip.slice(from, from + packed);
    if (method !== 0 && method !== 8) throw damaged();
    files.push({ path, data: await unpack(data, method === 8, maxSize) });
  }
  return files;
}

async function unpack(data: Blob, isPacked: boolean, maxSize: number): Promise<Blob> {
  if (!isPacked) return data;
  const reader = data.stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(), parts: Uint8Array<ArrayBuffer>[] = [];
  try {
    for (let size = 0; ;) {
      const { done, value } = await reader.read();
      if (done) break;
      if ((size += value.length) > maxSize) throw damaged(); // more than it said
      parts.push(value);
    }
  } catch { throw damaged(); }
  return new Blob(parts);
}
