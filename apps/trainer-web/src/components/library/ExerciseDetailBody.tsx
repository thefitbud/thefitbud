import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Dumbbell } from "lucide-react";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import type {
  ExerciseLibraryDetailResponse,
  ExerciseLibraryItem,
  ExerciseLibraryRelated,
} from "@fitbud/contracts";
import { labelFor } from "@fitbud/core";
import { apiClient, resolveApiUrl } from "../../lib/api";
import { LibraryThumb, Pill } from "../ui";
import "./ExerciseDetail.css";

/**
 * Exercise detail content (Z14-52, D-W14-51), shared by the Library page and the builder side
 * panel. Every value comes from `GET /libraries/exercises/:id`; a section with no data is left out.
 * No credit line here (D-W14-53): drawings are credited on the Credits and licences page.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function exerciseDetailPath(id: string): string {
  return `/library/exercises/${encodeURIComponent(id)}`;
}

export type ExerciseDetailState =
  | { status: "loading" }
  | { status: "ready"; detail: ExerciseLibraryDetailResponse }
  | { status: "missing" }
  | { status: "error"; message: string };

/** Loads one exercise. A malformed id or a 404 is "missing"; anything else is a friendly error. */
export function useExerciseDetail(id: string | undefined): {
  state: ExerciseDetailState;
  reload: () => void;
} {
  const [state, setState] = useState<ExerciseDetailState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!id || !UUID.test(id)) {
      setState({ status: "missing" });
      return;
    }
    let live = true;
    // Reading the same exercise again keeps it on the page meanwhile.
    setState((current) =>
      current.status === "ready" && current.detail.item.id === id ? current : { status: "loading" },
    );
    apiClient
      .getExerciseLibraryDetail(id)
      .then((detail) => {
        if (live) setState({ status: "ready", detail });
      })
      .catch((err: unknown) => {
        if (!live) return;
        if (err instanceof ApiClientError && err.status === 404) {
          setState({ status: "missing" });
          return;
        }
        setState({
          status: "error",
          message: userFacingMessage(err, { fallback: "Could not load this exercise." }),
        });
      });
    return () => {
      live = false;
    };
  }, [id, attempt]);

  return { state, reload };
}

/** "Quads", "Abs, adductors, lower back": stored keys humanised, first letter capital only. */
export function humanList(namespace: "body_part" | "equipment", values: readonly string[]): string {
  return values
    .map((value, index) => {
      const label = labelFor(namespace, value);
      return index === 0 ? label : label.charAt(0).toLowerCase() + label.slice(1);
    })
    .join(", ");
}

/** Source, main muscle and equipment chips under the title. */
export function ExerciseChips({ item }: { item: ExerciseLibraryItem }) {
  return (
    <div className="exd-chips" data-testid="exercise-detail-chips">
      <Pill tone={item.ownership === "trainer" ? "coach" : "neutral"}>
        {item.ownership === "trainer" ? "You" : "FitBud"}
      </Pill>
      {item.primaryMuscles.map((value) => (
        <Pill key={`m-${value}`} tone="neutral">
          {labelFor("body_part", value)}
        </Pill>
      ))}
      {item.equipment.map((value) => (
        <Pill key={`e-${value}`} tone="neutral">
          {labelFor("equipment", value)}
        </Pill>
      ))}
    </div>
  );
}

function Drawings({ item }: { item: ExerciseLibraryItem }) {
  const [failed, setFailed] = useState(false);
  const media = (item.media ?? []).slice(0, 2);
  // A drawing that fails to load reads as "no drawing", never a broken image.
  if (media.length === 0 || failed) {
    return (
      <section className="exd-card" aria-labelledby="exd-draw" data-testid="exercise-detail-drawings">
        <h2 id="exd-draw" className="sr-only">
          How it looks
        </h2>
        <div className="exd-empty-draw" data-testid="exercise-detail-no-drawing">
          <Dumbbell className="exd-empty-icon" strokeWidth={1.6} aria-hidden="true" />
          <span>No drawing for this exercise yet</span>
        </div>
      </section>
    );
  }
  const captions = media.length === 2 ? ["Start", "End"] : [null];
  const alts = media.length === 2 ? ["start position", "end position"] : ["position"];
  return (
    <section className="exd-card" aria-labelledby="exd-draw" data-testid="exercise-detail-drawings">
      <h2 id="exd-draw" className="sr-only">
        How it looks
      </h2>
      <div className={media.length === 2 ? "exd-frames" : "exd-frames is-single"}>
        {media.map((entry, index) => (
          <figure key={entry.id}>
            <div className="exd-img">
              <img
                src={resolveApiUrl(entry.url)}
                alt={`${item.name}, ${alts[index]}`}
                loading={index === 0 ? "eager" : "lazy"}
                decoding="async"
                onError={() => setFailed(true)}
              />
            </div>
            {captions[index] ? <figcaption>{captions[index]}</figcaption> : null}
          </figure>
        ))}
      </div>
    </section>
  );
}

const RELATED_GROUPS = [
  { key: "easier", label: "Easier" },
  { key: "harder", label: "Harder" },
  { key: "swapFor", label: "Swap for" },
] as const;

