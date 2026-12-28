import { createHash } from "node:crypto";

/** The name that git gives to this content. */
export const contentId = (file: Buffer) => createHash("sha1").update(`blob ${file.length}\0`).update(file).digest("hex");
