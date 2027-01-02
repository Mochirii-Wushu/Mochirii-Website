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
  return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/['’]/g, "");
}

export function indexEntries(entries: Entry[]) {
  return entries.map((entry) => ({
    ...entry,
    name: normalized(entry.title),
    terms: normalized([entry.section, entry.title, entry.detail].join(" ")),
  }));
}

export function findEntries(index: ReturnType<typeof indexEntries>, query: string, section: Section, requested: number) {
  const phrase = normalized(query.slice(0, queryLimit).trim());
  const words = phrase.split(/\s+/);
  const matches = index.filter(({ terms }) => words.every((word) => terms.includes(word)));
  const counts = new Map<Section, number>([["All", matches.length]]);
  for (const entry of matches) counts.set(entry.section, (counts.get(entry.section) ?? 0) + 1);
  const results = section === "All" ? matches : matches.filter((entry) => entry.section === section);
  if (phrase) {
    const score = (name: string) => name === phrase ? 0 : name.startsWith(phrase) ? 1 : name.includes(phrase) ? 2 : 3;
    results.sort((a, b) => score(a.name) - score(b.name));
  }
  const pages = Math.ceil(results.length / pageSize);
  const page = Math.max(1, Math.min(pages, requested));
  return { counts, total: results.length, page, pages, rows: results.slice((page - 1) * pageSize, page * pageSize) };
}
