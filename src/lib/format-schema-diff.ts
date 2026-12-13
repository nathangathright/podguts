import type { InspectedFeed } from "./feed-report";
import { getStarterTemplate } from "./schema-templates.ts";
import type { AnalyzeResponse, SchemaAnalysis, SchemaEntity } from "./types";

export interface WebsiteDiff { oldContent: string; newContent: string; newTitle?: string }

export type InspectionResult =
  | { error: string; errorCode?: AnalyzeResponse["errorCode"] }
  | { website?: WebsiteDiff; feed?: InspectedFeed };

export function formatSchemaForDiff(entity: SchemaEntity): string {
  return JSON.stringify(entity, (_key, value) => {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      return value;
    }

    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]));
  }, 2);
}

export function createSchemaDiff(analysis: SchemaAnalysis): WebsiteDiff {
  if (!analysis.hasPodcastSchema) {
    const template = getStarterTemplate({ ...analysis.feedData, url: analysis.url });
    return {
      oldContent: "// No podcast schema found on this page.",
      newContent: JSON.stringify(template, null, 2),
      newTitle: "Starter Template",
    };
  }

  return {
    oldContent: analysis.entities.map((entity) => formatSchemaForDiff(entity.original)).join("\n\n"),
    newContent: analysis.entities.map((entity) => formatSchemaForDiff(entity.recommended)).join("\n\n"),
  };
}
