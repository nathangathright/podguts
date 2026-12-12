import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, CornerDownLeft, Globe, LoaderCircle, Plus, RotateCw, X } from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs";
import { createTab, pageEntry, restoreTabs, saveTabs, tabLabel, type BrowserTab } from "../lib/browser-tabs";
import { createSchemaDiff, type DiffResult } from "../lib/format-schema-diff";
import type { AnalyzeResponse } from "../lib/types";

import NewTabScene from "./NewTabScene";

const DiffViewer = lazy(() => import("./DiffViewer"));

export default function SchemaBrowser() {
  const [tabs, setTabs] = useState(() => [createTab("", "initial")]);
  const [active, setActive] = useState("initial");
  const [ready, setReady] = useState(false);
  const address = useRef<HTMLInputElement>(null);
  const selectedTab = useRef<HTMLButtonElement>(null);
  const tab = tabs.find((item) => item.id === active)!;
  const { url, result } = tab.history[tab.index];
  const loading = Boolean(url && !result);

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
    if (!url && matchMedia("(pointer: fine)").matches) address.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!ready) return;
    saveTabs(tabs, active);
    const target = new URL("/", window.location.origin);
    if (url) target.searchParams.set("url", url);
    if (target.href !== window.location.href) window.history.replaceState(null, "", target);
    document.title = tabLabel(url) + " · Pod Guts";
  }, [tabs, active, url, ready]);

  useEffect(() => {
    if (!ready || !url || result) return;
    const controller = new AbortController();
    async function inspect() {
      let next: DiffResult;
      try {
        const response = await fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url }),
          signal: controller.signal,
        });
        const analysis: AnalyzeResponse = await response.json();
        next = analysis.success && analysis.data
          ? createSchemaDiff(analysis.data)
          : { error: analysis.error ?? "Could not inspect this page." };
      } catch {
        next = { error: navigator.onLine ? "Could not reach Pod Guts. Try reloading this page."
          : "Connect to the internet to inspect this page, then reload." };
      }
      if (!controller.signal.aborted) {
        updateTab(active, (item) => ({
          ...item,
          history: item.history.map((entry, index) => index === item.index && entry.url === url ? { url, result: next } : entry),
        }));
      }
    }
    void inspect();
    return () => controller.abort();
  }, [active, url, result, ready, updateTab]);

  function addTab() {
    const added = createTab();
    setTabs((items) => [...items, added]);
    setActive(added.id);
    requestAnimationFrame(() => address.current?.focus());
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
        if (next.history[next.index].url) document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
        else address.current?.focus();
      });
    }
  }

  function goTo(index: number) {
    updateTab(active, (item) => ({ ...item, index, draft: item.history[index].url }));
  }

  function reload() {
    updateTab(active, (item) => ({
      ...item,
      history: item.history.map((entry, i) => i === item.index ? pageEntry(entry.url) : entry),
    }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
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

  return (
    <Tabs value={active} onValueChange={setActive} className="h-dvh gap-0">
      <header className="shrink-0 border-b border-border bg-muted">
        <div className="flex items-end gap-0.5 bg-background px-1.5 pt-2 shadow-[inset_0_-1px_var(--color-border)] sm:px-2.5">
          <TabsList aria-label="Inspected pages" className="min-w-0 shrink items-end justify-start gap-0 overflow-x-auto rounded-none bg-transparent px-1.5 py-0 [scrollbar-width:none]">
            {tabs.map((item) => {
              const label = tabLabel(item.history[item.index].url);
              return (
                <div key={item.id} data-active={item.id === active ? "" : undefined}
                  className="browser-tab relative flex h-9 w-40 shrink-0 items-center rounded-t-lg sm:w-48">
                  <TabsTrigger ref={item.id === active ? selectedTab : undefined} value={item.id} title={item.history[item.index].url || label}
                    className="h-full min-w-0 justify-start gap-2 px-3 pr-9 text-[13px]"
                    onKeyDown={(event) => {
                      if (event.key === "Delete") { event.preventDefault(); closeTab(item.id); }
                    }}>
                    <Globe className="size-3.5 text-muted-foreground" /><span className="truncate">{label}</span>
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
          <Button type="button" variant="ghost" size="icon-sm" aria-label="New tab" title="New tab" onClick={addTab} className="mb-1 text-muted-foreground">
            <Plus />
          </Button>
        </div>
        <div className="flex items-center gap-0.5 px-2 py-2 sm:gap-1 sm:px-3">
          <Button variant="ghost" size="icon-sm" aria-label="Back" title="Back" disabled={tab.index === 0} onClick={() => goTo(tab.index - 1)}><ArrowLeft /></Button>
          <Button variant="ghost" size="icon-sm" aria-label="Forward" title="Forward" disabled={tab.index === tab.history.length - 1} onClick={() => goTo(tab.index + 1)}><ArrowRight /></Button>
          <Button variant="ghost" size="icon-sm" aria-label="Reload page" title="Reload page" disabled={!url || loading} onClick={reload}>
            {loading ? <LoaderCircle className="motion-safe:animate-spin" /> : <RotateCw />}
          </Button>
          <form action="/" method="get" onSubmit={submit} className="relative ml-1 min-w-0 flex-1">
            <Globe aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input ref={address} name="url" aria-label="Page URL" autoCapitalize="none" inputMode="url" spellCheck={false} autoComplete="off" required
              placeholder="Enter a page URL" value={tab.draft} onChange={(event) => {
                const draft = event.target.value;
                updateTab(active, (item) => ({ ...item, draft }));
              }} className="h-8 bg-background pr-10 pl-9 text-sm focus-visible:ring-1" />
            <Button type="submit" variant="ghost" size="icon-xs" aria-label="Inspect URL" title="Inspect URL"
              disabled={ready && !tab.draft.trim()} className="absolute top-1 right-1 text-muted-foreground"><CornerDownLeft /></Button>
          </form>
        </div>
      </header>
      <TabsContent key={active} value={active} aria-busy={loading} className="min-h-0 min-w-0 overflow-auto">
        <main className={url ? "flex min-h-full flex-col" : "relative h-full overflow-hidden"}>
          {!url && <NewTabScene />}
          {loading && <p role="status" className="p-5 text-sm text-muted-foreground">Inspecting page…</p>}
          {result && ("error" in result
            ? <p role="alert" className="p-5 text-sm text-destructive">{result.error}</p>
            : ready && <Suspense fallback={null}><DiffViewer {...result} /></Suspense>)}
        </main>
      </TabsContent>
    </Tabs>
  );
}
