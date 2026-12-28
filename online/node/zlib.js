const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1; return n; });
export function crc32(data) {
  let c = ~0;
  for (const byte of data) c = TABLE[(c ^ byte) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}
const missing = () => { throw new Error("Not in the online demo."); };
/** Used for the small images of a library on git, and to recognize an image that is only a placeholder. */
export const inflateSync = missing, gunzipSync = missing, deflateSync = missing;
