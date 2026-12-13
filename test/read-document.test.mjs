import assert from "node:assert/strict";
import test from "node:test";
import { DocumentTooLargeError, readDocument } from "../src/lib/read-document.ts";

const url = "https://example.org/show";
const encoder = new TextEncoder();

test("oversize feed handoff uses the XML and cancels bodies with missing or understated lengths", async () => {
  for (const length of [null, "100", "3000"]) {
    let cancelled = false;
    let first = true;
    const stream = new ReadableStream({
      pull(controller) {
        controller.enqueue(encoder.encode(first ? "<rss>".padEnd(700) : " ".repeat(700)));
        first = false;
      },
      cancel() { cancelled = true; },
    });
    const headers = new Headers({ "Content-Type": "text/html" });
    if (length) headers.set("Content-Length", length);
    await assert.rejects(readDocument(new Response(stream, { headers }), url, 1024),
      error => error instanceof DocumentTooLargeError && error.url === url && error.isFeed);
    assert.ok(cancelled);
  }
});

test("an oversized HTML page stays a website even at an XML-looking address", async () => {
  const html = "<!doctype html><html>".padEnd(1025);
  await assert.rejects(readDocument(new Response(html), url + ".xml", 1024),
    error => error instanceof DocumentTooLargeError && !error.isFeed);
});

test("the byte ceiling is inclusive and decoding preserves split characters and XML encodings", async () => {
  const xml = "<rss>" + " ".repeat(507) + "🎧</rss>";
  const bytes = encoder.encode(xml);
  const stream = new ReadableStream({ start(controller) {
    controller.enqueue(bytes.subarray(0, 513));
    controller.enqueue(bytes.subarray(513));
    controller.close();
  } });
  assert.equal((await readDocument(new Response(stream), url, bytes.length, true)).text, xml);
  for (const [encoding, body] of [
    ["latin1", '<?xml version="1.0" encoding="ISO-8859-1"?><rss>café</rss>'],
    ["utf16le", "\uFEFF<rss>🎙</rss>"],
  ]) {
    const data = Buffer.from(body, encoding);
    assert.equal((await readDocument(new Response(data), url, 2048, true)).text, body.replace(/^\uFEFF/, ""));
  }
  const invalid = Uint8Array.from([...encoder.encode("<rss>"), 255]);
  await assert.rejects(readDocument(new Response(invalid), url, 2048, true), /Cannot decode/);
});
