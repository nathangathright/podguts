import assert from "node:assert/strict";
import test from "node:test";
import { analyzeSchemas } from "../src/lib/recommendation-engine.ts";
import { getStarterTemplate } from "../src/lib/schema-templates.ts";

const url = "https://example.com/show";
const feedUrl = "https://example.com/feed.xml";
const host = { name: "Alex Sanfilippo", href: url, img: "https://example.com/portrait.jpg" };

function recommend(entity, feed = {}, graph = []) {
  const extraction = { url, allEntities: [entity, ...graph], podcastEntities: [entity], feedHints: [], audioHints: [] };
  return analyzeSchemas(extraction, { feedUrl, ...feed }).entities[0];
}

test("the structured host credit supplies the personal name, image and profile in both output paths", () => {
  const feed = { feedUrl, author: "Alex Sanfilippo, PodMatch.com", people: [host] };
  const expected = { "@type": "Person", name: host.name, image: host.img, url: host.href };
  for (const output of [getStarterTemplate(feed), recommend({ "@type": "PodcastSeries" }, feed).recommended]) {
    assert.deepEqual(output.author, expected);
    assert.deepEqual(output.contributor, { "@type": "Role", roleName: "host", additionalType: "cast", contributor: expected });
  }
  assert.equal(getStarterTemplate({ author: feed.author }).author.name, "Alex Sanfilippo");
});

test("co-hosts, guests and production roles stay distinct, including several credits for one person", () => {
  const people = [host, { name: "Ada Lovelace", role: "Co-Host" },
    { name: "Ada Lovelace", role: "Editor", group: "Writing" },
    { name: "Zoë de la Cruz", role: "Guest" }, { name: "  ", role: "host" }, host];
  const output = recommend({ "@type": "PodcastSeries" }, { people }).recommended;
  assert.deepEqual(output.author.map(p => p.name), ["Alex Sanfilippo", "Ada Lovelace"]);
  assert.deepEqual(output.contributor.map(r => [r.contributor.name, r.roleName, r.additionalType]), [
    ["Alex Sanfilippo", "host", "cast"], ["Ada Lovelace", "co-host", "cast"],
    ["Ada Lovelace", "editor", "writing"], ["Zoë de la Cruz", "guest", "cast"],
  ]);
  const guests = recommend({ "@type": "PodcastSeries" }, { people: [{ name: "Guest Person", role: "guest" }] }).recommended;
  assert.equal(guests.author, undefined);
});

test("the TrueFans joint Person byline resolves only when both hosts are identified", () => {
  const author = { "@type": "Person", name: "James Cridland and Sam Sethi" };
  const entity = { "@type": "PodcastSeries", author };
  const james = { name: "James Cridland", href: "https://james.cridland.net", role: "host" };
  const sam = { name: "Sam Sethi", href: "https://podid.org/samsethi", role: "host" };
  const feed = { author: author.name, people: [sam, james] };
  const result = recommend(entity, feed);
  assert.deepEqual(result.recommended.author, [
    { "@type": "Person", name: james.name, url: james.href },
    { "@type": "Person", name: sam.name, url: sam.href },
  ]);
  assert.deepEqual(result.original.author, author);
  assert.deepEqual(recommend(entity, { people: [james] }).recommended.author, author);
  const linked = { ...author, "@id": "#authors" };
  assert.deepEqual(recommend({ ...entity, author: linked }, feed).recommended.author, linked);
});

test("published authors keep explicit metadata, structured name parts, organizations and references", () => {
  const author = { "@type": "Person", name: "Dr. Ana María del Río, PhD", givenName: "Ana María", familyName: "del Río",
    image: "https://example.com/own.jpg", sameAs: ["https://example.org/ana"] };
  const org = { "@type": "Organization", name: "Radio Arts, Inc." };
  const entity = { "@type": "PodcastEpisode", author: [author, org, { "@id": "#unresolved" }] };
  const published = structuredClone(entity);
  const result = recommend(entity);
  assert.deepEqual(result.recommended.author, [{ ...author, name: "Ana María del Río" }, org, { "@id": "#unresolved" }]);
  assert.deepEqual(result.original, published);
  assert.equal(recommend({ "@type": "PodcastSeries", author: "Dr. Ada M. Lovelace, PhD" }).recommended.author.name, "Ada Lovelace");
});

test("a matching person in the page graph provides identity and metadata", () => {
  const person = { "@id": "#alex", "@type": "Person", name: host.name, url: url + "/", sameAs: ["https://example.org/alex"] };
  const result = recommend({ "@type": "PodcastSeries", author: { "@id": "#alex" } }, { people: [host] }, [person]).recommended;
  assert.equal(result.author.name, host.name);
  assert.deepEqual(result.author.sameAs, person.sameAs);
  assert.equal(result.contributor.contributor["@id"], "#alex");
});

test("matched episode credits override channel credits, with channel inheritance for untagged items", () => {
  const feed = { people: [host], episodeCredits: [
    { identifiers: ["episode-1"], people: [{ name: "First Guest", role: "guest" }] },
    { identifiers: ["episode-2"] },
  ] };
  const episode = (id) => recommend({ "@type": "PodcastEpisode", identifier: { "@type": "PropertyValue", value: id } }, feed).recommended;
  assert.equal(episode("episode-1").contributor.contributor.name, "First Guest");
  assert.equal(episode("episode-1").author, undefined);
  assert.equal(episode("episode-2").author.name, host.name);
  assert.equal(episode("unmatched").contributor, undefined);
  assert.equal(recommend({ "@type": "PodcastSeries" }, feed).recommended.author.name, host.name);
});
