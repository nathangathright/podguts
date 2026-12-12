import { showFeedProperties } from "./feed-schema.ts";
import { buildPersonCredits } from "./person-credits.ts";
import type { FeedData } from "./types";

export interface PropertySpec {
  required: boolean;
  description: string;
  format?: "url" | "url-array" | "iso-date" | "iso-duration" | "nested-type" | "integer" | "ordinal";
  nestedType?: string;
  exampleValue: unknown;
}

export interface SchemaTemplate {
  type: string;
  properties: Record<string, PropertySpec>;
}

export const templates: Record<string, SchemaTemplate> = {
  PodcastSeries: {
    type: "PodcastSeries",
    properties: {
      name: {
        required: true,
        description: "The name of the podcast",
        exampleValue: "My Podcast",
      },
      url: {
        required: true,
        description: "The canonical URL of the podcast page",
        format: "url",
        exampleValue: "https://example.com/podcast",
      },
      description: {
        required: true,
        description: "A description of the podcast",
        exampleValue: "A podcast about...",
      },
      webFeed: {
        required: true,
        description: "The RSS feed URL",
        format: "url",
        exampleValue: "https://example.com/feed.xml",
      },
      image: {
        required: false,
        description: "Cover art image URL or ImageObject",
        format: "url",
        exampleValue: "https://example.com/cover.jpg",
      },
      author: {
        required: false,
        description: "The author/host of the podcast",
        format: "nested-type",
        nestedType: "Person",
        exampleValue: { "@type": "Person", name: "Host Name" },
      },
      publisher: {
        required: false,
        description: "The publisher or network",
        format: "nested-type",
        nestedType: "Organization",
        exampleValue: { "@type": "Organization", name: "Publisher Name" },
      },
      inLanguage: {
        required: false,
        description: "Language of the podcast (BCP 47 code)",
        exampleValue: "en",
      },
      sameAs: {
        required: false,
        description: "Links to this podcast on other platforms (Apple Podcasts, Spotify, etc.)",
        format: "url-array",
        exampleValue: [
          "https://podcasts.apple.com/podcast/id123456789",
          "https://open.spotify.com/show/abc123",
        ],
      },
    },
  },

  PodcastEpisode: {
    type: "PodcastEpisode",
    properties: {
      name: {
        required: true,
        description: "The episode title",
        exampleValue: "Episode Title",
      },
      url: {
        required: true,
        description: "The episode page URL",
        format: "url",
        exampleValue: "https://example.com/episodes/1",
      },
      datePublished: {
        required: true,
        description: "Publication date in ISO 8601 format",
        format: "iso-date",
        exampleValue: "2025-01-15",
      },
      episodeNumber: {
        required: true,
        description: "The episode number",
        format: "ordinal",
        exampleValue: 1,
      },
      associatedMedia: {
        required: true,
        description: "The audio file (MediaObject)",
        format: "nested-type",
        nestedType: "MediaObject",
        exampleValue: {
          "@type": "MediaObject",
          contentUrl: "https://example.com/episode1.mp3",
        },
      },
      partOfSeries: {
        required: true,
        description: "Reference to the parent PodcastSeries",
        format: "nested-type",
        nestedType: "PodcastSeries",
        exampleValue: {
          "@type": "PodcastSeries",
          name: "My Podcast",
          url: "https://example.com/podcast",
        },
      },
      description: {
        required: false,
        description: "Episode description or show notes",
        exampleValue: "In this episode...",
      },
      duration: {
        required: false,
        description: "Episode duration in ISO 8601 format (e.g. PT30M)",
        format: "iso-duration",
        exampleValue: "PT30M",
      },
      image: {
        required: false,
        description: "Episode-specific artwork",
        format: "url",
        exampleValue: "https://example.com/ep1-cover.jpg",
      },
    },
  },

  PodcastSeason: {
    type: "PodcastSeason",
    properties: {
      seasonNumber: {
        required: true,
        description: "The season number",
        format: "ordinal",
        exampleValue: 1,
      },
      partOfSeries: {
        required: true,
        description: "Reference to the parent PodcastSeries",
        format: "nested-type",
        nestedType: "PodcastSeries",
        exampleValue: {
          "@type": "PodcastSeries",
          name: "My Podcast",
          url: "https://example.com/podcast",
        },
      },
      name: {
        required: false,
        description: "Name of the season",
        exampleValue: "Season 1",
      },
      url: {
        required: false,
        description: "URL for the season page",
        format: "url",
        exampleValue: "https://example.com/podcast/season-1",
      },
      numberOfEpisodes: {
        required: false,
        description: "Number of episodes in this season",
        format: "integer",
        exampleValue: 10,
      },
    },
  },
};

export function getStarterTemplate(feedData?: Partial<FeedData> & { url?: string }): object {
  const d = feedData;
  const credits = buildPersonCredits({}, d);
  if (d?.feedUrl) {
    return { "@context": "https://schema.org", "@type": "PodcastSeries", ...(d.url && { url: d.url }),
      ...showFeedProperties(d), ...credits };
  }
  return {
    "@context": "https://schema.org",
    "@type": "PodcastSeries",
    name: d?.title ?? "Your Podcast Name",
    url: d?.url ?? "https://yourpodcast.com",
    description: d?.description ?? "A description of your podcast",
    webFeed: d?.feedUrl ?? "https://yourpodcast.com/feed.xml",
    image: d?.image ?? "https://yourpodcast.com/cover.jpg",
    ...(!credits.author && !credits.contributor && { author: templates.PodcastSeries.properties.author.exampleValue }),
    ...credits,
    inLanguage: d?.language ?? "en",
    sameAs: d?.sameAs?.length
      ? d.sameAs
      : [
          "https://podcasts.apple.com/podcast/id123456789",
          "https://open.spotify.com/show/abc123",
        ],
  };
}
