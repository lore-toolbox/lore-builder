import type { Meta } from "../core/card.js";

/** Which entries SillyTavern brings, as in world-info.js 1.20.1: parseRegexFromString, matchKeys, and the start of checkWorldInfo. */
export function inSillyTavern(entries: Meta[], chat: string[], depth = 2, injected = ""): string[] {
  const regexOf = (key: string) => { const m = /^\/([\w\W]+?)\/([gimsuy]*)$/.exec(key); return m && !/(^|[^\\])\//.test(m[1]!) ? new RegExp(m[1]!.replace("\\/", "/"), m[2]) : undefined; };
  const names = (t: string) => t.replaceAll("{{user}}", "Sam").replaceAll("{{char}}", "Odile Marsh");
  return entries.filter((e) => {
    if (e.disable) return false;
    if (e.constant) return true;
    const found = chat.toReversed().slice(0, (e.scanDepth as number | null) ?? depth).map((t) => t.trim()), text = `\x01${found.join("\n\x01")}${injected && `\n\x01${injected}`}`;
    const isThere = (raw: string) => {
      const key = names(raw).trim(), regex = regexOf(key), low = (t: string) => (e.caseSensitive ? t : t.toLowerCase());
      if (regex) return regex.test(text);
      if (!e.matchWholeWords || /\s/.test(key)) return low(text).includes(low(key));
      return new RegExp(`(?:^|\\W)(${low(key).replace(/[/\-\\^$*+?.()|[\]{}]/g, "\\$&")})(?:$|\\W)`).test(low(text));
    };
    if (!(e.key as string[]).some(isThere)) return false;
    const second = e.keysecondary as string[], hits = second.filter(isThere).length;
    return !e.selective || !second.length || [hits > 0, hits < second.length, hits === 0, hits === second.length][e.selectiveLogic as number]!;
  }).map((e) => String(e.comment));
}
