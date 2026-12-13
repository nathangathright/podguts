import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

// The pinned Podlink package ships its parser as TypeScript source.
const { validateFeed } = await createJiti(import.meta.url).import("../src/lib/validate-feed.ts");

const url = "https://example.org/feed";
const extra = '<p:person role="guest">Maria Chen</p:person>';
const item = (id, tags = "") => `<item>
<title>Episode ${id}</title>
<guid isPermaLink="false">${id}</guid>
<enclosure url="https://media.example/${id}.mp3" type="audio/mpeg" length="1234"/>
${tags}
</item>`;
const feed = (items, show = "") => `<?xml version="1.0"?>
<rss version="2.0" xmlns:i="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:p="https://podcastindex.org/namespace/1.0">
<channel>
<title>Show &amp; Tell</title><description><![CDATA[About this show]]></description><link>https://example.org</link>
<language>en</language><i:image href="https://example.org/show.jpg"/><i:category text="Arts"/>
${show}
${items}
</channel></rss>`;

test("valid RSS with no optional extensions passes all supported checks", () => {
  const report = validateFeed(feed(item("a") + item("b")), url);
  assert.equal(report.complete, true);
  assert.equal(report.title, "Show & Tell");
  assert.equal(report.episodes, 2);
  assert.equal(report.total, 0);
});

test("unknown enclosure sizes do not generate findings for dynamically served episodes", () => {
  const lengths = ["", 'length=""', 'length="0"', 'length="-1"', 'length="unknown"', 'length="N/A"'];
  const items = lengths.map((length, index) => item(index).replace('length="1234"', length)).join("");
  const report = validateFeed(feed(items), url);
  assert.equal(report.episodes, lengths.length);
  assert.equal(report.total, 0);

  const [missing] = validateFeed(feed(item("a").replace(/<enclosure[^>]*\/>/, "")), url).findings;
  assert.match(missing.edit.xml, /length="0"/);
});

test("a malformed declared size gets a usable edit and unknown sizes still allow other enclosure findings", () => {
  const xml = feed(item("a").replace('length="1234"', 'length="12 MB"').replace('type="audio/mpeg"', ""));
  const report = validateFeed(xml, url);
  assert.equal(report.total, 2);
  const length = report.findings.find(finding => finding.message.includes("length"));
  assert.equal(length.edit.xml, length.xml.replace('length="12 MB"', 'length="0"'));
  assert.deepEqual(validateFeed(xml.replace(length.xml, length.edit.xml), url).findings.map(f => f.message),
    ["Enclosure MIME type is missing or invalid."]);
});

test("namespace-aware diagnostics point to the original multi-line opening tag", () => {
  const tag = '<p:transcript\n url="https://example.org/t.vtt" />';
  const xml = feed(item("a", tag + '<foreign:transcript xmlns:foreign="urn:other"/>'));
  const report = validateFeed(xml, url);
  assert.equal(report.total, 1);
  const [finding] = report.findings;
  assert.equal(finding.group, "Podcast Namespace");
  assert.equal(finding.line, xml.slice(0, xml.indexOf(tag)).split("\n").length);
  assert.equal(finding.xml, tag);
  assert.deepEqual(finding.edit, { kind: "suggestion", xml: tag.replace(" />", ' type="text/vtt" />') });
  assert.equal(validateFeed(xml.replace(tag, finding.edit.xml), url).total, 0);
  assert.deepEqual(validateFeed(xml.replace("https://podcastindex.org/namespace/1.0",
    "https://github.com/Podcastindex-org/podcast-namespace/blob/main/docs/1.0.md"), url).findings, report.findings);
  assert.match(finding.fix, /type/);
});

test("Podlink's iTunes namespace aliases work with the publisher's own prefix", () => {
  const xml = feed(item("a")).replace("http://www.itunes.com/dtds/podcast-1.0.dtd", "https://www.itunes.com/dtds/podcast-1.0.dtd");
  assert.equal(validateFeed(xml, url).total, 0);
  const report = validateFeed(xml.replace('<i:category text="Arts"/>', ""), url);
  assert.equal(report.total, 1);
  assert.match(report.findings[0].edit.xml, /<i:category text=/);
});

test("report titles and site URLs use Podlink's channel metadata normalization", () => {
  const xml = feed(item("a")).replace("Show &amp; Tell", "<![CDATA[Show   &amp;   Tell]]>")
    .replace("<link>https://example.org</link>", "<link>www.example.org</link>");
  const report = validateFeed(xml, url);
  assert.equal(report.title, "Show & Tell");
  assert.equal(report.websiteUrl, "https://www.example.org/");
  assert.equal(report.total, 0);
});

test("validation reports the original line and XML even for errors feed readers can recover from", () => {
  for (const tag of ["<ssp:duration>42</ssp:duration>", "<note>Q&nbsp;A</note>"]) {
    const xml = feed(item("a", tag)).replaceAll("\n", "\r\n");
    const report = validateFeed(xml, url);
    assert.equal(report.complete, false);
    assert.equal(report.findings[0].line, xml.slice(0, xml.indexOf(tag)).split("\r\n").length);
    assert.ok(report.findings[0].xml.includes(tag));
  }
});

