# Pod Guts

Paste a podcast feed URL to check RSS structure, Apple Podcasts metadata, and Podcast Namespace transcripts, chapters, and people. Paste a website URL to inspect its Schema.org markup and open the report for its discovered feed. Findings show the source XML and a suggested fix. [Open Pod Guts](https://podguts.com/)

Pod Guts uses the XML reader from `@podlink/parser` to locate findings in the published feed without downloading media files. The Cloudflare Worker inspects up to 16 MiB. For larger feeds, the browser downloads the XML directly from the publisher and validates up to 64 MiB on-device. You can also drop saved feed files anywhere on the page. Each file opens in its own tab and stays on your device. Returning to a saved file tab after a refresh lets you choose the file again.

## Run locally

Use the Node.js version in `.nvmrc`. Installing dependencies requires SSH access to the private `TeamPodlink/parser` repository. The parser is pinned to the revision used by Pod Guts.

```sh
npm ci
npm run dev
```

Run `npm test` for the schema comparison and feed validation tests. To build and preview the Cloudflare Worker locally, run `npm run build` followed by `npm run preview`.

The desktop and portrait ASCII animation assets are included. To render them again, see the [Blender scene and rendering instructions](art/folds/README.md).
