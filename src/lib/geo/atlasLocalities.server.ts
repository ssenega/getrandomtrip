import { open } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { countryLabel } from "./countryOptions";
import index from "./data/atlas-localities.index.json";
import type { AtlasLocalityResult } from "./types";

type LocalityRow = [id: number, name: string, region: string, country: string, lat: number, lng: number, population: number, aliases: string[]];
const key = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

// Country-scoped reads avoid inflating the entire global catalog on a serverless
// cold start. Keep a small LRU cache of decompressed country blocks.
const cache = new Map<string, Promise<LocalityRow[]>>();
const CACHE_COUNTRIES = 6;
const filePath = join(process.cwd(), "src/lib/geo/data/atlas-localities.dat");
const countryIndex: Record<string, number[]> = index;

function loadCountry(country: string): Promise<LocalityRow[]> {
  const cached = cache.get(country);
  if (cached) {
    cache.delete(country);
    cache.set(country, cached);
    return cached;
  }
  const range = countryIndex[country];
  if (!range) return Promise.resolve([]);
  const [offset, length] = range;
  const pending = (async () => {
    const handle = await open(filePath, "r");
    try {
      const bytes = Buffer.alloc(length);
      let filled = 0;
      while (filled < length) {
        const { bytesRead } = await handle.read(bytes, filled, length - filled, offset + filled);
        if (!bytesRead) throw new Error("Unexpected end of atlas catalog");
        filled += bytesRead;
      }
      return JSON.parse(gunzipSync(bytes).toString("utf8")) as LocalityRow[];
    } finally {
      await handle.close();
    }
  })().catch((error) => {
    if (cache.get(country) === pending) cache.delete(country);
    throw error;
  });
  cache.set(country, pending);
  if (cache.size > CACHE_COUNTRIES) cache.delete(cache.keys().next().value!);
  return pending;
}

export async function searchAtlasLocalities(country: string, query: string, locale: "en" | "es"): Promise<AtlasLocalityResult[]> {
  const normalized = key(query);
  if (normalized.length < 2) return [];
  const countryName = countryLabel(country, locale);
  const rows = await loadCountry(country);
  const matches = rows.flatMap((row) => {
    const [, name, region, , , , population, aliases] = row;
    const names = [name, ...aliases].map(key);
    const label = key([name, region, countryName].filter(Boolean).join(", "));
    const rank = names.includes(normalized) ? 0
      : names.some((candidate) => candidate.startsWith(normalized)) ? 1
      : label.startsWith(normalized) ? 2
      : names.some((candidate) => candidate.includes(normalized)) ? 3 : -1;
    return rank >= 0 ? [{ row, rank, population }] : [];
  });
  matches.sort((a, b) => a.rank - b.rank || b.population - a.population || a.row[0] - b.row[0]);
  return matches.slice(0, 10).map(({ row: [id, name, region, , lat, lng] }) => ({
    coordinates: { lat, lng },
    countryCode: country,
    name,
    placeId: `geonames:${id}`,
    placeName: [name, region, countryName].filter(Boolean).join(", "),
  }));
}
