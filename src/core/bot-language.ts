/** The language that a bot is written in: only to find it, the model does not get it. Also used by the page. */
import { allTagsIn, TAGS, tagsIn } from "./bot-tags.js";

export const LANGUAGE = "language";

/** By code: the name, which is also the tag in a character file, and the language's own name.
 * Adding one is easy. Removing one is not: it is in the images that people shared. */
const LANGUAGES: Record<string, [name: string, own: string]> = {
  en: ["English", "English"], ar: ["Arabic", "العربية"], zh: ["Chinese", "中文"], cs: ["Czech", "Čeština"], nl: ["Dutch", "Nederlands"], fil: ["Filipino", "Filipino"],
  fr: ["French", "Français"], de: ["German", "Deutsch"], el: ["Greek", "Ελληνικά"], hi: ["Hindi", "हिन्दी"], hu: ["Hungarian", "Magyar"], id: ["Indonesian", "Bahasa Indonesia"],
  it: ["Italian", "Italiano"], ja: ["Japanese", "日本語"], ko: ["Korean", "한국어"], pl: ["Polish", "Polski"], pt: ["Portuguese", "Português"], ro: ["Romanian", "Română"],
  ru: ["Russian", "Русский"], es: ["Spanish", "Español"], sv: ["Swedish", "Svenska"], th: ["Thai", "ไทย"], tr: ["Turkish", "Türkçe"], uk: ["Ukrainian", "Українська"], vi: ["Vietnamese", "Tiếng Việt"],
};
export const LANGUAGE_CODES = Object.keys(LANGUAGES);
export const isLanguage = (code: unknown): code is string => typeof code === "string" && Object.hasOwn(LANGUAGES, code);
export const languageName = (code: string) => (isLanguage(code) ? LANGUAGES[code]![0] : code);
/** Such as "French (Français)", for who looks for their own. */
export const languageLabel = (code: string) => { const [name, own] = LANGUAGES[code]!; return name === own ? name : `${name} (${own})`; };

const keyOf = (tag: string) => tag.normalize("NFC").trim().toLowerCase();
const NAMED = new Map(Object.entries(LANGUAGES).flatMap(([code, names]) => names.map((name) => [keyOf(name), code] as const)));
/** The code of the language with this name, such as the one of a tag. */
export const languageOfTag = (tag: string) => NAMED.get(keyOf(tag));

/** The language of a bot, from its fields, or else from its first tag that names one: a character file has no other place for it. */
export function languageOf(fields: Record<string, unknown>): string | undefined {
  const own = fields[LANGUAGE];
  if (isLanguage(own)) return own;
  // Someone may write its name in the file.
  if (typeof own === "string" && languageOfTag(own)) return languageOfTag(own);
  return tagsIn(fields[TAGS]).others.map(languageOfTag).find((code) => code !== undefined);
}
/** The tags without those that name this language, or any of them. */
export const withoutLanguage = (tags: string[], code: string | "any" | undefined) => (code === undefined ? tags : tags.filter((t) => (code === "any" ? !languageOfTag(t) : languageOfTag(t) !== code)));

/** The tags in a character file. The language is before the others, so that it is the one that is found again. */
export function tagsWithLanguage(fields: Record<string, unknown>): string[] {
  const code = languageOf(fields), { listed, others } = tagsIn(fields[TAGS]);
  return code === undefined ? allTagsIn(fields[TAGS]) : [...listed, languageName(code), ...withoutLanguage(others, code)];
}
