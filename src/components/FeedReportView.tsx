import { lazy, Suspense } from "react";
import { ArrowUpRight, Check, FileWarning } from "lucide-react";
import type { FeedCheck, FeedReport } from "../lib/feed-report";

const DiffViewer = lazy(() => import("./DiffViewer"));
const references: Record<FeedCheck, string> = {
  "RSS 2.0": "https://www.rssboard.org/rss-specification",
  "Apple Podcasts": "https://podcasters.apple.com/support/823-podcast-requirements",
  "Podcast Namespace": "https://github.com/Podcastindex-org/podcast-namespace/blob/main/docs/1.0.md",
  "Website comparison": "",
};
const groups = Object.keys(references) as FeedCheck[];
const editTitles = { suggestion: "Suggested XML", template: "Edit template", comparison: "Website value" };

export default function FeedReportView({ report, fileName, selected, onSelect }: {
  report: FeedReport; fileName?: string; selected: number; onSelect: (index: number) => void;
}) {
  const finding = report.findings[selected] ?? report.findings[0];
  const coverage: Partial<Record<FeedCheck, string>> = {
    "RSS 2.0": "Channel structure and episode metadata",
    "Apple Podcasts": "Show metadata, episode GUIDs and enclosures",
    "Podcast Namespace": report.extensions
      ? `${report.extensions} transcript, chapters and person element${report.extensions === 1 ? "" : "s"} checked`
      : "No transcript, chapters or person elements present",
  };
  const status = !report.complete ? "Validation incomplete"
    : report.total ? `${report.total} finding${report.total === 1 ? "" : "s"}` : "No issues found";
  const Icon = report.total ? FileWarning : Check;
  return (
    <article aria-label="Feed validation report" className={finding ? "flex min-w-0 flex-1 flex-col" : "mx-auto w-full max-w-5xl py-4"}>
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-border px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <h1 className="break-words text-lg font-semibold tracking-tight">{report.title || "Feed validation"}</h1>
          {fileName ? <p className="truncate text-xs text-muted-foreground">{fileName}</p>
            : <a className="inline-flex max-w-full items-center gap-1 text-xs text-muted-foreground hover:underline"
            href={report.url} target="_blank" rel="noreferrer">
            <span className="truncate">{report.url}</span><ArrowUpRight aria-hidden className="size-3 shrink-0" />
          </a>}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <strong className="inline-flex items-center gap-1.5 font-medium"><Icon aria-hidden className="size-4" />{status}</strong>
          {report.complete && <span className="text-muted-foreground">{report.episodes} {report.episodes === 1 ? "episode" : "episodes"} checked</span>}
        </div>
      </header>
      {!finding ? groups.filter(group => coverage[group]).map(group => (
        <div key={group} className="mx-4 flex items-start gap-3 border-b border-border py-4 sm:mx-6">
          <Check aria-hidden className="mt-1 size-4 shrink-0 text-muted-foreground" />
          <div><h2 className="text-sm font-medium"><a className="hover:underline" href={references[group]} target="_blank" rel="noreferrer">{group}</a></h2>
            <p className="mt-0.5 text-sm text-muted-foreground">{coverage[group]}</p></div>
        </div>
      )) : (
        <div className="flex min-w-0 flex-1 flex-col md:flex-row">
          <nav aria-label="Feed findings" className="border-b border-border md:relative md:w-64 md:shrink-0 md:border-r md:border-b-0">
            <div className="hidden md:absolute md:inset-0 md:block md:overflow-y-auto md:p-2">
              {groups.map(group => {
                const entries = report.findings.map((item, index) => ({ item, index })).filter(({ item }) => item.group === group);
                if (!entries.length) return null;
                return <section key={group} className="mb-4">
                  <h2 className="px-2 py-2 text-xs font-medium text-muted-foreground">{group}</h2>
                  {entries.map(({ item, index }) => <button key={index} type="button" onClick={() => onSelect(index)}
                    aria-current={selected === index ? "true" : undefined}
                    className="block w-full rounded-md px-2 py-2 text-left hover:bg-muted focus-visible:outline-ring aria-current:bg-accent">
                    <span className="block text-xs text-muted-foreground">{item.context}{item.line && ` · Line ${item.line}`}</span>
                    <span className="block break-words text-sm">{item.message}</span>
                  </button>)}
                </section>;
              })}
            </div>
            <select aria-label="Choose a finding" value={selected} onChange={event => onSelect(Number(event.target.value))}
              className="mx-4 my-2 h-8 w-[calc(100%-2rem)] min-w-0 truncate rounded-md border border-input bg-muted px-2 text-sm md:hidden">
              {report.findings.map((item, index) => <option key={index} value={index}>{item.context} · {item.message}</option>)}
            </select>
          </nav>
          <section aria-label="Selected finding" className="flex min-w-0 flex-1 flex-col">
            <div className="border-b border-border px-4 py-3 sm:px-6">
              <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                {references[finding.group]
                  ? <a className="underline underline-offset-2" href={references[finding.group]} target="_blank" rel="noreferrer">{finding.group}</a>
                  : <span>{finding.group}</span>}
                <span>· {finding.context}{finding.line && ` · Line ${finding.line}`}</span>
              </div>
              <h2 className="mt-1 break-words text-base font-medium">{finding.message}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{finding.fix}{finding.edit?.kind === "template" && " Replace the bracketed values with your own."}</p>
              {finding.comparison && <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                <div><dt><a href={report.websiteUrl} target="_blank" rel="noreferrer" className="text-xs text-muted-foreground underline">Website</a></dt><dd className="break-words">{finding.comparison.website}</dd></div>
                <div><dt className="text-xs text-muted-foreground">{fileName ? "Feed file" : <a href={report.url} target="_blank" rel="noreferrer" className="underline">Feed</a>}</dt><dd className="break-words">{finding.comparison.feed}</dd></div>
              </dl>}
              {report.total > report.findings.length && <p className="mt-2 text-xs text-muted-foreground">Showing {report.findings.length} of {report.total} findings.</p>}
            </div>
            {finding.xml && <Suspense fallback={<p role="status" className="p-4 text-sm text-muted-foreground">Loading XML diff…</p>}>
              <DiffViewer language="xml" oldTitle={fileName ? "File XML" : "Published XML"} oldContent={finding.xml}
                newTitle={finding.edit ? editTitles[finding.edit.kind] : "Review note"}
                newContent={finding.edit?.xml ?? `<!-- ${finding.fix} -->\n${finding.xml}`} />
            </Suspense>}
          </section>
        </div>
      )}
    </article>
  );
}
