import { lazy, Suspense, useCallback, useEffect, useEffectEvent, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, CornerDownLeft, File as FileIcon, Globe, LoaderCircle, Plus, RotateCw, Rss, X } from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs";
import { createFileTab, createTab, findInspectionTab, pageEntry, restoreTabs, sameDocument, saveTabs, serializeTabs, tabLabel, type BrowserTab } from "../lib/browser-tabs";
import { createSchemaDiff, type InspectionResult } from "../lib/format-schema-diff";
import type { AnalyzeResponse } from "../lib/types";
import type { InspectedFeed } from "../lib/feed-report";

import FeedReportView from "./FeedReportView";
import BrowserFeedValidation from "./BrowserFeedValidation";
import FeedFileDropzone from "./FeedFileDropzone";
import FeedFilePrompt from "./FeedFilePrompt";
import NewTabScene from "./NewTabScene";

const DiffViewer = lazy(() => import("./DiffViewer"));

export default function SchemaBrowser() {
  const [tabs, setTabs] = useState(() => [createTab("", "initial")]);
  const [active, setActive] = useState("initial");
  const [ready, setReady] = useState(false);
  const address = useRef<HTMLInputElement>(null);
  const selectedTab = useRef<HTMLButtonElement>(null);
  const tab = tabs.find((item) => item.id === active)!;
  const { url, result, isFeed, relatedUrl, localFile } = tab.history[tab.index];
  const feed = result && !("error" in result) ? result.feed : localFile?.source;
  const website = result && !("error" in result) ? result.website : undefined;
  const displayAddress = localFile?.name ?? url;
  const targetUrl = isFeed ? relatedUrl ?? feed?.websiteUrl : feed?.url ?? relatedUrl;
  const showRelated = tab.draft === displayAddress && targetUrl && !sameDocument(url, targetUrl);
  const RelatedIcon = isFeed ? Globe : Rss;
  const AddressIcon = localFile ? FileIcon : isFeed ? Rss : Globe;
  const loading = Boolean(url && !result);
  const hasOpenWork = tabs.length > 1 || tab.history.length > 1 || Boolean(displayAddress || tab.draft.trim());
  const snapshot = serializeTabs(tabs, active);

  const updateTab = useCallback((id: string, edit: (item: BrowserTab) => BrowserTab) => {
    setTabs((items) => items.map((item) => item.id === id ? edit(item) : item));
  }, []);

  useEffect(() => {
    selectedTab.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active]);

  useEffect(() => {
    const url = new URLSearchParams(location.search).get("url")?.trim() ?? "";
    const restored = restoreTabs(url);
    setTabs(restored.tabs);
    setActive(restored.active);
    setReady(true);
    const selected = restored.tabs.find(item => item.id === restored.active)!;
    const page = selected.history[selected.index];
    if (!page.url && !page.localFile && matchMedia("(pointer: fine)").matches) address.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (ready) saveTabs(snapshot);
  }, [ready, snapshot]);

  useEffect(() => {
    if (!ready) return;
    const target = new URL("/", window.location.origin);
    if (url) target.searchParams.set("url", url);
    if (target.href !== window.location.href) window.history.replaceState(null, "", target);
    document.title = (localFile?.name ?? tabLabel(url)) + " · Pod Guts";
  }, [url, localFile?.name, ready]);

  useEffect(() => {
    if (!ready || !url || result) return;
    const controller = new AbortController();
    async function inspect() {
      let next: InspectionResult;
      let resolvedUrl: string | undefined;
      try {
        const response = await fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url, browserFeeds: true }),
          signal: controller.signal,
        });
        const analysis: AnalyzeResponse = await response.json();
        resolvedUrl = analysis.data?.url ?? analysis.feed?.url;
        next = analysis.success && (analysis.data || analysis.feed)
          ? { website: analysis.data && createSchemaDiff(analysis.data), feed: analysis.feed }
          : { error: analysis.error ?? "Could not inspect this page.", errorCode: analysis.errorCode };
      } catch {
        next = { error: navigator.onLine ? "Could not reach Pod Guts. Try reloading this page."
          : "Connect to the internet to inspect this page, then reload." };
      }
      if (!controller.signal.aborted) {
        updateTab(active, (item) => ({
          ...item,
          history: item.history.map((entry, index) => index === item.index && entry.url === url
            ? { ...entry, result: next, resolvedUrl: resolvedUrl ?? entry.resolvedUrl,
              isFeed: "error" in next ? entry.isFeed : Boolean(next.feed && !next.website) }
            : entry),
        }));
      }
    }
    void inspect();
    return () => controller.abort();
  }, [active, url, result, ready, updateTab]);

  function openTab(target?: { url: string; isFeed: boolean; report?: InspectedFeed }) {
    const existing = target && findInspectionTab(tabs, target.url, target.isFeed);
    const next = existing ?? createTab(target?.url);
    const history = next.history.map((page, index) => target && index === next.index
      ? { ...page, isFeed: target.isFeed, relatedUrl: url || page.relatedUrl, resolvedUrl: target.report?.url ?? page.resolvedUrl,
        result: page.result ?? (target.report ? { feed: target.report } : undefined) }
      : page);
    const updated = { ...next, history };
    setTabs((items) => {
      if (existing) return items.map(item => item.id === existing.id ? updated : item);
      const index = target ? items.findIndex(item => item.id === active) + 1 : items.length;
      return [...items.slice(0, index), updated, ...items.slice(index)];
    });
    setActive(next.id);
    requestAnimationFrame(() => (target ? selectedTab : address).current?.focus());
  }

  function openFiles(files: File[]) {
    const source = files.length === 1 && !website && feed && "kind" in feed ? feed : undefined;
    const opened = files.map(file => createFileTab(file.name, file, source));
    setTabs(items => {
      const index = items.findIndex(item => item.id === active) + 1;
      return [...items.slice(0, index), ...opened, ...items.slice(index)];
    });
    setActive(opened[0].id);
    requestAnimationFrame(() => selectedTab.current?.focus());
  }

  function chooseFile(file: File) {
    if (!localFile || localFile.data || file.name !== localFile.name) {
      openFiles([file]);
      return;
    }
    updateTab(active, item => ({ ...item, history: item.history.map((entry, i) => i === item.index
      ? { ...entry, localFile: { ...localFile, data: file } } : entry) }));
  }

  function closeTab(id: string) {
    const index = tabs.findIndex((item) => item.id === id);
    const remaining = tabs.filter((item) => item.id !== id);
    if (!remaining.length) remaining.push(createTab());
    setTabs(remaining);
    if (id === active) {
      const next = remaining[Math.min(index, remaining.length - 1)];
      setActive(next.id);
      requestAnimationFrame(() => {
        if (next.history[next.index].url || next.history[next.index].localFile) selectedTab.current?.focus();
        else address.current?.focus();
      });
    }
  }

  const handleAppCloseShortcut = useEffectEvent((event: KeyboardEvent) => {
    const mac = /Mac|iPhone|iPad|iPod/.test(navigator.platform);
    const closeModifier = mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    if (event.defaultPrevented || event.isComposing || event.key.toLowerCase() !== "w" ||
      !closeModifier || event.altKey || event.shiftKey) return;

    // Holding the shortcut after closing an inspection should leave the last tab open.
    if (tabs.length === 1 && !event.repeat) return;
    event.preventDefault();
    if (!event.repeat) closeTab(active);
  });

  useEffect(() => {
    const app = matchMedia("(display-mode: standalone)");
    function onKeyDown(event: KeyboardEvent) {
      if (app.matches) handleAppCloseShortcut(event);
    }
    function confirmLeave(event: BeforeUnloadEvent) {
      if (app.matches) return;
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("keydown", onKeyDown);
    if (hasOpenWork) window.addEventListener("beforeunload", confirmLeave);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("beforeunload", confirmLeave);
    };
  }, [hasOpenWork]);

  function goTo(index: number) {
    updateTab(active, (item) => ({ ...item, index, draft: item.history[index].localFile?.name ?? item.history[index].url }));
  }

  function reload() {
    updateTab(active, (item) => ({
      ...item,
      history: item.history.map((entry, i) => {
        if (i !== item.index) return entry;
        // A fresh source restarts a file read even when the previous attempt failed.
        const file = entry.localFile;
        return { ...entry, result: pageEntry(entry.url).result, findingIndex: 0,
          localFile: file && { ...file, source: { ...file.source } } };
      }),
    }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (localFile && tab.draft === localFile.name) {
      reload();
      return;
    }
    const entry = pageEntry(tab.draft);
    if (!entry.url) return;
    if (entry.url === url) {
      reload();
      return;
    }
    updateTab(active, (item) => {
      const history = [...item.history.slice(0, item.index + 1), entry];
      return { ...item, history, index: history.length - 1, draft: entry.url };
    });
  }

  function renderInspection() {
    if (!displayAddress) return <NewTabScene />;
    if (loading) return <p role="status" className="p-5 text-sm text-muted-foreground">Inspecting URL…</p>;
    if (result && "error" in result) {
      return result.errorCode === "document_too_large"
        ? <FeedFilePrompt message={result.error} onChoose={chooseFile} />
        : <p role="alert" className="p-5 text-sm text-destructive">{result.error}</p>;
    }
    if (!ready) return null;
    if (website) return <Suspense><DiffViewer {...website} /></Suspense>;
    if (localFile && !localFile.data) {
      return <FeedFilePrompt message={`Choose ${localFile.name} again to validate it.`} onChoose={chooseFile} />;
    }
    if (!feed) return null;
    if ("kind" in feed) {
      return <BrowserFeedValidation key={url} source={feed} file={localFile?.data} onChoose={chooseFile}
        onComplete={report => updateTab(active, item => ({
          ...item, history: item.history.map((entry, i) => i === item.index && entry.url === url ? { ...entry, result: { feed: report } } : entry),
        }))} />;
    }
    return <FeedReportView report={feed} fileName={localFile?.name} selected={tab.history[tab.index].findingIndex ?? 0}
      onSelect={findingIndex => updateTab(active, item => ({
        ...item, history: item.history.map((entry, i) => i === item.index ? { ...entry, findingIndex } : entry),
      }))} />;
  }

  return (
    <Tabs value={active} onValueChange={setActive} className="h-dvh gap-0">
      <FeedFileDropzone onDrop={openFiles} />
      <header className="shrink-0 border-b border-border bg-muted">
        <div className="flex items-end gap-0.5 bg-background px-1.5 pt-2 shadow-[inset_0_-1px_var(--color-border)] sm:px-2.5">
          <TabsList aria-label="Inspected pages" className="min-w-0 shrink items-end justify-start gap-0 overflow-x-auto rounded-none bg-transparent px-1.5 py-0 [scrollbar-width:none]">
            {tabs.map((item) => {
              const entry = item.history[item.index];
              const label = entry.localFile?.name ?? tabLabel(entry.url);
              const TabIcon = entry.localFile ? FileIcon : entry.isFeed ? Rss : Globe;
              return (
                <div key={item.id} data-active={item.id === active ? "" : undefined}
                  className="browser-tab @container relative flex h-9 w-40 min-w-24 items-center rounded-t-lg sm:w-48">
                  <TabsTrigger ref={item.id === active ? selectedTab : undefined} value={item.id} title={entry.url || label}
                    className="h-full min-w-0 justify-start gap-2 px-3 pr-9 text-[13px]"
                    onKeyDown={(event) => {
                      if (event.key === "Delete") { event.preventDefault(); closeTab(item.id); }
                    }}>
                    <TabIcon aria-hidden className={`size-3.5 text-muted-foreground ${entry.localFile ? "" : "@max-[8rem]:hidden"}`} /><span className="truncate">{label}</span>
                  </TabsTrigger>
                  <Button type="button" variant="ghost" size="icon-xs" aria-label={'Close ' + label}
                    title={'Close ' + label} onClick={() => closeTab(item.id)}
                    className="absolute right-1.5 text-muted-foreground hover:text-foreground">
                    <X />
                  </Button>
                </div>
              );
            })}
          </TabsList>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="New tab" title="New tab" onClick={() => openTab()} className="mb-1 text-muted-foreground">
            <Plus />
          </Button>
          <Button asChild variant="ghost" size="icon-sm" className="mb-1 ml-auto text-muted-foreground">
            <a href="https://github.com/nathangathright/podguts" target="_blank" rel="noopener noreferrer"
              aria-label="Pod Guts on GitHub (opens in a new tab)" title="Pod Guts on GitHub">
              <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor">
                <path d="M6.766 11.328c-2.063-.25-3.516-1.734-3.516-3.656 0-.781.281-1.625.75-2.188-.203-.515-.172-1.609.063-2.062.625-.078 1.468.25 1.968.703.594-.187 1.219-.281 1.985-.281.765 0 1.39.094 1.953.265.484-.437 1.344-.765 1.969-.687.218.422.25 1.515.046 2.047.5.593.766 1.39.766 2.203 0 1.922-1.453 3.375-3.547 3.64.531.344.89 1.094.89 1.954v1.625c0 .468.391.734.86.547C13.781 14.359 16 11.53 16 8.03 16 3.61 12.406 0 7.984 0 3.563 0 0 3.61 0 8.031a7.88 7.88 0 0 0 5.172 7.422c.422.156.828-.125.828-.547v-1.25c-.219.094-.5.156-.75.156-1.031 0-1.64-.562-2.078-1.609-.172-.422-.36-.672-.719-.719-.187-.015-.25-.093-.25-.187 0-.188.313-.328.625-.328.453 0 .844.281 1.25.86.313.452.64.655 1.031.655s.641-.14 1-.5c.266-.265.47-.5.657-.656" />
              </svg>
            </a>
          </Button>
        </div>
        <div className="flex items-center gap-0.5 px-2 py-2 sm:gap-1 sm:px-3">
          <Button variant="ghost" size="icon-sm" aria-label="Back" title="Back" disabled={tab.index === 0} onClick={() => goTo(tab.index - 1)}><ArrowLeft /></Button>
          <Button variant="ghost" size="icon-sm" aria-label="Forward" title="Forward" disabled={tab.index === tab.history.length - 1} onClick={() => goTo(tab.index + 1)}><ArrowRight /></Button>
          <Button variant="ghost" size="icon-sm" aria-label="Reload page" title="Reload page" disabled={(!url && !localFile?.data) || loading} onClick={reload}>
            {loading ? <LoaderCircle className="motion-safe:animate-spin" /> : <RotateCw />}
          </Button>
          <form action="/" method="get" onSubmit={submit} className="relative ml-1 min-w-0 flex-1">
            <AddressIcon aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input ref={address} name="url" aria-label="Website or feed URL" autoCapitalize="none" inputMode="url" spellCheck={false} autoComplete="off" required
              placeholder="Enter a website or feed URL" value={tab.draft} onChange={(event) => {
                const draft = event.target.value;
                updateTab(active, (item) => ({ ...item, draft }));
              }} className={`h-8 bg-background pl-9 text-sm focus-visible:ring-1 ${showRelated ? "pr-28" : "pr-10"}`} />
            {showRelated ? (
              <Button key="validate-related" type="button" variant="ghost" size="xs"
                onClick={() => openTab({ url: targetUrl, isFeed: !isFeed, report: isFeed ? undefined : feed })}
                title={targetUrl} className="absolute top-1 right-1 gap-1.5 bg-muted">
                <RelatedIcon aria-hidden />{isFeed ? "Validate site" : "Validate feed"}
              </Button>
            ) : (
              <Button key="inspect-url" type="submit" variant="ghost" size="icon-xs" aria-label="Inspect URL" title="Inspect URL"
                disabled={ready && !tab.draft.trim()} className="absolute top-1 right-1 text-muted-foreground"><CornerDownLeft /></Button>
            )}
          </form>
        </div>
      </header>
      <TabsContent key={active} value={active} aria-busy={loading} className="min-h-0 min-w-0 overflow-auto">
        <main className={displayAddress ? "flex min-h-full flex-col" : "relative h-full overflow-hidden"}>
          {renderInspection()}
        </main>
      </TabsContent>
    </Tabs>
  );
}
