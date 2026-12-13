import type { InspectionResult } from "./format-schema-diff";
import type { BrowserFeedSource } from "./feed-report";
import { validateUrl } from "./url-validator.ts";

interface PageEntry {
  url: string;
  localFile?: { name: string; data?: File; source: BrowserFeedSource };
  resolvedUrl?: string;
  relatedUrl?: string;
  result?: InspectionResult;
  isFeed?: boolean;
  findingIndex?: number;
}

export interface BrowserTab {
  id: string;
  history: PageEntry[];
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

export function createFileTab(name: string, data?: File, source: BrowserFeedSource = { kind: "browser", url: "" }): BrowserTab {
  const entry = { url: "", isFeed: true, localFile: { name, data, source } };
  return { id: crypto.randomUUID(), history: [entry], index: 0, draft: name };
}

// Fragments identify positions within one document. Query strings can identify different feeds.
export function sameDocument(left: string, right: string) {
  return left.split("#", 1)[0] === right.split("#", 1)[0];
}

export function findInspectionTab(tabs: BrowserTab[], target: string, isFeed: boolean) {
  return tabs.find(tab => {
    const entry = tab.history[tab.index];
    if (entry.localFile) return false;
    if (sameDocument(entry.url, target)) return true;
    return !!entry.resolvedUrl && Boolean(entry.isFeed) === isFeed && sameDocument(entry.resolvedUrl, target);
  });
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
        const name = saved.fileNames?.[index];
        const tab = !url && typeof name === "string" && name ? createFileTab(name) : createTab(url);
        if (typeof saved.drafts?.[index] === "string") tab.draft = saved.drafts[index];
        if (saved.feeds?.[index] === true && tab.history[0].url) tab.history[0].isFeed = true;
        for (const field of ["relatedUrl", "resolvedUrl"] as const) {
          const value = saved[field + "s"]?.[index];
          if (typeof value === "string" && /^https?:\/\//i.test(value)) {
            const checked = validateUrl(value);
            if (checked.valid) tab.history[0][field] = checked.url;
          }
        }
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
    fileNames: tabs.map(tab => tab.history[tab.index].localFile?.name),
    drafts: tabs.map(tab => tab.draft),
    feeds: tabs.map(tab => tab.history[tab.index].isFeed === true),
    relatedUrls: tabs.map(tab => tab.history[tab.index].relatedUrl),
    resolvedUrls: tabs.map(tab => tab.history[tab.index].resolvedUrl),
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
