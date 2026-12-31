import times from "./clipTimes.json";

/** Demo videos: filmed by scripts/film-help.mjs on the demo account, never by hand. */
export type ClipId = keyof typeof times;

export type Clip = {
  id: ClipId;
  src: string;
  poster: string;
  /** How long it runs. */
  seconds: number;
  /** When each step of the topic starts, in seconds. */
  marks: number[];
};

export function helpClip(id: ClipId): Clip {
  return { id, src: `/help/${id}.mp4`, poster: `/help/${id}.webp`, ...times[id] };
}
