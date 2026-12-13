import { useEffect, useEffectEvent, useState } from "react";
import type { BrowserFeedSource, FeedReport } from "../lib/feed-report";
import type { BrowserFeedRequest, BrowserFeedResult } from "../lib/browser-feed.worker";
import FeedFilePrompt from "./FeedFilePrompt";

export default function BrowserFeedValidation({ source, file, onComplete, onChoose }: {
  source: BrowserFeedSource; file?: File; onComplete: (report: FeedReport) => void; onChoose: (file: File) => void;
}) {
  const [error, setError] = useState("");
  const finish = useEffectEvent(onComplete);

  useEffect(() => {
    setError("");
    const worker = new Worker(new URL("../lib/browser-feed.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<BrowserFeedResult>) => {
      worker.terminate();
      if ("report" in data) finish(data.report);
      else setError(data.error);
    };
    worker.onerror = () => {
      worker.terminate();
      setError("The feed validator couldn’t finish on this device.");
    };
    worker.postMessage({ source, file } satisfies BrowserFeedRequest);
    return () => worker.terminate();
  }, [source, file]);

  if (!error) return <p role="status" className="p-5 text-sm text-muted-foreground">Validating feed on this device…</p>;
  return <FeedFilePrompt message={error} feedUrl={source.url} onChoose={onChoose} />;
}
