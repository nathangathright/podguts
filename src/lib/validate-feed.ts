import { createSaxParser, NAMESPACE_MAP } from "@podlink/parser/src/parser/sax.ts";
import { extractFeedTag } from "@podlink/parser/src/parser/feed.ts";
import type { NodeBuilder } from "@podlink/parser/src/parser/node-builder.js";
import type { ParsedFeed } from "@podlink/parser/src/types/feed.js";
import { episodeIdentifiers, episodeKeys, isEpisode, matchEpisode } from "./episode-credits.ts";
import type { ExtractionResult, SchemaEntity } from "./types";
import type { FeedCheck, FeedFinding, FeedReport } from "./feed-report";
import { validateUrl } from "./url-validator.ts";

const itunesDeclaration = 'xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"';
const findingsPerGroup = 40;

interface Element {
  tag: Parameters<NodeBuilder["openTag"]>[0];
  line: number;
  start: number;
  openEnd: number;
  end: number;
  text: string;
}
interface Item {
  source: Element;
  fields: Element[];
  context: string;
}
const named = (el: Element, local: string, namespace = "") =>
  el.tag.local === local && (namespace ? NAMESPACE_MAP[el.tag.uri] === namespace : !el.tag.uri);
const attr = (el: Element, key: string) => el.tag.attributes[key]?.value.trim() ?? "";
const httpUrl = (value: string) => /^https?:$/.test(URL.parse(value)?.protocol ?? "");

// Edits describe one finding. Values in square brackets must come from the publisher.
type XmlEdit = { attribute: string; value: string } | { child: string } | { text: string };

