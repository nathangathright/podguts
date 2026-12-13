import { useRef } from "react";
import { FileUp } from "lucide-react";
import { browserFeedLimitMiB } from "../lib/feed-report";
import { Button } from "./ui/button";

export default function FeedFilePrompt({ message, feedUrl, onChoose }: {
  message: string; feedUrl?: string; onChoose: (file: File) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <section aria-label="Local feed validation" className="flex flex-1 items-center justify-center px-5 py-8 text-center">
      <div className="flex min-w-0 max-w-md flex-col items-center gap-2">
        <p role="alert" className="text-balance break-words text-base font-medium">{message}</p>
        <p className="text-pretty text-sm text-muted-foreground">Drag a feed XML file up to {browserFeedLimitMiB} MiB anywhere onto this page to validate it on your device.</p>
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => picker.current?.click()}><FileUp aria-hidden />Choose file</Button>
          <input ref={picker} hidden type="file" aria-label="Choose a feed file" accept=".rss,.xml,.atom,application/rss+xml,application/atom+xml,application/xml,text/xml"
            onChange={event => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) onChoose(file);
            }} />
          {feedUrl && <Button asChild variant="ghost" size="sm"><a href={feedUrl} target="_blank" rel="noreferrer">Open feed XML</a></Button>}
        </div>
      </div>
    </section>
  );
}
