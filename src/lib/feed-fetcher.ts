import { parseFeed } from "@podlink/parser/src/parser/index.js";
import { fetchFeed } from "@podlink/parser/src/fetch/index.js";
import { fetchDocument } from "./inspection-document";
import { DocumentTooLargeError } from "./read-document";
import { validateFeed } from "./validate-feed";
import { unavailableFeed, type InspectedFeed } from "./feed-report";
import { generatePlatformLinks } from "@podlink/parser/src/links/index.js";
import { getConsolidatedChapters } from "@podlink/parser/src/chapters/index.js";
import { episodeIdentifiers, episodeKeys, isEpisode, matchEpisode } from "./episode-credits";
import { episodeFeedProperties } from "./feed-schema";
import type { ExtractionResult, FeedData } from "./types";

/** Select the same feed for validation and website recommendations. */
export async function inspectDiscoveredFeed(extraction: ExtractionResult, signal?: AbortSignal, browserFeeds = false) {
  let fallback: { report?: InspectedFeed; data?: FeedData } = {};
  const seen = new Set<string>();
  for (const hint of [...extraction.feedHints].sort((a, b) => Number(b.source === "json-ld") - Number(a.source === "json-ld"))) {
    const url = URL.parse(hint.url, extraction.url);
    if (!url || !["http:", "https:"].includes(url.protocol) || seen.has(url.href)) continue;
    seen.add(url.href);
    try {
      const doc = await fetchDocument(url.href, signal, true);
      const report = validateFeed(doc.text, doc.url, extraction);
      let data: FeedData | undefined;
      try {
        data = await enrichWebsite(extraction, new Response(doc.text).body!, url.href);
      } catch {
        // Strict XML diagnostics remain useful even if metadata extraction fails.
      }
      if (report.complete) return { report, data };
      if (!fallback.report || (!fallback.data && data)) fallback = { report, data };
    } catch (error) {
      signal?.throwIfAborted();
      let report: InspectedFeed = unavailableFeed(url.href, error instanceof Error ? error.message : "Feed could not be read.");
      if (error instanceof DocumentTooLargeError) {
        if (browserFeeds && error.isFeed) {
          report = { kind: "browser", url: error.url, websiteUrl: extraction.url,
            comparisonEntities: extraction.podcastEntities.some(isEpisode) ? extraction.allEntities : undefined };
        } else {
          report.findings[0].fix = "Open this feed in Pod Guts to validate it on your device.";
        }
        // The website diff can still use the existing streaming metadata parser.
        try {
          const feed = await fetchFeed(url.href, { signal });
          if (!feed.notModified) return { report, data: await enrichWebsite(extraction, feed.stream, url.href) };
        } catch {
          signal?.throwIfAborted();
        }
      }
      if (!fallback.report || ("kind" in report && !fallback.data && !("kind" in fallback.report))) fallback = { report };
    }
  }
  return fallback;
}

async function enrichWebsite(extraction: ExtractionResult, stream: ReadableStream<Uint8Array>, feedUrl: string): Promise<FeedData> {
  const episodes = extraction.podcastEntities.filter(isEpisode);
  const pageUrl = episodes.length === 1 ? extraction.url : undefined;
  const episodeIds = episodes.map(episode => episodeIdentifiers(episode, pageUrl, extraction.allEntities));
  const wanted = new Set(episodeIds.flat());
  const parsed = await parseFeed(stream, {
    episodePagination: { offset: 0, limit: wanted.size ? Infinity : 0 },
  });

  const platformLinks = generatePlatformLinks({
    feedUrl,
    podcastGuid: parsed.feed.podcastGuid ?? undefined,
    title: parsed.feed.title ?? undefined,
  });

  // Only include canonical profile URLs — not subscribe deeplinks,
  // feed URLs, or search fallbacks
  const SAME_AS_PLATFORMS = new Set([
    "apple-podcasts",
    "spotify",
    "youtube",
    "youtube-music",
    "amazon-music",
    "podverse",
    "podcast-index",
    "fountain",
    "player-fm",
    "goodpods",
    "podchaser",
  ]);

  const sameAs = platformLinks
    .filter((l) => {
      if (!l.url || !SAME_AS_PLATFORMS.has(l.platform)) return false;
      // Exclude subscribe/action deeplinks — sameAs should be profile pages
      if (/subscribe|addrssfeed|library/i.test(l.url)) return false;
      return true;
    })
    .map((l) => l.url!);

  const feed: FeedData = {
    feedUrl,
    siteUrl: parsed.feed.link,
    podcastGuid: parsed.feed.podcastGuid,
    genres: [...new Set((parsed.feed.itunesCategories ?? []).flatMap(category =>
      [category.text, ...(category.subcategories ?? [])].map(label => label.trim()).filter(Boolean)))],
    title: parsed.feed.title ?? undefined,
    description: parsed.feed.description ?? undefined,
    language: parsed.feed.language ?? undefined,
    image: parsed.feed.itunesImage ?? parsed.feed.image?.url ?? undefined,
    author: parsed.feed.itunesAuthor,
    people: parsed.feed.podcastPersons,
    episodeCount: parsed.totalEpisodes,
    sameAs,
  };
  if (wanted.size) {
    const candidates = parsed.episodes.flatMap(episode => {
      const identifiers = episodeKeys([episode.guid, episode.podcastGuid, episode.link, episode.enclosure?.url]);
      return identifiers.some(id => wanted.has(id)) ? [{ episode, identifiers }] : [];
    });
    const uniqueMatches = new Set(episodeIds.map(ids => matchEpisode(candidates, ids)));
    feed.episodeCredits = await Promise.all(candidates.map(async candidate => {
      const { episode, identifiers } = candidate;
      const credits = { identifiers, people: episode.podcastPersons, author: episode.itunesAuthor || episode.author };
      if (!uniqueMatches.has(candidate)) return credits;
      const chapters = episode.podcastChapters?.url || episode.podloveChapters?.chapters.length
        ? await getConsolidatedChapters(episode) : [];
      return { ...credits, properties: episodeFeedProperties(episode, feed, chapters) };
    }));
  }
  return feed;
}