function editExcerpt(source: string, el: Element, edit: XmlEdit, compare: boolean): FeedFinding["edit"] {
  const opening = source.slice(0, el.openEnd - el.start);
  const remainder = source.slice(opening.length);
  let updated: string;
  let value: string;
  if ("attribute" in edit) {
    value = edit.value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
    // Match whole attributes so attribute-like text inside another value stays intact.
    const attributes = opening.matchAll(/(\s+)([^\s=/>]+)(\s*=\s*)(["'])(.*?)\4/gs);
    const existing = Array.from(attributes).find(match => match[2] === edit.attribute);
    if (existing) {
      const offset = existing.index! + existing[0].length - existing[5].length - 1;
      updated = source.slice(0, offset) + value + source.slice(offset + existing[5].length);
    } else {
      updated = opening.replace(/(\s*\/?>)$/, ending => ` ${edit.attribute}="${value}"${ending}`) + remainder;
    }
  } else {
    const child = "child" in edit;
    value = child ? edit.child : edit.text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    const content = child ? `\n  ${value}` : value;
    if (el.tag.isSelfClosing) {
      updated = opening.replace(/\s*\/>$/, ">") + content + (child ? "\n" : "") + `</${el.tag.name}>`;
    } else if (child) {
      updated = opening + content;
    } else {
      const closing = remainder.lastIndexOf("</");
      const oldText = remainder.slice(0, closing).trim();
      const cdata = oldText.startsWith("<![CDATA[") && oldText.indexOf("]]>") === oldText.length - 3;
      if (closing < 0 || (!compare && oldText) || (oldText.includes("<") && !cdata)) return;
      updated = opening + content + remainder.slice(closing);
    }
  }
  return { kind: compare ? "comparison" : value.includes("[") ? "template" : "suggestion", xml: updated };
}

const enclosureTypes: Record<string, string> = { mp3: "audio/mpeg", m4a: "audio/mp4", mp4: "video/mp4", wav: "audio/wav" };
const transcriptTypes: Record<string, string> = { vtt: "text/vtt", html: "text/html", txt: "text/plain" };
function mimeFromPath(url: string, types: Record<string, string>) {
  const extension = URL.parse(url)?.pathname.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase();
  return extension && Object.hasOwn(types, extension) ? types[extension] : "[MIME type]";
}

function nodes(value: unknown, graph: SchemaEntity[]): Record<string, unknown>[] {
  return [value].flat().filter((x): x is Record<string, unknown> => x !== null && typeof x === "object").map(x =>
    typeof x["@id"] === "string" ? { ...graph.find(entity => entity["@id"] === x["@id"]), ...x } : x);
}

export function validateFeed(xml: string, url: string, website?: Pick<ExtractionResult, "url" | "podcastEntities" | "allEntities">): FeedReport {
  const report: FeedReport = { url, websiteUrl: website?.url, episodes: 0, extensions: 0, total: 0, complete: false, findings: [] };
  const displayed = new Map<FeedCheck, number>();
  const parser = createSaxParser();
  // Require namespace declarations in the published XML, including prefixes Podlink can infer.
  parser.opt.resolvePrefix = undefined;
  const stack: Element[] = [];
  const guidItems = new Map<string, string>();
  const mediaItems = new Map<string, string>();
  const pageEpisodes = website?.podcastEntities.filter(isEpisode) ?? [];
  const comparisons = pageEpisodes.map(entity => ({ entity, ids: episodeIdentifiers(entity,
    pageEpisodes.length === 1 ? website?.url : undefined, website?.allEntities) }));
  const wanted = new Set(comparisons.flatMap(entry => entry.ids));
  const matches: { identifiers: string[]; item: Item }[] = [];
  let root: Element | undefined;
  let channel: Item | undefined;
  let item: Item | undefined;
  let channels = 0;
  let showPeople: Element[] = [];
  let start = 0;
  let line = 1;

  function add(group: FeedCheck, context: string, el: Element, message: string, fix: string,
    options: { edit?: XmlEdit; comparison?: FeedFinding["comparison"] } = {}) {
    report.total++;
    const count = displayed.get(group) ?? 0;
    if (count >= findingsPerGroup) return;
    displayed.set(group, count + 1);
    const clipped = el.end - el.start > 2048;
    const snippet = xml.slice(el.start, Math.min(el.end, el.start + 2048));
    report.findings.push({ group, context, line: el.line, xml: clipped ? snippet + "…" : snippet,
      message, fix, comparison: options.comparison, edit: options.edit && !clipped ? editExcerpt(snippet, el, options.edit, !!options.comparison) : undefined });
  }
  function unique(seen: Map<string, string>, value: string, label: string, where: string, el: Element, fix: string) {
    if (!value) return;
    const previous = seen.get(value);
    if (previous) add("Apple Podcasts", where, el, `${label} also appears in ${previous}.`, fix);
    else seen.set(value, where);
  }
  function checkItem(current: Item) {
    const { source, fields, context } = current;
    const title = fields.find(e => named(e, "title") && e.text) ?? fields.find(e => named(e, "title"));
    const description = fields.find(e => named(e, "description") && e.text);
    if (!title?.text) {
      add(description ? "Apple Podcasts" : "RSS 2.0", context, title ?? source,
        description ? "Episode title is missing." : "Episode has neither a title nor a description.",
        description ? "Add a title inside this item." : "Add a title or description inside this item.",
        { edit: title ? { text: "[Episode title]" } : { child: "<title>[Episode title]</title>" } });
    }
    const guid = fields.find(e => named(e, "guid"));
    if (!guid?.text) add("Apple Podcasts", context, guid ?? source, "Episode GUID is missing.", "Give this episode a unique GUID and keep it stable across updates.",
      { edit: guid ? { text: attr(guid, "isPermaLink") === "false" ? "[Stable episode ID]" : "[Permanent episode URL]" } : { child: '<guid isPermaLink="false">[Stable episode ID]</guid>' } });
    else unique(guidItems, guid.text, "This GUID", context, guid, "Assign the duplicated GUID only to its original episode.");
    const extra = fields.filter(e => named(e, "chapters", "podcast"))[1];
    if (extra) {
      add("Podcast Namespace", context, extra, "Episode has more than one chapters file.", "Use one chapters element per episode.");
    }
    const media = fields.filter(e => named(e, "enclosure"));
    if (!media.length) add("Apple Podcasts", context, source, "Episode enclosure is missing.", "Add the episode’s media URL and MIME type. The template uses 0 for an unknown length.",
      { edit: { child: '<enclosure url="[Media URL]" length="0" type="[MIME type]"/>' } });
    for (const el of media) {
      const mediaUrl = attr(el, "url");
      if (!httpUrl(mediaUrl)) add("RSS 2.0", context, el, "Enclosure URL is missing or invalid.", "Set url to the absolute HTTP or HTTPS URL of the media file.",
        { edit: { attribute: "url", value: "[Media URL]" } });
      // Dynamically assembled episodes can have a different size on every download.
      const length = attr(el, "length");
      if (length && !/^(?:\d+|-1|unknown|n\/a)$/i.test(length)) add("RSS 2.0", context, el,
        "Enclosure length has an unsupported format.", "Use a whole number of bytes from your host, or 0 if the size varies.",
        { edit: { attribute: "length", value: "0" } });
      if (!/^\S+\/\S+$/.test(attr(el, "type"))) add("RSS 2.0", context, el, "Enclosure MIME type is missing or invalid.", "Set type to the media file’s MIME type.",
        { edit: { attribute: "type", value: mimeFromPath(mediaUrl, enclosureTypes) } });
      unique(mediaItems, mediaUrl, "This enclosure URL", context, el, "Give each episode its own media URL.");
    }
    if (wanted.size) {
      const identifiers = episodeKeys([guid?.text, ...fields.filter(e => named(e, "link") || named(e, "guid", "podcast")).map(e => e.text),
        ...media.map(e => attr(e, "url"))]);
      if (identifiers.some(id => wanted.has(id))) matches.push({ identifiers, item: current });
    }
  }
  function checkChannel(current: Item) {
    const channelValues: Record<string, string> = { title: "[Show title]", link: "[Show website URL]", description: "[Show description]" };
    for (const key of ["title", "link", "description"]) {
      const field = current.fields.find(e => named(e, key));
      if (!field?.text) add("RSS 2.0", "Show", field ?? current.source, `Channel ${key} is missing.`, `Add a nonempty <${key}> directly inside <channel>.`,
        { edit: field ? { text: channelValues[key] } : { child: `<${key}>${channelValues[key]}</${key}>` } });
    }
    const namespaces = { ...root?.tag.ns, ...current.source.tag.ns };
    const prefix = Object.keys(namespaces).find(name => name && NAMESPACE_MAP[namespaces[name]] === "itunes");
    for (const [key, namespace, attribute, value] of [["language", "", "", "[Language code]"], ["image", "itunes", "href", "[Artwork URL]"], ["category", "itunes", "text", "[Apple Podcasts category]"]]) {
      const fields = current.fields.filter(e => named(e, key, namespace));
      if (!fields.some(e => attribute ? attr(e, attribute) : e.text)) {
        const field = fields[0];
        const tag = field?.tag.name ?? (namespace ? `${prefix ?? "itunes"}:${key}` : key);
        const declaration = namespace && !prefix ? " " + itunesDeclaration : "";
        const child = attribute ? `<${tag}${declaration} ${attribute}="${value}"/>` : `<${tag}>${value}</${tag}>`;
        add("Apple Podcasts", "Show", field ?? current.source, `Show ${key} is missing.`, `Add <${tag}> inside the channel${attribute ? " with the " + attribute + " attribute" : ""}.`,
          { edit: field ? (attribute ? { attribute, value } : { text: value }) : { child } });
      }
    }
    const artwork = current.fields.find(e => named(e, "image", "itunes") && attr(e, "href"));
    if (artwork && !httpUrl(attr(artwork, "href"))) add("Apple Podcasts", "Show", artwork, "Show artwork URL is invalid.", "Set href to the absolute HTTP or HTTPS URL of the artwork.",
      { edit: { attribute: "href", value: "[Artwork URL]" } });
    showPeople = current.fields.filter(e => named(e, "person", "podcast"));
    if (!report.episodes) add("Apple Podcasts", "Show", current.source, "The channel has no episodes.", "Publish at least one episode with an enclosure.");
  }
  function checkExtension(el: Element, parent: Element | undefined, context: string) {
    const { local, name } = el.tag;
    if (!["transcript", "chapters", "person"].includes(local)) return;
    report.extensions++;
    const inItem = !!item && parent === item.source;
    if (local === "transcript" || local === "chapters") {
      if (!inItem) add("Podcast Namespace", context, el, `<${name}> is outside an episode.`, "Move this element directly inside its <item>.");
      if (!httpUrl(attr(el, "url"))) add("Podcast Namespace", context, el, `<${name}> needs a file URL.`, "Set url to an absolute HTTP or HTTPS file URL.",
        { edit: { attribute: "url", value: "[File URL]" } });
      if (!/^\S+\/\S+$/.test(attr(el, "type"))) add("Podcast Namespace", context, el, `<${name}> needs a MIME type.`,
        local === "chapters" ? "Set type to application/json+chapters for Podcast Namespace JSON chapters." : "Set type to the transcript format, such as text/vtt for WebVTT.",
        { edit: { attribute: "type", value: mimeFromPath(attr(el, "url"), local === "chapters" ? { json: "application/json+chapters" } : transcriptTypes) } });
    } else if (local === "person") {
      if (!inItem && parent !== channel?.source) add("Podcast Namespace", context, el, `<${name}> is outside the show or episode.`, "Place the credit directly inside <channel> or <item>.");
      if (!el.text) add("Podcast Namespace", context, el, "Person credit has no name.", "Put the credited person’s name inside the element.",
        { edit: { text: "[Person’s name]" } });
    }
  }

  parser.on("opentagstart", () => {
    start = xml.lastIndexOf("<", parser.position - 1);
    line = parser.line - (xml.slice(start, parser.position).match(/\r\n|[\r\n]/g)?.length ?? 0);
  });
  parser.on("opentag", tag => {
    const parent = stack.at(-1);
    const el: Element = { tag, line, start, openEnd: parser.position, end: parser.position, text: "" };
    stack.push(el);
    if (!parent) {
      root = el;
      if (!named(el, "rss")) add("RSS 2.0", "Document", el, `This document uses <${tag.name}> as its root.`, "Supply an RSS 2.0 podcast feed to run the podcast checks.");
      else if (attr(el, "version") !== "2.0") add("RSS 2.0", "Document", el, "RSS version is missing or differs from 2.0.", 'Declare version="2.0" on the rss element.',
        { edit: { attribute: "version", value: "2.0" } });
    } else if (parent === root && named(parent, "rss") && named(el, "channel")) {
      channels++;
      if (channels > 1) add("RSS 2.0", "Document", el, "RSS contains multiple channels.", "Publish one channel per RSS document.");
      channel = { source: el, fields: [], context: "Show" };
    } else if (parent === channel?.source && named(el, "item")) {
      item = { source: el, fields: [], context: `Item ${++report.episodes}` };
    }
  });
  function text(value: string) {
    const el = stack.at(-1);
    if (el && el.text.length < 4096) el.text += value.slice(0, 4096 - el.text.length);
  }
  parser.on("text", text);
  parser.on("cdata", text);
  parser.on("closetag", () => {
    const el = stack.pop()!;
    const parent = stack.at(-1);
    el.text = el.text.trim();
    if (el === item?.source) {
      checkItem(item);
      item = undefined;
    } else if (el === channel?.source) {
      checkChannel(channel);
      channel = undefined;
    } else {
      el.end = parser.position;
      if (parent === channel?.source && (named(el, "title") || named(el, "link"))) {
        const metadata: ParsedFeed = {};
        extractFeedTag(el.tag.local, { "#text": el.text }, metadata);
        if (metadata.title) report.title = metadata.title;
        if (!report.websiteUrl && metadata.link && httpUrl(metadata.link)) {
          const site = validateUrl(metadata.link);
          if (site.valid && site.url !== url) report.websiteUrl = site.url;
        }
      }
      const namespace = NAMESPACE_MAP[el.tag.uri];
      if (namespace === "podcast") checkExtension(el, parent, item?.context ?? "Show");
      if (item && parent === item.source && (
        (!el.tag.uri && ["guid", "enclosure", "title", "description", "link"].includes(el.tag.local)) ||
        (namespace === "podcast" && ["chapters", "guid", "person"].includes(el.tag.local))
      )) item.fields.push(el);
      else if (channel && parent === channel.source && (
        (!el.tag.uri && ["title", "link", "description", "language"].includes(el.tag.local)) ||
        (namespace === "itunes" && ["image", "category"].includes(el.tag.local)) || named(el, "person", "podcast")
      )) channel.fields.push(el);
    }
  });
  try {
    parser.write(xml).close();
  } catch (error) {
    const at = Math.min(parser.position, xml.length);
    const finding: FeedFinding = { group: "RSS 2.0", context: "Document", line: parser.line,
      message: error instanceof Error ? error.message.replace(/^\d+:\d+:\s*/, "") : "Malformed XML.",
      fix: "Correct the XML at this location and inspect the feed again.",
      xml: xml.slice(Math.max(0, at - 100), at + 100) };
    report.total++;
    report.findings.unshift(finding);
    return report;
  }
  if (root && named(root, "rss") && !channels) add("RSS 2.0", "Document", root, "RSS channel is missing.", "Add a <channel> containing the show metadata and episodes.");
  report.complete = !!root && named(root, "rss") && channels > 0;

  for (const { entity, ids } of comparisons) {
    const matched = matchEpisode(matches, ids);
    if (!matched || !website) continue;
    const { fields, context } = matched.item;
    const title = fields.find(e => named(e, "title"));
    if (title?.text && typeof entity.name === "string" && entity.name.trim() !== title.text) {
      add("Website comparison", context, title, "Episode titles differ.", "Review the website name and feed title and update the source that is out of date.",
        { comparison: { website: entity.name, feed: title.text }, edit: { text: entity.name } });
    }
    const episodePeople = fields.filter(e => named(e, "person", "podcast"));
    const people = episodePeople.length ? episodePeople : showPeople;
    for (const property of ["author", "contributor", "actor"]) {
      for (const credit of nodes(entity[property], website.allEntities)) {
        if (typeof credit.roleName !== "string") continue;
        for (const person of nodes(credit[property], website.allEntities)) {
          if (typeof person.name !== "string") continue;
          const name = person.name.trim().toLowerCase();
          const tags = people.filter(e => e.text.toLowerCase() === name);
          if (tags.length === 1 && (attr(tags[0], "role") || "host").toLowerCase() !== credit.roleName.trim().toLowerCase()) {
            add("Website comparison", context, tags[0], `Credits differ for ${person.name}.`, "Review the role on both sources and update the incorrect credit.",
              { comparison: { website: credit.roleName, feed: attr(tags[0], "role") || "host" }, edit: { attribute: "role", value: credit.roleName } });
          }
        }
      }
    }
  }
  return report;
}
