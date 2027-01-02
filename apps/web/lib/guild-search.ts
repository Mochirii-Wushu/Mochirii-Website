export const sections = ["All", "Pages", "Guides", "Announcements", "Events", "Gallery", "Rewards"] as const;
export type Section = typeof sections[number];
export type Entry = {
  section: Exclude<Section, "All">;
  title: string;
  href: string;
  detail?: string;
};
export const pageSize = 8;
export const queryLimit = 80;

export function searchLocation(hash: string) {
  if (hash !== "#search" && !hash.startsWith("#search?")) return null;
  const params = new URLSearchParams(hash.slice(8, 1024));
  const section = sections.find((name) => name === params.get("section")) ?? "All";
  const page = Number(params.get("page"));
  return {
    query: (params.get("q") ?? "").slice(0, queryLimit),
    section,
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
  };
}

export function searchHash(query: string, section: Section, page: number) {
  const params = new URLSearchParams();
  if (query) params.set("q", query.slice(0, queryLimit));
  if (section !== "All") params.set("section", section);
  if (page > 1) params.set("page", String(page));
  return params.size ? "#search?" + params : "#search";
}

function normalized(text: string) {
  return text.normalize("NFKD").replace(/(\p{Script=Latin})\p{M}+/gu, "$1")
    .toLowerCase().replace(/đ/g, "d").replace(/['’]/g, "");
}

const synonyms = new Map([
  ["Gallery", "screenshots photos pictures images gambar tangkapan skrin"],
  ["Events", "schedule calendar jadual"],
  ["Announcements", "updates notices news berita"],
  ["Rewards", "perks hadiah"],
  ["Mochirii Cosmetics", "shop store"],
  ["Social", "Mōchirīī"],
  ["Forums", "Mōchirīī"],
  ["Tome", "rules conduct etiquette peraturan"],
  ["Join", "joining apply onboarding sertai"],
  ["Playlists", "music muzik"],
]);

export function indexEntries(entries: Entry[], aliases = new Map<string, string[]>()) {
  const byUrl = new Map(entries.map((entry) => [entry.href, entry]));
  const terms = (label: string) => normalized([label, synonyms.get(label), ...(aliases.get(label) ?? [])].join(" "));
  const categories = new Map(sections.map((section) => [section, terms(section)]));
  return Array.from(byUrl.values(), (entry) => {
    const category = categories.get(entry.section)!;
    const name = normalized(entry.title);
    return {
      ...entry,
      name,
      category,
      terms: [category, terms(entry.title), normalized(entry.detail ?? "")].join(" "),
    };
  });
}

export function findEntries(index: ReturnType<typeof indexEntries>, query: string, section: Section, requested: number) {
  const phrase = normalized(query.slice(0, queryLimit).trim());
  const words = phrase.split(/\s+/);
  const matches = index.filter(({ terms }) => words.every((word) => terms.includes(word)));
  const counts = new Map<Section, number>([["All", matches.length]]);
  for (const entry of matches) counts.set(entry.section, (counts.get(entry.section) ?? 0) + 1);
  const results = section === "All" ? matches : matches.filter((entry) => entry.section === section);
  if (phrase) {
    const score = ({ name, category }: typeof index[number]) =>
      name === phrase ? 0 : name.startsWith(phrase) ? 1 : name.includes(phrase) ? 2 : category.includes(phrase) ? 3 : 4;
    results.sort((a, b) => score(a) - score(b));
  }
  const pages = Math.ceil(results.length / pageSize);
  const page = Math.max(1, Math.min(pages, requested));
  return { counts, total: results.length, page, pages, rows: results.slice((page - 1) * pageSize, page * pageSize) };
}
