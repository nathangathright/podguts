import type { APIRoute } from "astro";
import type { AnalyzeResponse } from "../../lib/types";
import { validateUrl } from "../../lib/url-validator";
import { extractSchemas } from "../../lib/schema-extractor";
import { analyzeSchemas } from "../../lib/recommendation-engine";
import { fetchDocument } from "../../lib/inspection-document";
import { DocumentTooLargeError, isFeedDocument } from "../../lib/read-document";
import { validateFeed } from "../../lib/validate-feed";
import { inspectDiscoveredFeed } from "../../lib/feed-fetcher";

export const POST: APIRoute = async ({ request }) => {
  const json = (err: string, status = 400, errorCode?: AnalyzeResponse["errorCode"]) =>
    new Response(JSON.stringify({ success: false, error: err, errorCode } satisfies AnalyzeResponse), {
      status,
      headers: { "Content-Type": "application/json" },
    });

  let body: { url?: string; browserFeeds?: boolean };
  try {
    body = await request.json();
  } catch {
    return json("Invalid JSON body.");
  }

  if (!body?.url || typeof body.url !== "string") {
    return json("Missing required field: url");
  }

  const validation = validateUrl(body.url);
  if (!validation.valid) {
    return json(validation.error);
  }

  try {
    const doc = await fetchDocument(validation.url, request.signal);
    if (isFeedDocument(doc)) {
      return Response.json({ success: true, feed: validateFeed(doc.text, doc.url) } satisfies AnalyzeResponse);
    }
    const extraction = await extractSchemas(doc.url, doc.text);
    const { data, report } = await inspectDiscoveredFeed(extraction, request.signal, body.browserFeeds === true);
    const analysis = analyzeSchemas(extraction, data);

    const response: AnalyzeResponse = { success: true, data: analysis, feed: report };
    return new Response(JSON.stringify(response), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (e) {
    if (e instanceof DocumentTooLargeError && e.isFeed && body.browserFeeds === true) {
      return Response.json({ success: true, feed: { kind: "browser", url: e.url } } satisfies AnalyzeResponse);
    }
    const message = e instanceof Error ? e.message : "An unexpected error occurred.";
    return json(message, 502, e instanceof DocumentTooLargeError ? "document_too_large" : undefined);
  }
};
