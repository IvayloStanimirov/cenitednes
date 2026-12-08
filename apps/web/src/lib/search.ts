// Search normalisation that tolerates Cyrillic, official Latin transliteration and
// "шльокавица" (q for я, 4 for ч, 6 for ш, w for в …). Both the query and the names are
// reduced to the same loose Latin skeleton, then matched by substring.
const CYR: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ж: "zh", з: "z", и: "i", й: "y",
  к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u",
  ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sht", ъ: "a", ь: "y", ю: "yu", я: "ya",
  ѝ: "i", ё: "yo", ы: "i", э: "e",
};

export function looseKey(input: string): string {
  let s = input.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  s = Array.from(s, (ch) => CYR[ch] ?? ch).join("");
  s = s
    .replace(/6t/g, "sht")
    .replace(/4/g, "ch")
    .replace(/6/g, "sh")
    .replace(/q/g, "ya")
    .replace(/w/g, "v")
    .replace(/x/g, "h")
    .replace(/[^a-z0-9]+/g, " ");
  // collapse digraphs and soft vowels so that different spellings meet
  s = s
    .replace(/sht/g, "st")
    .replace(/zh/g, "z")
    .replace(/ch/g, "c")
    .replace(/sh/g, "s")
    .replace(/ts/g, "c")
    .replace(/[iy]a/g, "a")
    .replace(/[iy]u/g, "u")
    .replace(/[iy]o/g, "o")
    .replace(/j/g, "i")
    .replace(/y/g, "i")
    .replace(/(.)\1+/g, "$1");
  return s.replace(/\s+/g, " ").trim();
}

export interface Searchable {
  slug: string;
  name: string;
  description: string;
  category: string;
}

/** Returns items whose name/description/category contain every word of the query; name hits first. */
export function searchGroups<T extends Searchable>(items: T[], query: string, limit = 8): T[] {
  const words = looseKey(query).split(" ").filter(Boolean);
  if (!words.length) return [];
  const scored: { item: T; score: number }[] = [];
  for (const item of items) {
    const name = looseKey(item.name);
    const hay = `${name} ${looseKey(item.description)} ${looseKey(item.category)} ${item.slug.replace(/-/g, " ")}`;
    if (!words.every((w) => hay.includes(w))) continue;
    let score = 0;
    if (name.startsWith(words[0]!)) score += 4;
    if (words.every((w) => name.includes(w))) score += 2;
    if (name.split(" ").some((part) => part.startsWith(words[0]!))) score += 1;
    scored.push({ item, score });
  }
  scored.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name, "bg"));
  return scored.slice(0, limit).map((s) => s.item);
}
