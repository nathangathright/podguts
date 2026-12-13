import { useEffect, useEffectEvent, useState } from "react";
import { FileUp } from "lucide-react";

export default function FeedFileDropzone({ onDrop }: { onDrop: (files: File[]) => void }) {
  const [dragging, setDragging] = useState(false);
  const openFiles = useEffectEvent(onDrop);

  useEffect(() => {
    let depth = 0;
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files");
    function reset() {
      depth = 0;
      setDragging(false);
    }
    function enter(event: DragEvent) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth++;
      setDragging(true);
    }
    function over(event: DragEvent) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.dataTransfer!.dropEffect = "copy";
    }
    function leave() {
      if (depth && --depth === 0) reset();
    }
    function drop(event: DragEvent) {
      reset();
      if (!hasFiles(event)) return;
      event.preventDefault();
      const files = Array.from(event.dataTransfer!.files);
      if (files.length) openFiles(files);
    }
    window.addEventListener("dragenter", enter, true);
    window.addEventListener("dragover", over, true);
    window.addEventListener("dragleave", leave, true);
    window.addEventListener("drop", drop, true);
    window.addEventListener("dragend", reset);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("dragenter", enter, true);
      window.removeEventListener("dragover", over, true);
      window.removeEventListener("dragleave", leave, true);
      window.removeEventListener("drop", drop, true);
      window.removeEventListener("dragend", reset);
      window.removeEventListener("blur", reset);
    };
  }, []);

  return dragging && (
    <div role="status" className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-background/85 p-6 text-center backdrop-blur-sm">
      <div aria-hidden className="absolute inset-3 rounded-xl border-2 border-dashed border-muted-foreground" />
      <div className="flex flex-col items-center gap-3">
        <FileUp aria-hidden className="size-8 text-muted-foreground" strokeWidth={1.5} />
        <p className="text-lg font-medium">Drop a feed file to validate it</p>
      </div>
    </div>
  );
}
