import type { APIRoute } from "astro";
import type { AnalyzeResponse } from "../../lib/types";
import { validateUrl } from "../../lib/url-validator";
import { extractSchemas } from "../../lib/schema-extractor";
import { analyzeSchemas } from "../../lib/recommendation-engine";
import { fetchFeedData } from "../../lib/feed-fetcher";

export const POST: APIRoute = async ({ request }) => {
  const json = (err: string, status = 400) =>
    new Response(JSON.stringify({ success: false, error: err } satisfies AnalyzeResponse), {
      status,
      headers: { "Content-Type": "application/json" },
    });

  let body: { url?: string };
  try {
    body = await request.json();
  } catch {
    return json("Invalid JSON body.");
  }

  if (!body.url || typeof body.url !== "string") {
    return json("Missing required field: url");
  }

  const validation = validateUrl(body.url);
  if (!validation.valid) {
    return json(validation.error);
  }

  try {
    const extraction = await extractSchemas(validation.url);
    const feedData = await fetchFeedData(extraction);
    const analysis = analyzeSchemas(extraction, feedData);

    const response: AnalyzeResponse = { success: true, data: analysis };
    return new Response(JSON.stringify(response), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "An unexpected error occurred.";
    return json(message, 502);
  }
};