test("RSS and Apple requirements keep different scopes and identify duplicate episode media", () => {
  const report = validateFeed(feed(item("a") + item("a")).replace(/<description>.*?<\/description>/, ""), url);
  assert.deepEqual(report.findings.map(f => [f.group, f.context, f.message]), [
    ["Apple Podcasts", "Item 2", "This GUID also appears in Item 1."],
    ["Apple Podcasts", "Item 2", "This enclosure URL also appears in Item 1."],
    ["RSS 2.0", "Show", "Channel description is missing."],
  ]);
  assert.equal(report.findings[2].xml, "<channel>");
  assert.equal(report.findings[0].edit, undefined);
  assert.deepEqual(report.findings[2].edit, { kind: "template", xml: "<channel>\n  <description>[Show description]</description>" });
});

test("XML edits change only the selected attribute and preserve quoting and unrelated values", () => {
  const tag = `<p:transcript note=' type="keep" > ' type = 'wrong' url="https://example.org/T.VTT?other=.txt"></p:transcript>`;
  const xml = feed(item("a", tag));
  const [finding] = validateFeed(xml, url).findings;
  assert.equal(finding.edit.xml, tag.replace("'wrong'", "'text/vtt'"));
  assert.equal(validateFeed(xml.replace(tag, finding.edit.xml), url).total, 0);
  const clipped = validateFeed(xml.replace("keep", "x".repeat(2050)), url).findings[0];
  assert.ok(clipped.xml.endsWith("…"));
  assert.equal(clipped.edit, undefined);
});

test("missing metadata templates preserve namespace bindings and self-closing elements", () => {
  const xml = feed("<item/>").replace('<i:image href="https://example.org/show.jpg"/>', "");
  const findings = validateFeed(xml, url).findings;
  const image = findings.find(f => f.message === "Show image is missing.");
  assert.equal(image.edit.xml, '<channel>\n  <i:image href="[Artwork URL]"/>');
  const title = findings.find(f => f.context === "Item 1" && f.group === "RSS 2.0");
  assert.equal(title.edit.xml, "<item>\n  <title>[Episode title]</title>\n</item>");
  const [empty] = validateFeed(feed(item("a")).replace("<title>Episode a</title>", "<title/>"), url).findings;
  assert.equal(empty.edit.xml, "<title>[Episode title]</title>");
});

test("a direct feed offers its channel website and a discovered feed keeps the inspected page", () => {
  const xml = feed(item("a"));
  assert.equal(validateFeed(xml, url).websiteUrl, "https://example.org/");
  assert.equal(validateFeed(xml, url, { url: "https://example.org/a", podcastEntities: [], allEntities: [] }).websiteUrl, "https://example.org/a");
  for (const link of ["", "javascript:void(0)", "https://localhost", url]) {
    assert.equal(validateFeed(xml.replace("<link>https://example.org</link>", `<link>${link}</link>`), url).websiteUrl, undefined);
  }
});

test("malformed, empty, and unsupported feeds never claim a successful check", () => {
  for (const input of ["", "<rss><channel></rss>", "<feed xmlns='http://www.w3.org/2005/Atom'/>", "<rss version='2.0'/>"]) {
    const report = validateFeed(input, url);
    assert.equal(report.complete, false);
    assert.ok(report.total > 0);
    assert.ok(report.findings[0].fix);
  }
});

test("website comparisons require a unique episode and resolve explicit named roles", () => {
  const entity = { "@type": "PodcastEpisode", identifier: "a", name: "Website episode",
    contributor: { "@type": "Role", roleName: "host", contributor: { "@id": "#maria" } } };
  const site = { url: "https://example.org/a", podcastEntities: [entity], allEntities: [
    { "@type": "Person", "@id": "#maria", name: "Maria Chen" }, entity] };
  const compare = xml => validateFeed(xml, url, site).findings.filter(f => f.group === "Website comparison");
  assert.deepEqual(compare(feed(item("a", extra))).map(f => f.comparison), [
    { website: "Website episode", feed: "Episode a" }, { website: "host", feed: "guest" },
  ]);
  const [title, role] = compare(feed(item("a", extra)));
  assert.deepEqual(role.edit, { kind: "comparison", xml: '<p:person role="host">Maria Chen</p:person>' });
  assert.deepEqual(title.edit, { kind: "comparison", xml: "<title>Website episode</title>" });
  entity.name = "Books & films <live>";
  assert.equal(compare(feed(item("a", extra)))[0].edit.xml, "<title>Books &amp; films &lt;live&gt;</title>");
  assert.equal(compare(feed(item("a"), extra)).length, 2);
  assert.equal(compare(feed(item("a", '<p:person role="host">Maria Chen</p:person>'), extra)).length, 1);
  assert.equal(compare(feed(item("b", extra))).length, 0);
  assert.equal(compare(feed(item("a", extra) + item("a"))).length, 0);
});

test("long reports retain exact totals and bounded evidence from each group", () => {
  const report = validateFeed(feed("<item/>".repeat(150) + item("id", "<p:chapters/>")), url);
  assert.equal(report.total, 452);
  assert.ok(report.findings.length < report.total);
  assert.ok(report.findings.some(f => f.group === "Podcast Namespace"));
});
