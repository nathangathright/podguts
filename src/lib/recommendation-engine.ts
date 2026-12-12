import type { SchemaEntity, AnalyzedEntity, Recommendation, SchemaAnalysis, ExtractionResult, FeedData, PeopleCredits } from "./types";
import { templates, type PropertySpec } from "./schema-templates.ts";
import { buildPersonCredits } from "./person-credits.ts";
import { creditsForEpisode, episodeIdentifiers, isEpisode, matchEpisode } from "./episode-credits.ts";

import { showFeedProperties, webFeedUrls } from "./feed-schema.ts";
import { feedAdditions } from "./merge-feed-properties.ts";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;
const ISO_DURATION_RE = /^P(\d+Y)?(\d+M)?(\d+D)?(T(\d+H)?(\d+M)?(\d+(\.\d+)?S)?)?$/;
const URL_RE = /^https?:\/\/.+/;

function validateFormat(value: unknown, spec: PropertySpec): string | null {
  if (value == null) return null;

  switch (spec.format) {
    case "url":
      if (typeof value === "string" && !URL_RE.test(value)) {
        return `Should be a full URL (got "${value}")`;
      }
      break;
    case "iso-date":
      if (typeof value === "string" && !ISO_DATE_RE.test(value)) {
        return `Should be ISO 8601 date format like "2025-01-15" (got "${value}")`;
      }
      break;
    case "iso-duration":
      if (typeof value === "string" && !ISO_DURATION_RE.test(value)) {
        return `Should be ISO 8601 duration like "PT30M" (got "${value}")`;
      }
      break;
    case "nested-type":
      if (Array.isArray(value)) {
        return value.map((item) => validateFormat(item, spec)).find((error) => error !== null) ?? null;
      }
      if (typeof value === "object" && value !== null) {
        const obj = value as Record<string, unknown>;
        if (!obj["@type"] && !obj["@id"] && spec.nestedType) {
          return `Should include "@type": "${spec.nestedType}"`;
        }
      } else if (typeof value === "string") {
        return `Should be an object with "@type": "${spec.nestedType}" instead of a plain string`;
      }
      break;
    case "url-array":
      if (!Array.isArray(value)) {
        return `Should be an array of URLs`;
      }
      for (const item of value) {
        if (typeof item !== "string" || !URL_RE.test(item)) {
          return `Each entry should be a full URL (got ${JSON.stringify(item)})`;
        }
      }
      break;
    case "ordinal":
      if (typeof value === "string" && value.trim()) break;
      if (!Number.isInteger(value)) return "Use an integer or a nonempty text label.";
      break;
    case "integer":
      if (typeof value !== "number" || !Number.isInteger(value)) {
        return `Should be an integer number (got ${JSON.stringify(value)})`;
      }
      break;
  }

  return null;
}

