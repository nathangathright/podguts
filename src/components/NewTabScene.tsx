import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { Button } from "./ui/button";
import { createScenePlayer, loadImage, type ScenePlayer, type FilmFormat } from "../lib/ascii-player";
import titleFilm from "../lib/title-film.json";
import scene from "../lib/folds.json";

export default function NewTabScene() {
  const surface = useRef<HTMLDivElement>(null);
  const titleSurface = useRef<HTMLSpanElement>(null);
  const [format, setFormat] = useState<FilmFormat>("wide");
  const [moving, setMoving] = useState(false);
  const [visible, setVisible] = useState(false);
  const [rendererType, setRendererType] = useState<"gpu" | "canvas" | null>(null);
  const loaded = rendererType !== null;
  const [requested, setRequested] = useState(false);
  const player = useRef<ScenePlayer | null>(null);
  const frame = useRef(0);

  useEffect(() => {
    const portrait = matchMedia("(orientation: portrait)");
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    function layout() { setFormat(portrait.matches ? "tall" : "wide"); }
    function preference() {
      setMoving(!motion.matches);
      if (!motion.matches) setRequested(true);
    }
    function visibility() { setVisible(!document.hidden); }
    layout(); preference(); visibility();
    portrait.addEventListener("change", layout);
    motion.addEventListener("change", preference);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      portrait.removeEventListener("change", layout);
      motion.removeEventListener("change", preference);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);

  useEffect(() => {
    const backdrop = surface.current;
    const title = titleSurface.current;
    if (!requested || !backdrop || !title) return;
    let cancelled = false;
    let observer: ResizeObserver | undefined;
    setRendererType(null);
    const folds = scene.formats[format];
    const letters = titleFilm[format];
    Promise.all([
      loadImage("/scene/glyphs.png"), loadImage("/scene/" + folds.file),
      loadImage("/scene/title-glyphs.png"), loadImage("/scene/" + letters.file),
    ]).then(([foldAtlas, foldFilm, titleAtlas, titleFrames]) => {
      if (cancelled) return;
      const renderer = createScenePlayer(
        { atlas: foldAtlas, film: foldFilm, grid: folds },
        { atlas: titleAtlas, film: titleFrames, grid: letters },
        format === "tall",
      );
      if (!renderer) return;
      player.current = renderer;
      backdrop.replaceChildren(renderer.canvas);
      if (renderer.titleCanvas) title.replaceChildren(renderer.titleCanvas);
      const fit = () => {
        if (!backdrop.clientWidth || !backdrop.clientHeight || !title.clientHeight) return;
        renderer.resize?.(backdrop.clientWidth, backdrop.clientHeight, title.clientWidth, title.clientHeight);
        renderer.draw(frame.current);
      };
      fit();
      observer = new ResizeObserver(fit);
      observer.observe(backdrop);
      observer.observe(title);
      setRendererType(renderer.titleCanvas ? "canvas" : "gpu");
    }).catch(() => { /* Keep the two first-frame posters when playback is unavailable. */ });
    return () => {
      cancelled = true;
      observer?.disconnect();
      player.current?.canvas.remove();
      player.current?.titleCanvas?.remove();
      player.current?.dispose();
      player.current = null;
    };
  }, [requested, format]);

  useEffect(() => {
    if (!loaded || !moving || !visible) return;
    const startFrame = frame.current;
    let start: number | undefined;
    let raf = 0;
    function advance(now: number) {
      start ??= now;
      const elapsed = now - start;
      const next = (startFrame + Math.round(elapsed * scene.fps / 1000)) % scene.frames;
      if (next !== frame.current) {
        frame.current = next;
        player.current?.draw(next);
      }
      raf = requestAnimationFrame(advance);
    }
    raf = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(raf);
  }, [loaded, moving, visible]);

  return (
    <section className="new-tab-scene" data-animated={rendererType ?? undefined}>
      <div className="scene-backdrop" aria-hidden="true">
        <picture>
          <source media="(orientation: portrait)" srcSet="/scene/tall-still.webp" />
          <img src="/scene/wide-still.webp" alt="" />
        </picture>
        <div className="scene-film" ref={surface} style={{ visibility: loaded ? "visible" : "hidden" }} />
      </div>
      <h1 className="scene-title">
        <span className="scene-title-art">
          <picture>
            <source media="(orientation: portrait)" srcSet="/scene/pod-guts-tall.webp" />
            <img src="/scene/pod-guts-wide.webp" alt="Pod Guts" fetchPriority="high" />
          </picture>
          <span className="scene-title-film" ref={titleSurface} aria-hidden="true" />
        </span>
      </h1>
      {(loaded || !requested) && <Button className="scene-playback" type="button" variant="ghost" size="icon-sm"
        aria-label={moving ? "Pause animation" : "Play animation"} title={moving ? "Pause animation" : "Play animation"}
        onClick={() => { setRequested(true); setMoving(!moving); }}>
        {moving ? <Pause /> : <Play />}
      </Button>}
    </section>
  );
}
