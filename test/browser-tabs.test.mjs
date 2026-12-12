import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { createTab, restoreTabs, saveTabs, serializeTabs } from "../src/lib/browser-tabs.ts";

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

test("existing session tabs survive the first visit with persistent storage", () => {
  sessionStorage.setItem(key, JSON.stringify({ urls: ["", "https://example.com/"], active: 1 }));
  const restored = restoreTabs("");
  assert.equal(restored.active, restored.tabs[1].id);
  saveTabs(serializeTabs(restored.tabs, restored.active));
  assert.equal(JSON.parse(localStorage.getItem(key)).active, 1);
});
