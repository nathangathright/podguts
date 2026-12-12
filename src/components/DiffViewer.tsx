import { MultiFileDiff } from "@pierre/diffs/react";

interface DiffViewerProps {
  oldContent: string;
  newContent: string;
  oldTitle?: string;
  newTitle?: string;
}

export default function DiffViewer({
  oldContent,
  newContent,
  oldTitle = "Current",
  newTitle = "Recommended",
}: DiffViewerProps) {
  return (
    <MultiFileDiff
      className="flex flex-1 flex-col"
      oldFile={{
        name: oldTitle,
        contents: oldContent,
        lang: "json",
      }}
      newFile={{
        name: newTitle,
        contents: newContent,
        lang: "json",
      }}
      options={{
        diffStyle: "split",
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
