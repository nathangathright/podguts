import type { DiffResult } from "./format-schema-diff";
import { validateUrl } from "./url-validator";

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

// Only addresses are saved. Freshly opened deep links always show the requested page.
export function restoreTabs(initialUrl: string) {
  const initial = createTab(initialUrl);
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? "null");
    if (Array.isArray(saved?.urls) && saved.urls.every((url: unknown) => typeof url === "string")) {
      const urls: string[] = saved.urls;
      const index = urls[saved.active] === initial.draft ? saved.active : urls.indexOf(initial.draft);
      const tabs = urls.map((url, i) => i === index ? initial : createTab(url));
      if (index < 0) tabs.push(initial);
      return { tabs, active: initial.id };
    }
  } catch {
    // Storage can be unavailable or contain an older session.
  }
  return { tabs: [initial], active: initial.id };
}

export function saveTabs(tabs: BrowserTab[], active: string) {
  try {
    sessionStorage.setItem(storageKey, JSON.stringify({
      urls: tabs.map((tab) => tab.history[tab.index].url),
      active: tabs.findIndex((tab) => tab.id === active),
    }));
  } catch {
    // In-memory tabs also work when the browser disables storage.
  }
}
