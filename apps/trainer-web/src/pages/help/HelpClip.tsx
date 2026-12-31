import { useEffect, useRef, useState } from "react";
import { Maximize2, Pause, Play, RotateCcw } from "lucide-react";
import type { Clip } from "../../help/clips";
import { Rich } from "./Rich";

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The whole video, fetched at once (each is well under 1 MB). Our host does not serve parts of
 * a file: Safari then refuses to play it, and other browsers can't jump to a step.
 */
function useWholeFile(src: string, onFail: () => void) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let here = true;
    let made: string | undefined;
    fetch(src)
      .then(async (response) => {
        const blob = await response.blob();
        // An address with no file answers with the app itself.
        if (!response.ok || !blob.type.startsWith("video/")) throw new Error("no video");
        if (!here) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      .catch(() => {
        if (here) onFail();
      });
    return () => {
      here = false;
      if (made) URL.revokeObjectURL(made);
    };
    // A page shows one video; its key changes with it.
  }, [src]);
  return url;
}

/**
 * A demo video beside its steps (D-WEB-52). The step being shown is marked, and pressing a
 * step goes to that moment. Silent: everything it says is in the steps.
 */
export function HelpClip({
  clip,
  title,
  steps,
  autoPlay,
}: {
  clip: Clip;
  title: string;
  steps: string[];
  autoPlay: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"ready" | "playing" | "paused" | "ended">("ready");
  const [failed, setFailed] = useState(false);
  const file = useWholeFile(clip.src, () => setFailed(true));
  /** Pressed before the video was here: where to start once it is. */
  const waiting = useRef<number | null>(autoPlay && !calm() ? 0 : null);
  const [time, setTime] = useState(0);
  const now = state === "ready" ? -1 : clip.marks.filter((mark) => time + 0.05 >= mark).length - 1;

  const play = () => {
    if (!file) {
      waiting.current ??= 0;
      return;
    }
    // A browser may refuse to start by itself; the play button is still there.
    video.current?.play()?.catch(() => setState((was) => (was === "playing" ? "paused" : was)));
  };
  const toggle = () => (state === "playing" ? video.current?.pause() : play());

  // Several times a second, so a step lights up when it happens and not a moment later.
  useEffect(() => {
    if (state !== "playing") return;
    const tick = window.setInterval(() => setTime(video.current?.currentTime ?? 0), 100);
    return () => window.clearInterval(tick);
  }, [state]);

  function startAt(seconds: number) {
    const node = video.current;
    if (!node) return;
    if (!file) {
      waiting.current = seconds;
      return;
    }
    node.currentTime = seconds;
    setTime(seconds);
    play();
  }

  return (
    <div className="hb-watch">
      <div className={`hb-clip is-${state}`}>
        <video
          ref={video}
          src={file}
          poster={clip.poster}
          muted
          playsInline
          preload="auto"
          aria-label={`Demo video: ${title}`}
          onLoadedMetadata={() => {
            if (waiting.current !== null) startAt(waiting.current);
            waiting.current = null;
          }}
          onPlay={() => setState("playing")}
          onPause={() => setState((was) => (was === "ended" ? was : "paused"))}
          onEnded={() => setState("ended")}
          onError={() => setFailed(true)}
          onClick={toggle}
        />
        {failed ? (
          <p className="hb-clip-off">The video can’t play right now. The steps say the same.</p>
        ) : (
          <>
            {state === "playing" ? null : (
              <button type="button" className="hb-play" onClick={play}>
                {state === "ended" ? (
                  <RotateCcw size={22} strokeWidth={2} aria-hidden />
                ) : (
                  <Play size={22} strokeWidth={2} fill="currentColor" aria-hidden />
                )}
                <span className="sr-only">{state === "ended" ? "Play again" : "Play video"}</span>
              </button>
            )}
            {state === "ready" ? null : (
              <div className="hb-bar">
                <button type="button" onClick={toggle}>
                  {state === "playing" ? (
                    <Pause size={16} fill="currentColor" strokeWidth={0} aria-hidden />
                  ) : (
                    <Play size={16} fill="currentColor" strokeWidth={0} aria-hidden />
                  )}
                  <span className="sr-only">{state === "playing" ? "Pause" : "Play"}</span>
                </button>
                <span className="hb-track" aria-hidden="true">
                  <span style={{ transform: `scaleX(${Math.min(1, time / clip.seconds)})` }} />
                </span>
                {document.fullscreenEnabled ? (
                  <button type="button" onClick={() => void video.current?.requestFullscreen()}>
                    <Maximize2 size={16} strokeWidth={2} aria-hidden />
                    <span className="sr-only">Full screen</span>
                  </button>
                ) : null}
              </div>
            )}
          </>
        )}
      </div>
      <ol className="hb-steps" aria-label="Steps">
        {steps.map((step, index) => (
          <li
            key={step}
            className={index < now || state === "ended" ? "is-done" : index === now ? "is-now" : undefined}
          >
            <button type="button" onClick={() => startAt(clip.marks[index] ?? 0)} disabled={failed}>
              <Rich text={step} />
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
