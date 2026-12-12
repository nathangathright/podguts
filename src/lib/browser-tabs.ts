import type { DiffResult } from "./format-schema-diff";
import { validateUrl } from "./url-validator.ts";

export interface BrowserTab {
  id: string;
  history: { url: string; result?: DiffResult }[];
  index: number;
  draft: string;
}

export function pageEntry(input: string): BrowserTab["history"][number] {
  const url = input.trim();
  if (!url) return { url };
  const check = validateUrl(url);
  return check.valid ? { url: check.url } : { url, result: { error: check.error } };
}

export function createTab(url = "", id: string = crypto.randomUUID()): BrowserTab {
  const entry = pageEntry(url);
  return { id, history: [entry], index: 0, draft: entry.url };
}

export function tabLabel(url: string): string {
  if (!url) return "New tab";
  try {
    const page = new URL(url);
    return page.host + (page.pathname === "/" ? "" : page.pathname);
  } catch {
    return url;
  }
}

const storageKey = "pod-guts.tabs.v1";

export function restoreTabs(initialUrl: string) {
  const initial = createTab(initialUrl);
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? sessionStorage.getItem(storageKey) ?? "null");
    if (Array.isArray(saved?.urls) && saved.urls.length && saved.urls.every((url: unknown) => typeof url === "string")) {
      const tabs = (saved.urls as string[]).map((url, index) => {
        const tab = createTab(url);
        if (typeof saved.drafts?.[index] === "string") tab.draft = saved.drafts[index];
        return tab;
      });
      const selected = tabs[Number.isInteger(saved.active) ? saved.active : 0] ?? tabs[0];
      if (!initialUrl || selected.history[0].url === initial.draft) return { tabs, active: selected.id };
      const match = tabs.find(tab => tab.history[0].url === initial.draft);
      if (match) return { tabs, active: match.id };
      return { tabs: [...tabs, initial], active: initial.id };
    }
  } catch {
    // Storage can be unavailable or contain an older session.
  }
  return { tabs: [initial], active: initial.id };
}

export function serializeTabs(tabs: BrowserTab[], active: string) {
  return JSON.stringify({
    urls: tabs.map(tab => tab.history[tab.index].url),
    drafts: tabs.map(tab => tab.draft),
    active: tabs.findIndex(tab => tab.id === active),
  });
}

export function saveTabs(snapshot: string) {
  try {
    localStorage.setItem(storageKey, snapshot);
  } catch {
    // In-memory tabs also work when the browser disables storage.
  }
}
