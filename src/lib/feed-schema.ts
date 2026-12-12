import type { ParsedEpisode } from "@podlink/parser/src/types/episode.js";
import type { UnifiedChapter } from "@podlink/parser/src/types/chapters.js";
import type { FeedData, SchemaFields } from "./types";

const httpUrl = (url?: string) => url && URL.canParse(url) && /^https?:\/\//i.test(url) ? url : undefined;

export function webFeedUrls(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(webFeedUrls);
  if (typeof value === "string") return httpUrl(value) ? [value] : [];
  if (!value || typeof value !== "object") return [];
  return webFeedUrls("url" in value ? value.url : "@id" in value ? value["@id"] : undefined);
}

export function showFeedProperties(feed: Partial<FeedData>): SchemaFields {
  const fields: SchemaFields = {};
  if (feed.title) fields.name = feed.title;
  if (feed.description) fields.description = feed.description;
  if (feed.language) fields.inLanguage = feed.language;
  if (feed.image) fields.image = feed.image;
  if (feed.siteUrl) fields.url = feed.siteUrl;
  if (feed.feedUrl) fields.webFeed = feed.feedUrl;
  if (feed.sameAs?.length) fields.sameAs = feed.sameAs;
  if (feed.genres?.length) fields.genre = feed.genres;
  if (feed.podcastGuid) {
    fields.identifier = { "@type": "PropertyValue", propertyID: "podcast:guid", value: feed.podcastGuid };
  }
  return fields;
}

function isoDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const remainder = Number((seconds % 60).toFixed(9));
  return "PT" + (hours ? hours + "H" : "") + (minutes ? minutes + "M" : "") +
    (remainder || (!hours && !minutes) ? remainder + "S" : "");
}

export function episodeFeedProperties(episode: ParsedEpisode, feed: FeedData, chapters: UnifiedChapter[]): SchemaFields {
  const fields: SchemaFields = {};
  if (episode.guid) fields.identifier = episode.guid;
  if (episode.title) fields.name = episode.title;
  if (httpUrl(episode.link)) fields.url = episode.link;
  if (episode.description) fields.description = episode.description;
  if (httpUrl(episode.itunesImage)) fields.image = episode.itunesImage;
  const published = episode.pubDate && Date.parse(episode.pubDate);
  if (typeof published === "number" && Number.isFinite(published)) {
    fields.datePublished = new Date(published).toISOString().replace(".000Z", "Z");
  }

  const number = episode.podcastEpisode?.number ?? episode.itunesEpisode;
  if (number !== undefined && Number.isFinite(number) && number >= 0) {
    fields.episodeNumber = Number.isInteger(number) ? number : String(number);
  }
  const duration = episode.itunesDuration;
  if (duration !== undefined && Number.isFinite(duration) && duration >= 0) fields.duration = isoDuration(duration);

  const series: SchemaFields = { "@type": "PodcastSeries", webFeed: feed.feedUrl };
  if (feed.title) series.name = feed.title;
  if (feed.siteUrl) series.url = feed.siteUrl;
  fields.partOfSeries = series;

  const seasonNumber = episode.podcastSeason?.number ?? episode.itunesSeason;
  if (seasonNumber !== undefined && Number.isInteger(seasonNumber) && seasonNumber >= 0) {
    const season: SchemaFields = { "@type": "PodcastSeason", seasonNumber };
    if (episode.podcastSeason?.name) season.name = episode.podcastSeason.name;
    fields.partOfSeason = season;
  }

  const transcripts = new Map<string, SchemaFields[]>();
  const captions: SchemaFields[] = [];
  for (const asset of episode.podcastTranscripts ?? []) {
    if (!httpUrl(asset.url)) continue;
    const language = asset.language || feed.language;
    const media: SchemaFields = { "@type": "MediaObject", contentUrl: asset.url, encodingFormat: asset.type };
    if (language) media.inLanguage = language;
    const key = language?.toLowerCase() ?? "";
    const isCaption = asset.rel?.toLowerCase() === "captions";
    const group = isCaption ? captions : transcripts.get(key) ?? [];
    if (!group.some(entry => entry.contentUrl === asset.url && entry.inLanguage === language)) group.push(media);
    if (!isCaption) transcripts.set(key, group);
  }

  const parts: SchemaFields[] = [];
  for (const encoding of transcripts.values()) {
    const transcript: SchemaFields = { "@type": "CreativeWork", name: "Transcript", encoding };
    if (encoding[0].inLanguage) transcript.inLanguage = encoding[0].inLanguage;
    parts.push(transcript);
  }

  const enclosure = episode.enclosure;
  if (enclosure && httpUrl(enclosure.url)) {
    const mime = enclosure.type?.toLowerCase() ?? "";
    const type = mime.startsWith("audio/") ? "AudioObject" : mime.startsWith("video/") ? "VideoObject" : "MediaObject";
    const media: SchemaFields = { "@type": type, contentUrl: enclosure.url };
    if (enclosure.type) media.encodingFormat = enclosure.type;
    if (enclosure.length !== undefined && enclosure.length > 0) media.contentSize = enclosure.length + " bytes";
    if (captions.length && type !== "MediaObject") media.caption = captions;
    fields.associatedMedia = media;
  }

  const ordered = chapters.filter(ch => (ch.source === "psc" || ch.source === "json") && Number.isFinite(ch.start) && ch.start >= 0 &&
    (duration === undefined || ch.start < duration)).sort((a, b) => a.start - b.start);
  for (const [index, chapter] of ordered.entries()) {
    const clip: SchemaFields = { "@type": "Clip", startOffset: chapter.start };
    if (chapter.title) clip.name = chapter.title;
    if (httpUrl(chapter.image)) clip.image = chapter.image;
    const end = ordered[index + 1]?.start ?? duration;
    if (end !== undefined && end > chapter.start) clip.endOffset = end;
    parts.push(clip);
  }
  if (parts.length) fields.hasPart = parts;
  return fields;
}
