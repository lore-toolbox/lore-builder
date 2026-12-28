/** Hashes, at once: the ones of the browser make you wait, and node:crypto does not. */
const primes = [], isPrime = (n) => primes.every((p) => n % p);
for (let n = 2; primes.length < 64; n++) if (isPrime(n)) primes.push(n);
const part = (x) => ((x - Math.floor(x)) * 2 ** 32) >>> 0;
const K = primes.map((p) => part(Math.cbrt(p))), START = primes.slice(0, 8).map((p) => part(Math.sqrt(p)));
const turn = (x, n) => (x >>> n) | (x << (32 - n));

/** The data as both kinds want it, with its size at the end. */
function padded(data) {
  const size = Math.ceil((data.length + 9) / 64) * 64, all = new Uint8Array(size), view = new DataView(all.buffer);
  all.set(data);
  all[data.length] = 0x80;
  view.setUint32(size - 8, Math.floor(data.length / 2 ** 29));
  view.setUint32(size - 4, (data.length * 8) >>> 0);
  return view;
}
const toHex = (h) => [...h].map((x) => x.toString(16).padStart(8, "0")).join("");

/** The names that git gives to contents. */
function sha1(data) {
  const view = padded(data), h = Uint32Array.of(0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0), w = new Uint32Array(80), left = (x, n) => (x << n) | (x >>> (32 - n));
  for (let at = 0; at < view.byteLength; at += 64) {
    let [a, b, c, d, e] = h;
    for (let i = 0; i < 80; i++) {
      w[i] = i < 16 ? view.getUint32(at + i * 4) : left(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
      const [f, k] = i < 20 ? [(b & c) | (~b & d), 0x5a827999] : i < 40 ? [b ^ c ^ d, 0x6ed9eba1] : i < 60 ? [(b & c) | (b & d) | (c & d), 0x8f1bbcdc] : [b ^ c ^ d, 0xca62c1d6];
      const next = (left(a, 5) + f + e + k + w[i]) | 0;
      e = d; d = c; c = left(b, 30); b = a; a = next;
    }
    [a, b, c, d, e].forEach((x, i) => { h[i] += x; });
  }
  return toHex(h);
}

function sha256(data) {
  const view = padded(data), h = Uint32Array.from(START), w = new Uint32Array(64);
  for (let at = 0; at < view.byteLength; at += 64) {
    for (let i = 0; i < 64; i++) {
      if (i < 16) { w[i] = view.getUint32(at + i * 4); continue; }
      const a = w[i - 15], b = w[i - 2];
      w[i] = w[i - 16] + (turn(a, 7) ^ turn(a, 18) ^ (a >>> 3)) + w[i - 7] + (turn(b, 17) ^ turn(b, 19) ^ (b >>> 10));
    }
    let [a, b, c, d, e, f, g, last] = h;
    for (let i = 0; i < 64; i++) {
      const one = (last + (turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const two = ((turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      last = g; g = f; f = e; e = (d + one) | 0; d = c; c = b; b = a; a = (one + two) | 0;
    }
    [a, b, c, d, e, f, g, last].forEach((x, i) => { h[i] += x; });
  }
  return toHex(h);
}

export function createHash(kind) {
  const of = { sha1, sha256 }[kind];
  const parts = [];
  return { update(data) { parts.push(Buffer.from(data)); return this; }, digest: (encoding) => { const hex = of(Buffer.concat(parts)); return encoding === "hex" ? hex : Buffer.from(hex, "hex").toString(encoding); } };
}
export const randomUUID = () => crypto.randomUUID();
