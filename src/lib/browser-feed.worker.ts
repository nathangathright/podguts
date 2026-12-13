import { isEpisode } from "./episode-credits";
import { browserFeedLimitMiB, type BrowserFeedSource, type FeedReport } from "./feed-report";
import { DocumentTooLargeError, readDocument } from "./read-document";
import { validateFeed } from "./validate-feed";

export interface BrowserFeedRequest { source: BrowserFeedSource; file?: File }
export type BrowserFeedResult = { report: FeedReport } | { error: string };

const limit = browserFeedLimitMiB * 1024 * 1024;

self.onmessage = async ({ data: { source, file } }: MessageEvent<BrowserFeedRequest>) => {
  let result: BrowserFeedResult;
  try {
    if (file && file.size > limit) throw new DocumentTooLargeError(limit, source.url, true);
    let response: Response;
    if (file) {
      response = new Response(file);
    } else {
      try {
        response = await fetch(source.url, {
          credentials: "omit", referrerPolicy: "no-referrer", redirect: "error", signal: AbortSignal.timeout(90_000),
        });
      } catch {
        throw new Error("Your browser couldn’t download this feed.");
      }
    }
    const doc = await readDocument(response, source.url, limit, true);
    const allEntities = source.comparisonEntities ?? [];
    const website = source.websiteUrl ? { url: source.websiteUrl, allEntities, podcastEntities: allEntities.filter(isEpisode) } : undefined;
    result = { report: validateFeed(doc.text, doc.url, website) };
  } catch (error) {
    result = { error: error instanceof Error ? error.message : "Couldn’t read the feed on this device." };
  }
  self.postMessage(result);
};
