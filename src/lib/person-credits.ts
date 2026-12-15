import type { PeopleCredits, PodcastPerson, SchemaEntity } from "./types";

type Node = Record<string, unknown>;

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : value == null || value === "" ? [] : [value];
}

function isNode(value: unknown): value is Node {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function hasType(node: Node, type: string) {
  return list(node["@type"]).some((t) => t === type || t === "https://schema.org/" + type);
}

function compact(values: unknown[], keepArray = false) {
  return values.length === 1 && !keepArray ? values[0] : values;
}

function links(node: Node) {
  return [node["@id"], node.url, ...list(node.sameAs)]
    .map(text).filter(Boolean).map((url) => url.replace(/\/$/, ""));
}

const surnameParticle = /^(?:al|bin|da|das|de|del|della|den|der|di|dos|du|el|la|le|van|von|y)$/iu;
const bylineSeparator = /\s+(?:and|&)\s+|\s*;\s*/iu;
const hostRole = /^(?:host|co[- ]?host)$/;
const honorific = /^(?:(?:dr|prof|mr|mrs|ms|miss|rev)\.?\s+)+/iu;
const suffix = /(?:\s+(?:jr|sr|ii|iii|iv|ph\.?d|m\.?d|mba)\.?)+$/iu;
const organization = /(?:https?:\/\/|\b[\w-]+\.(?:com|org|net|fm)\b|\b(?:inc|llc|ltd|network|media|studios?|productions?|radio|foundation|university|podcasts?)\b)/iu;

function bylineName(node: Node): string {
  const given = text(node.givenName);
  const family = text(node.familyName);
  if (given && family) return given + " " + family;

  // Legacy bylines often append the publisher, a credential, or the show title.
  const byline = text(node.name).replace(/^(?:hosted|written|produced) by\s+/iu, "")
    .split(/\s+[—–-]\s+|\s*\|\s*/u)[0].replace(/\s*\([^()]*\)\s*$/u, "");
  const [first, afterComma] = byline.split(",").map((part) => part.trim());
  const inverted = /^\p{L}[\p{L}'’-]*$/u.test(first) && afterComma &&
    /^\p{L}[\p{L}'’-]*$/u.test(afterComma) && !/^(?:jr|sr|phd|md|mba|ii|iii|iv)$/iu.test(afterComma);
  return (inverted ? afterComma + " " + first : first)
    .replace(honorific, "").replace(suffix, "").trim().replace(/\s+/gu, " ") || given || family;
}

function personName(node: Node): string {
  const name = bylineName(node);
  const given = text(node.givenName);
  const family = text(node.familyName);
  const words = name.split(" ");
  if ((given && family) || words.length < 3) return name;
  let start = words.length - 1;
  while (start > 1 && surnameParticle.test(words[start - 1])) start--;
  return (given || words[0]) + " " + (family || words.slice(start).join(" "));
}

function bylineAuthors(value: string): Node[] {
  const raw = value.trim();
  const emailCredit = /^[^\s@]+@[^\s@]+\s*\(([^()]+)\)$/u.exec(raw);
  const byline = emailCredit ? emailCredit[1].trim() : raw;
  if (!byline) return [];
  if (/^[^\s@]+@[^\s@]+$/u.test(byline)) return [];
  const parts = byline.split(bylineSeparator);
  if (parts.length > 1 && parts.every((part) => part.trim().includes(" "))) {
    return parts.flatMap(bylineAuthors);
  }
  const leading = byline.split(/[,|(]|\s+[—–-]\s+/u)[0];
  if (organization.test(leading) || parts.length > 1) return [{ "@type": "Organization", name: byline }];
  return [{ "@type": "Person", name: byline }];
}

function samePerson(left: Node, right: Node) {
  const leftId = text(left["@id"]);
  const rightId = text(right["@id"]);
  if (leftId && rightId) return leftId === rightId;
  const leftLinks = links(left);
  const rightLinks = links(right);
  if (leftLinks.length && rightLinks.length) return leftLinks.some((url) => rightLinks.includes(url));
  const leftName = bylineName(left);
  return Boolean(leftName && leftName.toLowerCase() === bylineName(right).toLowerCase());
}

function personFromTag(tag: PodcastPerson): Node {
  const person: Node = { "@type": "Person", name: tag.name.trim() };
  if (/^https?:\/\//i.test(text(tag.href))) person.url = text(tag.href);
  if (/^https?:\/\//i.test(text(tag.img))) person.image = text(tag.img);
  return person;
}

export function buildPersonCredits(entity: Node, source?: PeopleCredits, graph: SchemaEntity[] = []): Node {
  const people = graph.filter((node) => hasType(node, "Person"));
  const credits = (source?.people ?? []).filter((tag) => text(tag.name)).map((tag) => ({
    person: personFromTag(tag),
    role: text(tag.role).toLowerCase() || "host",
    group: text(tag.group).toLowerCase() || "cast",
  }));

  function enrich(person: Node): Node {
    const matches = people.filter((node) => samePerson(person, node));
    const published = matches.length === 1 ? matches[0] : undefined;
    const identity = { ...published, ...person };
    const candidates = credits.filter((credit) => samePerson(identity, credit.person));
    const feed = candidates.length && candidates.every(({ person: other }) => samePerson(other, candidates[0].person))
      ? candidates[0].person : undefined;
    const merged: Node = { "@type": "Person", ...published, ...feed, ...person };
    const name = personName(merged);
    if (name) merged.name = name;
    return merged;
  }

  function normalizeAuthor(value: unknown): unknown[] {
    if (typeof value === "string" && !/^https?:\/\//i.test(value)) {
      return bylineAuthors(value).map((author) => hasType(author, "Person") ? enrich(author) : author);
    }
    if (!isNode(value)) return [value];
    if (hasType(value, "Role") && value.author) {
      return [{ ...value, author: compact(list(value.author).flatMap(normalizeAuthor), Array.isArray(value.author)) }];
    }
    if (hasType(value, "Person") || (!value["@type"] && (
      value.name || value.givenName || people.some((node) => node["@id"] && node["@id"] === value["@id"])
    ))) {
      const names = text(value.name).split(bylineSeparator);
      if (names.length === 1) return [enrich(value)];

      // A shared ID, profile or other published metadata cannot be assigned to either host.
      if (Object.keys(value).some((key) => key !== "name" && key !== "@type") ||
          Array.isArray(value["@type"])) return [value];
      const authors: Node[] = [];
      for (const name of names) {
        const matches = credits.filter(({ person, role }) =>
          hostRole.test(role) && text(person.name).toLowerCase() === name.toLowerCase());
        if (matches.length !== 1) return [value];
        const person = matches[0].person;
        authors.push({ ...enrich(person), name: person.name });
      }
      return authors;
    }
    return [value];
  }

  const tagged = credits.map((credit) => ({ ...credit, person: enrich(credit.person) }));
  const hosts: Node[] = [];
  for (const { person, role } of tagged) {
    if (hostRole.test(role) && !hosts.some((host) => samePerson(host, person))) hosts.push(person);
  }

  const explicit = list(entity.author);
  let authors: unknown[] = hosts;
  if (explicit.length || !hosts.length) {
    authors = (explicit.length ? explicit : list(source?.author)).flatMap(normalizeAuthor);
  }
  const result: Node = {};
  if (authors.length) result.author = compact(authors, Array.isArray(entity.author));
  const contributors = [...list(entity.contributor)];
  for (const { person, role, group } of tagged) {
    const listedAuthor = person["@id"] && authors.some((entry) => isNode(entry) && entry["@id"] === person["@id"]);
    const member = listedAuthor ? { "@id": person["@id"] } : person;
    const index = contributors.findIndex((entry) => isNode(entry) && hasType(entry, "Role") &&
      text(entry.roleName).toLowerCase() === role &&
      (!entry.additionalType || text(entry.additionalType).toLowerCase() === group) &&
      list(entry.contributor).some((who) => isNode(who) && samePerson(who, person)));
    if (index === -1) {
      contributors.push({ "@type": "Role", roleName: role, additionalType: group, contributor: member });
      continue;
    }
    const existing = contributors[index] as Node;
    const members = list(existing.contributor).map((who) => {
      if (!isNode(who) || !samePerson(who, person)) return who;
      const merged = { ...member, ...who };
      if (typeof who.name === "string") merged.name = personName({ ...person, ...who });
      return merged;
    });
    contributors[index] = { ...existing, additionalType: existing.additionalType || group,
      contributor: compact(members, Array.isArray(existing.contributor)) };
  }
  if (tagged.length) result.contributor = compact(contributors, Array.isArray(entity.contributor));
  return result;
}
