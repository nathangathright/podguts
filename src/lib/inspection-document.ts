import { safeFetch } from "@podlink/parser/src/util/safe-fetch.js";
import { readDocument } from "./read-document";

const workerLimit = 16 * 1024 * 1024;

export async function fetchDocument(url: string, signal?: AbortSignal, expectFeed = false) {
  const deadline = AbortSignal.timeout(20_000);
  const response = await safeFetch(url, {
    signal: signal ? AbortSignal.any([deadline, signal]) : deadline,
    headers: { "User-Agent": "PodGuts/1.0", Accept: expectFeed ? "application/rss+xml, application/atom+xml, application/xml, */*;q=0.5" : "text/html, application/rss+xml, application/xml, */*;q=0.5" },
  });
  return readDocument(response, url, workerLimit, expectFeed);
}
