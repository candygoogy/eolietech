export interface SearchEntry {
  href: string;
  label: string;
  terms: string[];
}

/** Match pasted dimensions, aspect ratios, file sizes and accented Italian words. */
export function normalizeSearch(text: string): string {
  return text.toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/(\d)\s*[x×:/-]\s*(?=\d)/g, "$1x")
    .replace(/(\d)kb\b/g, "$1 kb")
    .replace(/\bjpeg\b/g, "jpg")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function searchTools(entries: SearchEntry[], text: string): SearchEntry[] {
  const query = normalizeSearch(text);
  if (!query) return [];
  const words = query.split(" ");
  return entries.flatMap((entry) => {
    // Rank exact names and phrases first, especially for converters with a reverse direction.
    if (entry.terms.includes(query)) return [{ entry, rank: 0 }];
    if (entry.terms.some((term) => (" " + term + " ").includes(" " + query + " "))) return [{ entry, rank: 1 }];
    const tokens = entry.terms.join(" ").split(" ");
    const matches = words.every((word) =>
      tokens.some((token) => /^\d/.test(word) ? token === word : token.startsWith(word)),
    );
    return matches ? [{ entry, rank: 2 }] : [];
  }).sort((a, b) => a.rank - b.rank).map(({ entry }) => entry);
}
