import type { SchemaEntity } from "./types";

export const browserFeedLimitMiB = 64;
export type FeedCheck = "RSS 2.0" | "Apple Podcasts" | "Podcast Namespace" | "Website comparison";

export interface FeedFinding {
  group: FeedCheck;
  message: string;
  fix: string;
  context: string;
  line?: number;
  xml?: string;
  edit?: { kind: "suggestion" | "template" | "comparison"; xml: string };
  comparison?: { website: string; feed: string };
}

export interface FeedReport {
  url: string;
  websiteUrl?: string;
  title?: string;
  episodes: number;
  complete: boolean;
  extensions: number;
  total: number;
  findings: FeedFinding[];
}

export function unavailableFeed(url: string, message: string): FeedReport {
  return { url, episodes: 0, extensions: 0, complete: false, total: 1, findings: [{
    group: "RSS 2.0", context: "Feed", message,
    fix: "Check that this URL serves a publicly accessible podcast RSS feed, then inspect it again.",
  }] };
}
export interface BrowserFeedSource {
  kind: "browser";
  url: string;
  websiteUrl?: string;
  comparisonEntities?: SchemaEntity[];
}

export type InspectedFeed = FeedReport | BrowserFeedSource;
