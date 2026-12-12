# Pod Guts

Paste a podcast page URL to compare its Schema.org markup with metadata from its RSS feed. Open multiple pages in tabs or share a link to an inspection. [Open Pod Guts](https://podguts.com/)

## Run locally

Use the Node.js version in `.nvmrc`. Installing dependencies requires SSH access to the private `TeamPodlink/parser` repository. The parser is pinned to the revision used by Pod Guts.

```sh
npm ci
npm run dev
```

Run `npm test` for the schema comparison tests. To build and preview the Cloudflare Worker locally, run `npm run build` followed by `npm run preview`.

The desktop and portrait ASCII animation assets are included. To render them again, see the [Blender scene and rendering instructions](art/folds/README.md).
