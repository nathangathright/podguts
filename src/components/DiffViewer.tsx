import { MultiFileDiff } from "@pierre/diffs/react";

interface DiffViewerProps {
  oldContent: string;
  newContent: string;
  oldTitle?: string;
  newTitle?: string;
  language?: "json" | "xml";
}

export default function DiffViewer({
  oldContent,
  newContent,
  oldTitle = "Current",
  newTitle = "Recommended",
  language = "json",
}: DiffViewerProps) {
  return (
    <MultiFileDiff
      className="flex flex-1 flex-col"
      oldFile={{
        name: oldTitle,
        contents: oldContent,
        lang: language,
      }}
      newFile={{
        name: newTitle,
        contents: newContent,
        lang: language,
      }}
      options={{
        diffStyle: "split",
        overflow: language === "xml" ? "wrap" : "scroll",
        theme: "github-dark",
        unsafeCSS: `
          [data-diff] { flex: 1 0 auto; }
          [data-code] { align-self: stretch; align-content: start; }
          [data-diff-type="split"] > [data-additions] { border-inline-start-color: var(--diffs-bg-buffer); }
        `,
      }}
    />
  );
}
