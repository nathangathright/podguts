import type { SchemaEntity, SchemaFields } from "./types";
import { webFeedUrls } from "./feed-schema.ts";

const collections = new Set(["identifier", "genre", "hasPart", "associatedMedia", "encoding", "audio", "video", "caption"]);
const mediaProperties = ["associatedMedia", "encoding", "audio", "video"];
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : value == null ? [] : [value];
const node = (value: unknown): SchemaFields =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? value as SchemaFields : {};
const missing = (value: unknown) => value == null || value === "" || (Array.isArray(value) && !value.length);

export function feedAdditions(entity: SchemaEntity, facts: SchemaFields, graph: SchemaEntity[]): SchemaFields {
  const additions: SchemaFields = {};
  const nodesById = new Map(graph.filter(entry => entry["@id"]).map(entry => [entry["@id"], entry]));

  function resolved(value: unknown): SchemaFields {
    const item = node(value);
    const id = typeof value === "string" ? value : item["@id"];
    return typeof id === "string" && nodesById.has(id) ? { ...nodesById.get(id), ...item } : item;
  }

  function assetUrls(value: unknown): unknown[] {
    const item = resolved(value);
    return [item.contentUrl, item.url, item["@id"], typeof value === "string" ? value : undefined].filter(Boolean);
  }

  function equivalent(prop: string, left: unknown, right: unknown): boolean {
    if (left === right) return true;
    const a = resolved(left), b = resolved(right);
    if (prop === "identifier") return (a.value ?? left) === (b.value ?? right);
    if (prop === "genre") return (a.name ?? left) === (b.name ?? right);
    if (typeof a.inLanguage === "string" && typeof b.inLanguage === "string" &&
        a.inLanguage.toLowerCase() !== b.inLanguage.toLowerCase()) return false;
    if (assetUrls(left).some(url => assetUrls(right).includes(url))) return true;
    if (prop !== "hasPart") return false;
    if (b["@type"] === "Clip") {
      return a.startOffset === b.startOffset && list(a["@type"]).includes("Clip");
    }
    const urls = list(b.encoding).flatMap(assetUrls);
    return [...assetUrls(left), ...list(a.encoding).flatMap(assetUrls)].some(url => urls.includes(url));
  }

  function merge(prop: string, current: unknown, incoming: unknown): unknown {
    if (missing(current)) return incoming;
    if (!collections.has(prop)) return current;
    const items = [...list(current)];
    let changed = false;
    for (const addition of list(incoming)) {
      const index = items.findIndex(item => equivalent(prop, item, addition));
      if (index < 0) {
        items.push(addition);
        changed = true;
        continue;
      }
      const original = items[index];
      if (typeof original !== "object" || typeof addition !== "object" || !original || !addition) continue;
      const published = resolved(original);
      const extra: SchemaFields = {};
      for (const [key, val] of Object.entries(addition)) {
        const updated = merge(key, published[key], val);
        if (updated !== published[key]) extra[key] = updated;
      }
      if (Object.keys(extra).length) {
        items[index] = { ...node(original), ...extra };
        changed = true;
      }
    }
    if (!changed) return current;
    return items.length === 1 && !Array.isArray(current) ? items[0] : items;
  }

  const series = node(facts.partOfSeries);
  const feedUrl = series.webFeed;
  const seriesNodes = graph.filter(entry => entry["@id"] && list(entry["@type"]).includes("PodcastSeries") &&
    ((typeof feedUrl === "string" && webFeedUrls(entry.webFeed).includes(feedUrl)) || (!!series.url && entry.url === series.url)));
  const seriesLink = entity.partOfSeries ?? (seriesNodes.length === 1 ? { "@id": seriesNodes[0]["@id"] } : facts.partOfSeries);

  for (const [prop, value] of Object.entries(facts)) {
    let target = prop;
    let incoming = value;
    if (prop === "partOfSeries") incoming = seriesLink;
    if (prop === "partOfSeason" && seriesLink) {
      const season = node(value);
      const seasons = graph.filter(entry => entry["@id"] && list(entry["@type"]).includes("PodcastSeason") &&
        String(entry.seasonNumber) === String(season.seasonNumber) &&
        assetUrls(entry.partOfSeries).some(url => assetUrls(seriesLink).includes(url)));
      const existing = entity.partOfSeason ?? (seasons.length === 1 ? { "@id": seasons[0]["@id"] } : undefined);
      if (existing && typeof existing === "object" && !Array.isArray(existing)) {
        const published = resolved(existing);
        if (published.seasonNumber != null && String(published.seasonNumber) !== String(season.seasonNumber)) continue;
        const extra = Object.fromEntries(Object.entries(season).filter(([key]) => missing(published[key])));
        if (!Object.keys(extra).length && entity.partOfSeason) continue;
        additions.partOfSeason = { ...node(existing), ...extra };
        continue;
      }
      incoming = { ...season, partOfSeries: seriesLink };
    }
    if (prop === "associatedMedia") {
      target = mediaProperties.find(key => list(entity[key]).some(item => equivalent(key, item, value))) ?? prop;
    }
    const updated = merge(target, entity[target], incoming);
    if (updated !== entity[target]) additions[target] = updated;
  }
  return additions;
}
