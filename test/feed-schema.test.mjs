import assert from "node:assert/strict";
import test from "node:test";
import { episodeFeedProperties } from "../src/lib/feed-schema.ts";
import { analyzeSchemas } from "../src/lib/recommendation-engine.ts";
import { getStarterTemplate } from "../src/lib/schema-templates.ts";

const feed = {
  title: "Sample show", feedUrl: "https://example.org/feed", siteUrl: "https://example.org/show",
  podcastGuid: "9a1acca3-3dca-5dbc-9bcd-a01ba68dd799", genres: ["Education", "How To"], language: "en",
};
const url = "https://example.org/episode";
const mediaUrl = "https://example.org/audio.mp3";
const item = {
  guid: "item-1", link: url, podcastEpisode: { number: 100.5 }, podcastSeason: { number: 2, name: "Origins" },
  itunesDuration: 726, pubDate: "Fri, 11 Dec 2026 13:00:00 GMT", enclosure: { url: mediaUrl, type: "audio/mpeg", length: 250 },
  podcastTranscripts: [
    { url: url + ".html", type: "text/html" }, { url: url + ".json", type: "application/json" },
    { url: url + ".html", type: "text/html" }, { url: url + ".fr", type: "text/plain", language: "fr" },
    { url: url + ".vtt", type: "text/vtt", rel: "captions" },
  ],
};
const chapters = [{ title: "First", start: 0, source: "json" }, { title: "Second", start: 87.5, source: "json" }];
const properties = episodeFeedProperties(item, feed, chapters);
const record = { identifiers: [item.guid, mediaUrl, url], properties };

function analyze(entity, records = [record], graph = []) {
  const page = { url: "https://example.org/page", allEntities: [entity, ...graph], podcastEntities: [entity],
    feedHints: [], audioHints: [] };
  return analyzeSchemas(page, { ...feed, episodeCredits: records }).entities[0];
}

test("series and starter share feed facts, preserve published genre order and keep series identities separate", () => {
  const entity = { "@type": "PodcastSeries", "@id": "#show", identifier: "local-id",
    genre: [{ "@type": "DefinedTerm", name: "How To" }, "Education"] };
  const result = analyze(entity).recommended;
  assert.deepEqual(result.genre, entity.genre);
  assert.deepEqual(result.identifier, ["local-id", getStarterTemplate(feed).identifier]);
  assert.equal(result["@id"], "#show");
  assert.deepEqual(analyze(result).recommended, result);
  assert.equal(analyze({ ...entity, webFeed: "https://example.org/other" }).recommended.identifier, "local-id");
  assert.equal(result.author, undefined);
});

test("episode metadata, distinct transcript languages, explicit captions and fractional chapter boundaries", () => {
  const { recommended: result, recommendations } = analyze({ "@type": "PodcastEpisode", identifier: item.guid });
  assert.equal(result.episodeNumber, "100.5");
  assert.equal(result.duration, "PT12M6S");
  assert.equal(result.datePublished, "2026-12-11T13:00:00Z");
  assert.equal(result.partOfSeason.name, "Origins");
  assert.equal(result.partOfSeason.partOfSeries.webFeed, feed.feedUrl);
  assert.equal(result.associatedMedia["@type"], "AudioObject");
  assert.equal(result.associatedMedia.contentSize, "250 bytes");
  assert.equal(result.associatedMedia.caption[0].contentUrl, url + ".vtt");
  assert.deepEqual(result.hasPart.map(part => part.encoding?.length ?? part.startOffset), [2, 1, 0, 87.5]);
  assert.deepEqual(result.hasPart.slice(2).map(part => part.endOffset), [87.5, 726]);
  assert.equal(result.hasPart[1].inLanguage, "fr");
  assert.equal(result.image, undefined);
  assert.equal(result.genre, undefined);
  assert.ok(recommendations.some(r => r.property === "hasPart"));
  const again = analyze(result);
  assert.deepEqual(again.recommended, result);
  assert.ok(!again.recommendations.some(r => r.property === "episodeNumber"));
});

test("unique enclosure references match the right episode and enrich existing media, series, season and chapter nodes", () => {
  const series = { "@id": "#series", "@type": "PodcastSeries", webFeed: feed.feedUrl };
  const season = { "@id": "#season", "@type": "PodcastSeason", seasonNumber: "2", partOfSeries: { "@id": "#series" } };
  const audio = { "@id": "#audio", "@type": "AudioObject", contentUrl: mediaUrl };
  const page = { "@type": "PodcastEpisode", audio: { "@id": "#audio" }, episodeNumber: 101,
    hasPart: { "@type": "Clip", name: "Published chapter name", startOffset: 0 } };
  const { recommended: result, recommendations } = analyze(page, [record], [series, season, audio]);
  assert.equal(result.identifier, item.guid);
  assert.equal(result.associatedMedia, undefined);
  assert.equal(result.audio["@id"], "#audio");
  assert.equal(result.audio.contentSize, "250 bytes");
  assert.deepEqual(result.partOfSeries, { "@id": "#series" });
  assert.deepEqual(result.partOfSeason, { "@id": "#season", name: "Origins" });
  assert.equal(result.hasPart.filter(p => p.startOffset === 0).length, 1);
  assert.equal(result.hasPart[0].name, "Published chapter name");
  assert.equal(result.episodeNumber, 101);
  assert.ok(recommendations.some(r => r.property === "episodeNumber" && r.message.includes("100.5")));
  assert.equal(page.audio.caption, undefined);
});

test("ambiguous episode matches and failed chapter lookups leave independent data intact", () => {
  const entity = { "@type": "PodcastEpisode", identifier: item.guid };
  assert.equal(analyze(entity, [record, record]).recommended.hasPart, undefined);
  const fields = episodeFeedProperties({ ...item, itunesDuration: 3600, podcastTranscripts: [] }, feed, []);
  assert.equal(fields.duration, "PT1H");
  assert.equal(fields.hasPart, undefined);
  assert.equal(fields.episodeNumber, "100.5");
});
