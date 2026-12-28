/** The part of Buffer that Lore Builder uses, on top of the arrays of the browser. */
const text = new TextEncoder(), read = new TextDecoder("utf-8", { ignoreBOM: true });
const binary = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));

export class Buffer extends Uint8Array {
  static from(data, encoding = "utf8") {
    if (typeof data !== "string") { const copy = new Buffer(data.length ?? data.byteLength); copy.set(data instanceof ArrayBuffer ? new Uint8Array(data) : data); return copy; }
    const bytes = encoding === "base64" ? binary(atob(data.replace(/-/g, "+").replace(/_/g, "/").replace(/[^A-Za-z0-9+/]/g, "").replace(/^((?:.{4})*).$/, "$1")))
      : encoding === "hex" ? Uint8Array.from(data.match(/../g) ?? [], (x) => parseInt(x, 16))
      : encoding === "latin1" ? binary(data) : text.encode(data);
    return new Buffer(bytes.buffer, bytes.byteOffset, bytes.length);
  }
  static alloc(size) { return new Buffer(size); }
  static isBuffer(value) { return value instanceof Buffer; }
  static byteLength(s) { return text.encode(s).length; }
  static concat(parts) {
    const all = new Buffer(parts.reduce((sum, p) => sum + p.length, 0));
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    return all;
  }
  toString(encoding = "utf8", start = 0, end = this.length) {
    const bytes = this.subarray(start, end);
    if (encoding === "hex") return Array.from(bytes, (x) => x.toString(16).padStart(2, "0")).join("");
    if (encoding !== "latin1" && encoding !== "base64") return read.decode(bytes);
    let out = "";
    for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return encoding === "base64" ? btoa(out) : out;
  }
  equals(other) { return this.length === other.length && this.every((x, i) => x === other[i]); }
  copy(to, at = 0, start = 0, end = this.length) { to.set(this.subarray(start, end), at); return end - start; }
  readUInt32BE(at = 0) { return new DataView(this.buffer, this.byteOffset).getUint32(at); }
  writeUInt32BE(value, at = 0) { new DataView(this.buffer, this.byteOffset).setUint32(at, value); return at + 4; }
}