function analyzeEntity(entity: SchemaEntity, graph: SchemaEntity[], feedData?: FeedData, episodePage?: string): AnalyzedEntity {
  const types = [entity["@type"]].flat();
  const type = types.find((candidate) => Object.hasOwn(templates, candidate)) ?? types[0];
  const template = templates[type];

  if (!template) {
    return {
      type,
      original: entity,
      recommended: { ...entity },
      score: 50,
      recommendations: [
        {
          property: "@type",
          severity: "info",
          message: `No template defined for type "${type}". Consider using PodcastSeries, PodcastEpisode, or PodcastSeason.`,
        },
      ],
    };
  }

  const recommendations: Recommendation[] = [];
  let source: PeopleCredits | undefined;
  const seriesCount = graph.filter(entry => [entry["@type"]].flat().includes("PodcastSeries")).length;
  const feedUrls = webFeedUrls(entity.webFeed);
  const seriesMatches = feedData && type === "PodcastSeries" && (
    feedUrls.includes(feedData.feedUrl) || (!entity.webFeed && (seriesCount <= 1 || (feedData.siteUrl && entity.url === feedData.siteUrl)))
  );
  const episode = feedData && type === "PodcastEpisode"
    ? matchEpisode(feedData.episodeCredits ?? [], episodeIdentifiers(entity, episodePage, graph)) : undefined;
  if (seriesMatches) source = feedData;
  if (episode && feedData) source = creditsForEpisode(feedData, episode);
  const facts = seriesMatches ? showFeedProperties(feedData) : { ...episode?.properties };
  const additions = feedAdditions(entity, facts, graph);
  const credits = buildPersonCredits(entity, source, graph);
  const recommended: SchemaEntity = {
    "@context": "https://schema.org",
    "@type": entity["@type"],
  };

  let requiredTotal = 0;
  let requiredPresent = 0;
  let recommendedTotal = 0;
  let recommendedPresent = 0;

  for (const [prop, spec] of Object.entries(template.properties)) {
    // An existing encoding can already identify the enclosure under another Schema.org property.
    const equivalentMedia = prop === "associatedMedia" && facts.associatedMedia && !additions.associatedMedia &&
      !entity.associatedMedia && (entity.encoding || entity.audio || entity.video);
    const value = equivalentMedia || entity[prop];
    const hasValue = Array.isArray(value) ? value.length > 0 : value != null && value !== "";

    const suggestion = additions[prop] ?? (seriesMatches || episode ? undefined : spec.exampleValue);

    if (spec.required) {
      requiredTotal++;
      if (hasValue) {
        requiredPresent++;
        if (!equivalentMedia) recommended[prop] = value;

        const formatError = validateFormat(value, spec);
        if (formatError) {
          recommendations.push({
            property: prop,
            severity: "warning",
            message: `${spec.description}: ${formatError}`,
          });
        }
      } else {
        recommendations.push({
          property: prop,
          severity: "error",
          message: `Missing required property "${prop}": ${spec.description}`,
        });
        if (suggestion !== undefined) recommended[prop] = suggestion;
      }
    } else {
      recommendedTotal++;
      if (hasValue) {
        recommendedPresent++;
        if (!equivalentMedia) recommended[prop] = value;

        const formatError = validateFormat(value, spec);
        if (formatError) {
          recommendations.push({
            property: prop,
            severity: "info",
            message: `${spec.description}: ${formatError}`,
          });
        }
      } else {
        recommendations.push({
          property: prop,
          severity: "info",
          message: `Consider adding "${prop}": ${spec.description}`,
        });
        if (suggestion !== undefined && (prop !== "author" || credits.author || !credits.contributor)) {
          recommended[prop] = suggestion;
        }
      }
    }
  }

  // Preserve any extra properties from original
  for (const [key, val] of Object.entries(entity)) {
    if (!(key in recommended)) {
      recommended[key] = val;
    }
  }

  for (const prop of Object.keys(additions)) {
    if (!recommendations.some(item => item.property === prop)) {
      recommendations.push({ property: prop, severity: "info", message: `The RSS feed supplies additional data for "${prop}".` });
    }
  }
  if (episode && entity.episodeNumber != null && facts.episodeNumber != null &&
      String(entity.episodeNumber) !== String(facts.episodeNumber)) {
    recommendations.push({ property: "episodeNumber", severity: "warning",
      message: `The page lists episode ${entity.episodeNumber} and the matched feed item lists ${facts.episodeNumber}.` });
  }
  Object.assign(recommended, additions, credits);

  const requiredScore = requiredTotal > 0 ? (requiredPresent / requiredTotal) * 70 : 70;
  const recommendedScore = recommendedTotal > 0 ? (recommendedPresent / recommendedTotal) * 30 : 30;
  const score = Math.round(requiredScore + recommendedScore);

  return { type, original: entity, recommended, score, recommendations };
}

export function analyzeSchemas(extraction: ExtractionResult, feedData?: FeedData): SchemaAnalysis {
  const episodePage = extraction.podcastEntities.filter(isEpisode).length === 1 ? extraction.url : undefined;
  const entities = extraction.podcastEntities.map((e) => analyzeEntity(e, extraction.allEntities, feedData, episodePage));

  const overallScore =
    entities.length > 0
      ? Math.round(entities.reduce((sum, e) => sum + e.score, 0) / entities.length)
      : 0;

  const totalRecommendations = entities.reduce((sum, e) => sum + e.recommendations.length, 0);

  return {
    url: extraction.url,
    entities,
    overallScore,
    totalRecommendations,
    hasPodcastSchema: extraction.podcastEntities.length > 0,
    feedHints: extraction.feedHints,
    audioHints: extraction.audioHints,
    feedData,
  };
}
