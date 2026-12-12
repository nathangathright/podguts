import assert from "node:assert/strict";
import test from "node:test";
import { formatSchemaForDiff } from "../src/lib/format-schema-diff.ts";

test("reordering properties at any depth produces identical diff input", () => {
  const current = { name: "Show", author: [{ name: "Alex", "@type": "Person" }] };
  const recommended = { author: [{ "@type": "Person", name: "Alex" }], name: "Show" };
  assert.equal(formatSchemaForDiff(current), formatSchemaForDiff(recommended));
  assert.deepEqual(JSON.parse(formatSchemaForDiff(current)), current);
});

test("changes to values, properties and array order remain visible", () => {
  const current = { name: "Show", sameAs: ["a", "b"] };
  for (const changed of [
    { ...current, name: "Another show" },
    { ...current, url: "https://example.com" },
    { name: "Show" },
    { ...current, sameAs: ["b", "a"] },
  ]) {
    assert.notEqual(formatSchemaForDiff(current), formatSchemaForDiff(changed));
  }
});
