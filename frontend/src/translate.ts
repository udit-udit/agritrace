/* Shows the whole site in Hindi or Punjabi. The pages are written in English and stay that way: this puts the
   translation from words.txt into the text that is already on the page, and again whenever the page changes.
   A sentence is looked up with its changing parts taken out: "T2 takes 2.6 t to the biogas plant" is found as
   "@ takes # t to @", where # is a number and @ a name, date or time. A <> stands for a part in bold, a link and so on.
   Text without a translation stays in English. */

export const LANGUAGES = { en: "English", hi: "हिन्दी", pa: "ਪੰਜਾਬੀ" } as const;
export type Language = keyof typeof LANGUAGES;

const SAVED_AS = "agritrace-language";
const ATTRIBUTES = ["aria-label", "placeholder", "title", "alt"];
const LEAVE = "script, style, [translate=no], .leaflet-control-attribution";
const MONTHS = "Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec";
const DAYS = "Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Mon|Tue|Wed|Thu|Fri|Sat|Sun";
const CLOCK = "\\d{1,2} [ap]m|noon";

let language: Language = "en";
let sentences = new Map<string, string>();
let names = new Map<string, string>();
let single = /(?!)/g; // one name, date or time
let changing = /(?!)/g; // a number, or a name or a list of them
/** What has no translation yet, to be read in the browser's console. */
const untranslated = new Set<string>();
Object.assign(window, { untranslated });

/** "3 pm" as people say it: the part of the day, then the hour. */
function clock(time: string, withPart = true) {
  const hour = time === "noon" ? 12 : (parseInt(time) % 12) + (time.endsWith("pm") ? 12 : 0);
  const part = hour < 4 ? 0 : hour < 12 ? 1 : hour < 16 ? 2 : hour < 20 ? 3 : 0;
  const parts = language === "hi" ? ["रात", "सुबह", "दोपहर", "शाम"] : ["ਰਾਤ", "ਸਵੇਰੇ", "ਦੁਪਹਿਰ", "ਸ਼ਾਮ"];
  return { part: parts[part], text: `${withPart ? `${parts[part]} ` : ""}${hour % 12 || 12}` };
}
const oClock = () => (language === "hi" ? "बजे" : "ਵਜੇ");

/** One name, date or time. */
function oneName(found: string): string {
  const range = found.match(new RegExp(`^(${CLOCK}) to (${CLOCK})$`));
  if (range) {
    const [from, to] = [clock(range[1]), clock(range[2])];
    return `${from.text} ${language === "hi" ? "से" : "ਤੋਂ"} ${clock(range[2], from.part !== to.part).text} ${oClock()}`;
  }
  if (new RegExp(`^(${CLOCK})$`).test(found)) return `${clock(found).text} ${oClock()}`;
  const split = found.match(/^(\d+) (\w+)$/) ?? found.match(/^(Farm|Buyer) (\w)$/) ?? found.match(/^(Farm|Buyer) (\d+)$/);
  if (split) return `${names.get(split[1]) ?? split[1]} ${names.get(split[2]) ?? split[2]}`;
  const name = found.replace(/^the /, "");
  return names.get(name) ?? names.get(name[0].toUpperCase() + name.slice(1)) ?? found;
}

/** A name, or a list such as "Dhuri S05 (4.0 t), Sunam S02 (3.6 t) and Dirba S09 (2.8 t)". */
const nameOf = (found: string) =>
  found
    .split(/( and )/)
    .map((part) => (part === " and " ? (language === "hi" ? " और " : " ਅਤੇ ") : part.replace(single, oneName).replace(/ t\)/g, language === "hi" ? " टन)" : " ਟਨ)")))
    .join("");

