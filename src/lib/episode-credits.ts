import type { FeedData, FeedEpisode, PeopleCredits, SchemaEntity } from "./types";

function identityValues(value: unknown, property: string): unknown[] {
  if (Array.isArray(value)) return value.flatMap((item) => identityValues(item, property));
  if (value && typeof value === "object") return [(value as Record<string, unknown>)[property]];
  return [value];
}

export function episodeKeys(values: unknown[]): string[] {
  return [...new Set(values.filter((value): value is string => typeof value === "string")
    .map((value) => value.trim().replace(/^(https?:\/\/.+?)\/$/i, "$1")).filter(Boolean))];
}

export function episodeIdentifiers(entity: SchemaEntity, pageUrl?: string, graph: SchemaEntity[] = []): string[] {
  const media = [entity.associatedMedia, entity.audio, entity.video, entity.encoding].flat();
  const mediaIds = episodeKeys(media.flatMap(value => identityValues(value, "@id")));
  const referenced = graph.filter(entry => entry["@id"] && mediaIds.includes(entry["@id"]));
  return episodeKeys([
    ...identityValues(entity.identifier, "value"), entity["@id"], ...identityValues(entity.url, "@id"),
    ...[...media, ...referenced].flatMap(value => identityValues(value, "contentUrl")), pageUrl,
  ]);
}

export function isEpisode(entity: SchemaEntity): boolean {
  return [entity["@type"]].flat().includes("PodcastEpisode");
}

export function matchEpisode<T extends { identifiers: string[] }>(episodes: T[], identifiers: string[]): T | undefined {
  const matches = episodes.filter(episode => episode.identifiers.some(id => identifiers.includes(id)));
  return matches.length === 1 ? matches[0] : undefined;
}

export function creditsForEpisode(feed: FeedData, episode: FeedEpisode): PeopleCredits {
  if (episode.people?.length) return episode;
  return { people: feed.people, author: episode.author || feed.author };
}
