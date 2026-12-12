import type { SchemaEntity, ExtractionResult, FeedHint, AudioHint } from "./types";
import { webFeedUrls } from "./feed-schema.ts";

const PODCAST_TYPES = new Set(["PodcastSeries", "PodcastEpisode", "PodcastSeason"]);

function isPodcastType(type: unknown): boolean {
  if (typeof type === "string") return PODCAST_TYPES.has(type);
  if (Array.isArray(type)) return type.some((t) => PODCAST_TYPES.has(t));
  return false;
}

function flattenEntities(data: unknown): SchemaEntity[] {
  if (!data || typeof data !== "object") return [];

  if (Array.isArray(data)) {
    return data.flatMap(flattenEntities);
  }

  const obj = data as Record<string, unknown>;

  // Handle @graph pattern
  if (Array.isArray(obj["@graph"])) {
    return obj["@graph"].flatMap(flattenEntities);
  }

  if (typeof obj["@type"] === "string" || Array.isArray(obj["@type"])) {
    return [obj as SchemaEntity];
  }

  return [];
}

const RSS_TYPES = new Set([
  "application/rss+xml",
  "application/atom+xml",
  "application/xml",
  "text/xml",
]);

export async function extractSchemas(url: string): Promise<ExtractionResult> {
  const response = await fetch(url, {
    headers: {
      "User-Agent": "PodGuts/1.0",
      Accept: "text/html",
    },
    redirect: "follow",
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch URL: ${response.status} ${response.statusText}`);
  }

  const rawJsonLd: string[] = [];
  const feedHints: FeedHint[] = [];
  const audioHints: AudioHint[] = [];
  let currentText = "";
  let insideJsonLd = false;

  const rewriter = new HTMLRewriter()
    .on('script[type="application/ld+json"]', {
      element() {
        insideJsonLd = true;
        currentText = "";
      },
      text(text) {
        if (insideJsonLd) {
          currentText += text.text;
          if (text.lastInTextNode) {
            rawJsonLd.push(currentText);
            currentText = "";
            insideJsonLd = false;
          }
        }
      },
    })
    .on("link[rel]", {
      element(el) {
        const rel = el.getAttribute("rel") ?? "";
        const type = el.getAttribute("type") ?? "";
        const href = el.getAttribute("href");

        if (!href) return;

        // Match <link rel="alternate" type="application/rss+xml" ...>
        const isAlternate = rel.split(/\s+/).includes("alternate");
        if (isAlternate && RSS_TYPES.has(type)) {
          feedHints.push({
            url: href,
            title: el.getAttribute("title") ?? undefined,
            source: "link-alternate",
          });
        }
      },
    })
    .on('meta[property="og:audio"]', {
      element(el) {
        const content = el.getAttribute("content");
        if (content) {
          audioHints.push({ url: content, source: "og-audio" });
        }
      },
    })
    .on('meta[property="og:audio:type"]', {
      element(el) {
        const content = el.getAttribute("content");
        if (content && audioHints.length > 0) {
          // Attach type to the most recent audio hint
          audioHints[audioHints.length - 1].type = content;
        }
      },
    });

  // Consume the response through HTMLRewriter
  const rewritten = rewriter.transform(response);
  await rewritten.text();

  const allEntities: SchemaEntity[] = [];
  for (const raw of rawJsonLd) {
    try {
      const parsed = JSON.parse(raw);
      allEntities.push(...flattenEntities(parsed));
    } catch {
      // Skip malformed JSON-LD
    }
  }

  const podcastEntities = allEntities.filter((e) => isPodcastType(e["@type"]));

  // Extract feed URLs from JSON-LD webFeed properties
  for (const entity of podcastEntities) {
    for (const series of [entity, ...[entity.partOfSeries].flat()]) {
      if (!series || typeof series !== "object" || !("webFeed" in series)) continue;
      for (const url of webFeedUrls(series.webFeed)) {
        const existing = feedHints.find(hint => hint.url === url);
        if (existing) existing.source = "json-ld";
        else feedHints.push({ url, title: "name" in series && typeof series.name === "string" ? series.name : undefined,
          source: "json-ld" });
      }
    }
  }

  return { url, allEntities, podcastEntities, rawJsonLd, feedHints, audioHints };
}
