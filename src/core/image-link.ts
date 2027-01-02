/**
 * Gets an image from an address of the web. The tool asks for it, and not the page, so it only goes to public addresses:
 * never to this computer, to its network, or to a service that only answers from here.
 */
import { lookup } from "node:dns";
import { request as plainRequest, type IncomingMessage } from "node:http";
import { request as secureRequest } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { LoreError } from "./card.js";
import { cleanImage, type ImageType } from "./image-file.js";

const MAX_BYTES = 15_000_000, MAX_REDIRECTS = 5, MAX_MS = 30_000;

const notPublic = new BlockList(), global = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3]] as const) notPublic.addSubnet(net, bits, "ipv4");
// The others are local, or lead to an IPv4 address.
global.addSubnet("2000::", 3, "ipv6");
for (const [net, bits] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]] as const) notPublic.addSubnet(net, bits, "ipv6");

export function isPublicAddress(ip: string): boolean {
  const family = isIP(ip);
  return family === 4 ? !notPublic.check(ip, "ipv4") : family === 6 && global.check(ip, "ipv6") && !notPublic.check(ip, "ipv6");
}

const refused = () => new LoreError("This address is on your computer or on its network. Use the address of an image on the web, or upload the file.");

function addressOf(link: string, base?: URL): URL {
  let url: URL;
  try { url = new URL(link, base); } catch { throw new LoreError("Paste the whole address of an image, such as https://example.com/portrait.png."); }
  if (!["http:", "https:"].includes(url.protocol)) throw new LoreError("The address must start with https:// or http://.");
  if (url.username || url.password) throw new LoreError("This address has a password in it. Download the image, then upload it.");
  return url;
}

/** One request. The address is checked at the moment it is used: a name could lead elsewhere the second time. */
function ask(url: URL, isAllowed: (ip: string) => boolean, signal: AbortSignal): Promise<IncomingMessage> {
  const host = url.hostname.replace(/^\[(.*)\]$/, "$1");
  if (isIP(host) && !isAllowed(host)) throw refused();
  const onlyAllowed: LookupFunction = (name, options, done) => lookup(name, { ...options, all: true }, (error, found) => {
    if (error) return done(error, "");
    if (!found.length || found.some(({ address }) => !isAllowed(address))) return done(refused(), "");
    if (options.all) done(null, found); else done(null, found[0]!.address, found[0]!.family);
  });
  return new Promise((answered, failed) => {
    const headers = { "User-Agent": "lore-builder", Accept: "image/png,image/jpeg,image/webp;q=0.9" };
    (url.protocol === "https:" ? secureRequest : plainRequest)(url, { headers, lookup: onlyAllowed, signal, agent: false }, answered).on("error", failed).end();
  });
}

/** The image at this address, without what is hidden in its file. */
export async function imageFromLink(link: unknown, isAllowed = isPublicAddress, signal: AbortSignal = AbortSignal.timeout(MAX_MS)): Promise<{ type: ImageType; image: Buffer }> {
  let url = addressOf(String(link ?? "").trim());
  const content: Buffer[] = [];
  try {
    for (let hops = 0; ; hops++) {
      const res = await ask(url, isAllowed, signal), status = res.statusCode ?? 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.destroy();
        if (hops === MAX_REDIRECTS) throw new LoreError("This address leads from one to another without end.");
        url = addressOf(res.headers.location, url);
        continue;
      }
      if (status !== 200) {
        res.destroy();
        throw new LoreError(status === 404 ? "There is nothing at this address." : `The site refused, with error ${status}. Download the image in your browser, then upload it.`);
      }
      let size = Number(res.headers["content-length"]) || 0;
      if (size <= MAX_BYTES) {
        size = 0;
        for await (const part of res as AsyncIterable<Buffer>) { if ((size += part.length) > MAX_BYTES) break; content.push(part); }
      }
      if (size > MAX_BYTES) { res.destroy(); throw new LoreError(`This image is over ${MAX_BYTES / 1_000_000} MB.`); }
      break;
    }
  } catch (e) {
    if (e instanceof LoreError) throw e;
    throw new LoreError(signal.aborted ? "The site took too long to answer." : "This address cannot be reached. Check it, and your connection.");
  }
  const file = Buffer.concat(content);
  try { return cleanImage(file); }
  catch { throw new LoreError("This address does not give a PNG, a JPEG or a WebP. On a web page, right-click the image, then copy the address of the image itself."); }
}
