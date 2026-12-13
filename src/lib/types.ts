import type { InspectedFeed } from "./feed-report";
import type { PodcastPerson } from "@podlink/parser/src/types/tags.js";

export type { PodcastPerson };

export interface SchemaEntity {
  "@context"?: string;
  "@type": string;
  "@id"?: string;
  [key: string]: unknown;
}

export interface FeedHint {
  url: string;
  title?: string;
  source: "link-alternate" | "json-ld";
}

export interface AudioHint {
  url: string;
  type?: string;
  source: "og-audio";
}

export interface ExtractionResult {
  url: string;
  allEntities: SchemaEntity[];
  podcastEntities: SchemaEntity[];
  rawJsonLd: string[];
  feedHints: FeedHint[];
  audioHints: AudioHint[];
}

export interface Recommendation {
  property: string;
  severity: "error" | "warning" | "info";
  message: string;
}

export interface AnalyzedEntity {
  type: string;
  original: SchemaEntity;
  recommended: SchemaEntity;
  score: number;
  recommendations: Recommendation[];
}

export interface PeopleCredits {
  people?: PodcastPerson[];
  author?: string;
}

export type SchemaFields = Record<string, unknown>;

export interface FeedEpisode extends PeopleCredits {
  identifiers: string[];
  properties?: SchemaFields;
}

export interface FeedData extends PeopleCredits {
  title?: string;
  description?: string;
  language?: string;
  image?: string;
  siteUrl?: string;
  podcastGuid?: string;
  genres?: string[];
  episodeCredits?: FeedEpisode[];
  feedUrl: string;
  episodeCount?: number;
  sameAs?: string[];
}

export interface SchemaAnalysis {
  url: string;
  entities: AnalyzedEntity[];
  overallScore: number;
  totalRecommendations: number;
  hasPodcastSchema: boolean;
  feedHints: FeedHint[];
  audioHints: AudioHint[];
  feedData?: FeedData;
}

export interface AnalyzeResponse {
  feed?: InspectedFeed;
  success: boolean;
  error?: string;
  errorCode?: "document_too_large";
  data?: SchemaAnalysis;
}
