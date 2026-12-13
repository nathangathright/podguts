import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { createFileTab, createTab, findInspectionTab, restoreTabs, saveTabs, serializeTabs } from "../src/lib/browser-tabs.ts";

const key = "pod-guts.tabs.v1";
beforeEach((t) => {
  for (const name of ["localStorage", "sessionStorage"]) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    const values = new Map();
    Object.defineProperty(globalThis, name, {
      configurable: true,
      value: {
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value),
      },
    });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else delete globalThis[name];
    });
  }
});

test("return visits restore the selected duplicate, its draft and empty tabs", () => {
  const tabs = [createTab("example.com"), createTab(), createTab("example.com")];
  tabs[2].draft = "another address";
  saveTabs(serializeTabs(tabs, tabs[2].id));
  assert.equal(sessionStorage.getItem(key), null);
  for (const input of ["", "example.com"]) {
    const restored = restoreTabs(input);
    assert.deepEqual(restored.tabs.map(t => t.history[0].url), ["https://example.com/", "", "https://example.com/"]);
    assert.equal(restored.active, restored.tabs[2].id);
    assert.equal(restored.tabs[2].draft, "another address");
  }
});

test("a shared URL selects a matching tab or adds one to the saved set", () => {
  const tabs = [createTab("one.example"), createTab("two.example")];
  saveTabs(serializeTabs(tabs, tabs[1].id));
  const match = restoreTabs("one.example");
  assert.equal(match.tabs.length, 2);
  assert.equal(match.active, match.tabs[0].id);
  const added = restoreTabs("three.example");
  assert.equal(added.tabs.length, 3);
  assert.equal(added.active, added.tabs[2].id);
  assert.equal(added.tabs[2].draft, "https://three.example/");
});

test("file tabs keep their names and selection across visits and keep file contents in memory", () => {
  const source = { kind: "browser", url: "https://show.example/feed" };
  const data = new File(["private feed contents"], "feed.xml");
  const first = createFileTab(data.name, data, source);
  const second = createFileTab(data.name, data, source);
  const site = createTab("show.example");
  assert.notEqual(first.id, second.id);
  assert.equal(findInspectionTab([first, second, site], source.url, true), undefined);
  const snapshot = serializeTabs([first, second, site], second.id);
  assert.doesNotMatch(snapshot, /private feed contents|https:\/\/show\.example\/feed/);
  saveTabs(snapshot);
  const restored = restoreTabs("");
  assert.equal(restored.active, restored.tabs[1].id);
  assert.equal(restored.tabs[1].draft, data.name);
  assert.equal(restored.tabs[1].history[0].localFile.name, data.name);
  assert.equal(restored.tabs[1].history[0].localFile.data, undefined);
  assert.equal(restored.tabs[1].history[0].url, "");
});

test("restored feed icons follow each tab's current history entry", () => {
  const feed = { url: "https://example.com/listen", isFeed: true };
  const site = { url: "https://example.com/" };
  const tabs = [createTab(), createTab()];
  tabs[0].history = [site, feed];
  tabs[1].history = [feed, site];
  for (const tab of tabs) tab.index = 1;
  saveTabs(serializeTabs(tabs, tabs[1].id));
  const restored = restoreTabs("");
  assert.deepEqual(restored.tabs.map(tab => Boolean(tab.history[tab.index].isFeed)), [true, false]);
});

test("existing session tabs survive the first visit with persistent storage", () => {
  sessionStorage.setItem(key, JSON.stringify({ urls: ["", "https://example.com/"], active: 1 }));
  const restored = restoreTabs("");
  assert.equal(restored.active, restored.tabs[1].id);
  saveTabs(serializeTabs(restored.tabs, restored.active));
  assert.equal(JSON.parse(localStorage.getItem(key)).active, 1);
});

test("related actions reuse current URLs and resolved URLs, including a restored feed tab", () => {
  const site = createTab("show.example/episode");
  const rss = createTab("media.example/redirect#episode");
  const feedUrl = "https://feeds.example/rss?show=1";
  site.history[0].result = { website: { oldContent: "", newContent: "" }, feed: { url: feedUrl } };
  rss.history[0] = { url: rss.draft, relatedUrl: site.draft, isFeed: true, resolvedUrl: feedUrl };
  const tabs = [site, rss];
  assert.equal(findInspectionTab(tabs, feedUrl, true), rss);
  assert.equal(findInspectionTab(tabs, site.draft, false), site);
  assert.equal(findInspectionTab(tabs, "https://feeds.example/rss?show=2", true), undefined);
  saveTabs(serializeTabs(tabs, rss.id));
  const { tabs: restored } = restoreTabs("");
  assert.equal(restored[1].history[0].relatedUrl, site.draft);
  assert.equal(findInspectionTab(restored, "https://media.example/redirect", true), restored[1]);
  assert.equal(findInspectionTab(restored, feedUrl, true), restored[1]);
  rss.history.push({ url: "https://elsewhere.example/" });
  rss.index++;
  assert.equal(findInspectionTab(tabs, feedUrl, true), undefined);
});