function RelatedRow({
  related,
  onOpen,
}: {
  related: ExerciseLibraryRelated;
  onOpen?: (id: string) => void;
}) {
  const inner = (
    <>
      <LibraryThumb name={related.name} thumbnailUrl={related.thumbnailUrl} />
      <span className="exd-rel-name">{related.name}</span>
      <ChevronRight className="exd-chev" size={16} strokeWidth={1.75} aria-hidden="true" />
    </>
  );
  return onOpen ? (
    <button type="button" className="exd-rel-row" onClick={() => onOpen(related.id)}>
      {inner}
    </button>
  ) : (
    <Link className="exd-rel-row" to={exerciseDetailPath(related.id)}>
      {inner}
    </Link>
  );
}

function Details({ item }: { item: ExerciseLibraryItem }) {
  const rows: Array<[string, string]> = [];
  if (item.primaryMuscles.length > 0) rows.push(["Main muscle", humanList("body_part", item.primaryMuscles)]);
  if (item.secondaryMuscles.length > 0) rows.push(["Also works", humanList("body_part", item.secondaryMuscles)]);
  if (item.equipment.length > 0) rows.push(["Equipment", humanList("equipment", item.equipment)]);
  if (rows.length === 0) return null;
  return (
    <section className="exd-card" aria-labelledby="exd-details">
      <h2 id="exd-details">Details</h2>
      <dl className="exd-facts">
        {rows.map(([term, value]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function BulletCard({ id, title, items, className }: { id: string; title: string; items: string[]; className?: string }) {
  if (items.length === 0) return null;
  return (
    <section className={`exd-card ${className ?? ""}`.trim()} aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <ul className="exd-plain">
        {items.map((text, index) => (
          <li key={`${index}-${text}`}>{text}</li>
        ))}
      </ul>
    </section>
  );
}

/**
 * About text (D-W14-55): the real description when there is one, otherwise the
 * exercise's own instructions, unless those are just the numbered steps again
 * (the steps section already shows them). The duplicate check is strict: after
 * trimming, instructions start with "1. " + the first step, or equal the steps joined.
 */
function aboutText(detail: ExerciseLibraryDetailResponse): string | null {
  const description = detail.description?.trim();
  if (description) return description;
  const instructions = detail.item.instructions?.trim();
  if (!instructions) return null;
  const [first] = detail.steps;
  if (first !== undefined) {
    const numbered = detail.steps.map((step, i) => `${i + 1}. ${step}`);
    const startsWithSteps = instructions.startsWith(`1. ${first.trim()}`);
    const sameAsSteps = [
      detail.steps.join(" "),
      detail.steps.join("\n"),
      numbered.join(" "),
      numbered.join("\n"),
    ].some((joined) => joined.trim() === instructions);
    if (startsWithSteps || sameAsSteps) return null;
  }
  return instructions;
}

/**
 * `layout="page"`: main column plus a 360 px rail (drops under the main column at 1180 and below).
 * `layout="panel"`: one column for the 540 px builder panel. `onOpenRelated` swaps related links
 * for buttons so the panel can switch exercise without leaving the builder.
 */
export function ExerciseDetailBody({
  detail,
  layout = "page",
  onOpenRelated,
}: {
  detail: ExerciseLibraryDetailResponse;
  layout?: "page" | "panel";
  onOpenRelated?: (id: string) => void;
}) {
  const { item, steps, cues, mistakes, related } = detail;
  const groups = RELATED_GROUPS.filter((group) => related[group.key].length > 0);
  const about = aboutText(detail);
  const hasCuesOrMistakes = cues.length > 0 || mistakes.length > 0;
  return (
    <div className={`exd-body is-${layout}`} data-testid="exercise-detail-body">
      <div className="exd-col">
        <Drawings item={item} />
        {about ? (
          <section className="exd-card" aria-labelledby="exd-about">
            <h2 id="exd-about">About</h2>
            <p>{about}</p>
          </section>
        ) : null}
        {steps.length > 0 ? (
          <section className="exd-card" aria-labelledby="exd-steps">
            <h2 id="exd-steps">How to do it</h2>
            <ol className="exd-steps">
              {steps.map((text, index) => (
                <li key={`${index}-${text}`}>{text}</li>
              ))}
            </ol>
          </section>
        ) : null}
        {hasCuesOrMistakes ? (
          <div className="exd-two">
            <BulletCard id="exd-cues" title="Coaching cues" items={cues} />
            <BulletCard id="exd-mistakes" title="Common mistakes" items={mistakes} />
          </div>
        ) : null}
      </div>
      <aside className="exd-col exd-rail" aria-label="Exercise details">
        <Details item={item} />
        {groups.length > 0 ? (
          <section className="exd-card exd-rel" aria-labelledby="exd-related" data-testid="exercise-detail-related">
            <h2 id="exd-related">Related exercises</h2>
            {groups.map((group) => (
              <div key={group.key} className="exd-rel-group">
                <h3>{group.label}</h3>
                {related[group.key].map((entry) => (
                  <RelatedRow key={entry.id} related={entry} onOpen={onOpenRelated} />
                ))}
              </div>
            ))}
          </section>
        ) : null}
      </aside>
    </div>
  );
}