function translate(english: string): string {
  const [, before, text, after] = english.match(/^(\s*)([^]*?)(\s*)$/)!;
  if (!/[A-Za-z]/.test(text.replaceAll("<>", ""))) return english;
  const numbers: string[] = [];
  const called: string[] = [];
  const key = text.replace(/\s+/g, " ").replace(changing, (found) => {
    if (/^\d[\d,.]*$/.test(found)) return numbers.push(found), "#";
    return called.push(nameOf(found)), "@";
  });
  // Nothing but names and numbers needs no sentence
  const sentence = sentences.get(key) ?? (/[A-Za-z]/.test(key.replaceAll("<>", "")) ? undefined : key);
  if (sentence === undefined) {
    // Try it sentence by sentence, then without its full stop
    const parts = text.split(/(?<=[.?!:]) (?=[A-Z<\d])/);
    if (parts.length > 1) return before + parts.map(translate).join(" ") + after;
    if (/[^.]\.$/.test(text)) return `${before}${translate(text.slice(0, -1))}${sentences.has(key.slice(0, -1)) ? "।" : "."}${after}`;
    untranslated.add(key);
    return english;
  }
  // "#" is the next number and "#2" the second one, for a language that needs another order
  let n = 0;
  let c = 0;
  return before + sentence.replace(/([#@])(\d?)/g, (_, kind, which) => (kind === "#" ? numbers[which ? which - 1 : n++] : called[which ? which - 1 : c++]) ?? "") + after;
}

type Kept = { english: string; shown: string };
const texts = new WeakMap<Text, Kept>();
const labels = new WeakMap<Element, Map<string, Kept>>();

/** The English of a text: what we kept, unless the page has written something new there since. */
const englishOf = (node: Text) => {
  const kept = texts.get(node);
  return kept && kept.shown === node.data ? kept.english : node.data;
};

/** Translates the text directly inside an element as one sentence. Parts in bold and so on are done on their own. */
function translateWords(element: Element) {
  const runs: Text[][] = [[]]; // the texts before, between and after the elements inside
  for (const child of element.childNodes) {
    if (child instanceof Text) runs[runs.length - 1].push(child);
    else if (child instanceof Element) runs.push([]);
  }
  const english = runs.map((run) => run.map(englishOf).join(""));
  const first = english.findIndex((text) => text.trim());
  if (first < 0) return;
  let last = english.length - 1;
  while (!english[last].trim()) last--;
  const parts = language === "en" ? null : translate(english.slice(first, last + 1).join("<>")).split("<>");
  runs.forEach((run, r) => {
    const part = parts && r >= first && r <= last ? parts[r - first] : null;
    run.forEach((node, n) => {
      const kept = { english: englishOf(node), shown: "" };
      kept.shown = part === null || part === undefined ? kept.english : n ? "" : part;
      if (node.data !== kept.shown) node.data = kept.shown;
      texts.set(node, kept);
    });
  });
}

function translateLabels(element: Element) {
  for (const name of ATTRIBUTES) {
    const now = element.getAttribute(name);
    if (!now) continue;
    const all = labels.get(element) ?? new Map<string, Kept>();
    const kept = all.get(name);
    const english = kept?.shown === now ? kept.english : now;
    const shown = language === "en" ? english : translate(english);
    if (shown !== now) element.setAttribute(name, shown);
    labels.set(element, all.set(name, { english, shown }));
  }
}

function translateAll(root: Element) {
  if (root.closest(LEAVE)) return;
  for (const element of [root, ...root.querySelectorAll("*")]) {
    if (element !== root && element.closest(LEAVE)) continue;
    translateWords(element);
    translateLabels(element);
  }
}

// Called before the browser draws a change, so no English is seen in between.
const watcher = new MutationObserver((changes) => {
  const words = new Set<Element>();
  const whole = new Set<Element>();
  for (const { type, target, addedNodes } of changes) {
    const element = target instanceof Element ? target : target.parentElement;
    if (!element?.isConnected || element.closest(LEAVE)) continue;
    if (type === "attributes") translateLabels(element);
    else words.add(element);
    for (const node of addedNodes) if (node instanceof Element && node.isConnected) whole.add(node);
  }
  whole.forEach(translateAll);
  words.forEach(translateWords);
  watcher.takeRecords(); // our own changes
});

export const savedLanguage = (): Language => {
  try {
    const saved = localStorage.getItem(SAVED_AS);
    return saved && saved in LANGUAGES ? (saved as Language) : "en";
  } catch {
    return "en"; // storage is switched off
  }
};

export async function speak(wanted: Language) {
  if (wanted !== "en") {
    const { default: file } = await import("./words.txt?raw");
    sentences = new Map();
    names = new Map();
    for (const line of file.split("\n")) {
      const [english, hindi, punjabi] = line.split(" | ");
      if (!punjabi) continue; // a heading or an empty line
      const local = wanted === "hi" ? hindi : punjabi;
      if (english.startsWith("@ = ")) names.set(english.slice(4), local);
      else sentences.set(english, local);
    }
    const known = [...names.keys()]
      .filter((name) => !new RegExp(`^(${MONTHS}|${DAYS}|Farm|Buyer)$`).test(name))
      .sort((a, b) => b.length - a.length)
      .map((name) => `[${name[0]}${name[0].toLowerCase()}]${name.slice(1)}`); // also "the power plant"
    const one = `(?:\\b(?:(?:${CLOCK}) to (?:${CLOCK})|${CLOCK}|\\d{1,2} (?:${MONTHS})|${DAYS}|(?:Farm|Buyer) (?:\\d+|[A-E])|SPARE|[A-Z]{1,2}\\d+|[LS]|(?:the )?(?:${known.join("|")}))\\b)`;
    single = new RegExp(one, "g");
    const weighed = `${one}(?: \\(\\d+(?:\\.\\d+)? t\\))?`;
    changing = new RegExp(`${weighed}(?:(?:, | and | )${weighed})*|\\d+(?:[,.]\\d+)*`, "g");
  }
  watcher.disconnect();
  language = wanted;
  document.documentElement.lang = wanted;
  translateAll(document.body);
  if (wanted !== "en") watcher.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES });
  try {
    localStorage.setItem(SAVED_AS, wanted);
  } catch {
    // it is only forgotten at the next visit
  }
}
