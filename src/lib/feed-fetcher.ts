import { parseFeed } from "@podlink/parser/src/parser/index.js";
import { fetchFeed } from "@podlink/parser/src/fetch/index.js";
import { generatePlatformLinks } from "@podlink/parser/src/links/index.js";
import { getConsolidatedChapters } from "@podlink/parser/src/chapters/index.js";
import { episodeIdentifiers, episodeKeys, isEpisode, matchEpisode } from "./episode-credits";
import { episodeFeedProperties } from "./feed-schema";
import type { ExtractionResult, FeedData } from "./types";

/**
 * Given a list of feed hints, try to fetch and parse the first valid one.
 * Returns enriched feed metadata or undefined if none work.
 */
export async function fetchFeedData(extraction: ExtractionResult): Promise<FeedData | undefined> {
  const hints = extraction.feedHints;
  if (hints.length === 0) return undefined;

  const episodes = extraction.podcastEntities.filter(isEpisode);
  const pageUrl = episodes.length === 1 ? extraction.url : undefined;
  const episodeIds = episodes.map(episode => episodeIdentifiers(episode, pageUrl, extraction.allEntities));
  const wanted = new Set(episodeIds.flat());
  // Deduplicate and try each hint
  const seen = new Set<string>();
  for (const hint of [...hints].sort((a, b) => Number(b.source === "json-ld") - Number(a.source === "json-ld"))) {
    const normalized = hint.url.trim();
    if (seen.has(normalized)) continue;
    seen.add(normalized);

    try {
      const result = await fetchFeed(normalized);
      if (result.notModified) continue;

      const parsed = await parseFeed(result.stream, {
        episodePagination: { offset: 0, limit: wanted.size ? Infinity : 0 },
      });

      const platformLinks = generatePlatformLinks({
        feedUrl: normalized,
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
        feedUrl: normalized,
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
    } catch {
      // Try next hint
    }
  }

  return undefined;
}
