import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button, LogoLoader } from "../components/ui";
import { useDialog } from "../components/ui/useDialog";
import { useGreeting } from "../auth/greeting";
import { TOUR_STOPS, type TourPlace } from "./stops";
import { goToStop, markTourSeen, tourSeen, useTour } from "./tourStore";
import "./tour.css";

/** The page has settled by then; the offer must not land on top of loading cards. */
const OFFER_AFTER_MS = 900;
/** A page that takes longer than this gets its words without the light. */
const FIND_FOR_MS = 3000;
const LIGHT_PAD = 8;
const CARD_GAP = 14;
const EDGE = 12;

type Light = { top: number; left: number; width: number; height: number; radius: string };

/**
 * The first look around (D-WEB-52). A light moves over the trainer's own pages and a card
 * says what each part does when it is pressed. It is offered once, on Home, can be left at
 * any stop, and Help starts it again.
 */
export function Tour({ firstName }: { firstName: string | null }) {
  const at = useTour();
  const { pathname } = useLocation();
  const greeting = useGreeting();

  useEffect(() => {
    if (at !== null || pathname !== "/" || greeting || tourSeen()) return;
    const offer = window.setTimeout(() => {
      // Something the trainer opened comes first; the offer waits for the next visit.
      if (!document.querySelector('[role="dialog"]')) goToStop("welcome");
    }, OFFER_AFTER_MS);
    return () => window.clearTimeout(offer);
  }, [at, pathname, greeting]);

  if (at === null) return null;
  return at === "welcome" ? <Welcome firstName={firstName} /> : <Stops at={at} />;
}

function leave() {
  markTourSeen();
  goToStop(null);
}

function Welcome({ firstName }: { firstName: string | null }) {
  const card = useRef<HTMLDivElement>(null);
  useDialog(true, leave, card);
  return (
    <div className="tour is-welcome">
      <div
        ref={card}
        className="tour-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-text"
        tabIndex={-1}
        data-testid="tour-welcome"
      >
        <LogoLoader size={72} once />
        <h2 id="tour-title">{firstName ? `Welcome to FitBud, ${firstName}` : "Welcome to FitBud"}</h2>
        <p id="tour-text">
          Take a one-minute look around. Eight short stops show what each part does. Nothing is
          changed or sent.
        </p>
        <div className="tour-acts">
          <Button variant="quiet" onClick={leave}>
            Skip
          </Button>
          <Button onClick={() => goToStop(0)}>Show me around</Button>
        </div>
      </div>
    </div>
  );
}

function Stops({ at }: { at: number }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const card = useRef<HTMLDivElement>(null);
  const [found, setFound] = useState<{ stop: number; place: TourPlace; light: Light | null } | null>(
    null,
  );
  const stop = TOUR_STOPS[at];
  const last = at === TOUR_STOPS.length - 1;

  const finish = useCallback(() => {
    leave();
    navigate("/");
  }, [navigate]);
  useDialog(true, leave, card);

  const arrived = stop ? pathname === stop.path : false;
  useEffect(() => {
    if (stop && !arrived) navigate(stop.path);
    // Only when the stop changes: a redirect on the way must not start a loop.
  }, [at]);

  // Waits for the stop's own part to be on the page and to stop moving, then follows it.
  useEffect(() => {
    if (!stop || !arrived) return;
    const from = performance.now();
    let before = "";
    let settled = false;
    const look = window.setInterval(() => {
      const hit = findPlace(stop.places);
      if (!hit) {
        if (!settled && performance.now() - from > FIND_FOR_MS) {
          settled = true;
          setFound({ stop: at, place: stop.places[stop.places.length - 1]!, light: null });
        }
        return;
      }
      if (!settled) hit.node.scrollIntoView?.({ block: "nearest" });
      const light = lightOver(hit.node);
      const now = JSON.stringify([hit.place.target, light]);
      const still = now === before;
      before = now;
      if (still && !settled) {
        settled = true;
        setFound({ stop: at, place: hit.place, light });
      } else if (settled && !still) {
        setFound({ stop: at, place: hit.place, light });
      }
    }, 60);
    return () => window.clearInterval(look);
  }, [at, stop, arrived]);

  // The card keeps the last words until the next part is found, so nothing blinks.
  const shown = found ? TOUR_STOPS[found.stop] : undefined;
  const ready = found?.stop === at;

  useLayoutEffect(() => {
    if (card.current && found) placeCard(card.current, found.light);
  }, [found]);

  // The first thing to press at every stop is Next, also from the keyboard.
  useEffect(() => {
    if (ready) card.current?.querySelector<HTMLElement>("[data-tour-next]")?.focus({ preventScroll: true });
  }, [ready, at]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "ArrowRight" && !last) goToStop(at + 1);
      else if (event.key === "ArrowLeft" && at > 0) goToStop(at - 1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [at, last]);

  return (
    <div className="tour" data-testid="tour" data-stop={stop?.id}>
      <div
        className={found?.light ? "tour-light" : "tour-light is-off"}
        style={
          found?.light
            ? {
                top: found.light.top,
                left: found.light.left,
                width: found.light.width,
                height: found.light.height,
                borderRadius: found.light.radius,
              }
            : undefined
        }
        aria-hidden="true"
      />
      <div
        ref={card}
        className={found ? "tour-card" : "tour-card is-coming"}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-text"
        aria-busy={ready ? undefined : true}
        tabIndex={-1}
      >
        <div key={shown?.id ?? "coming"} className="tour-words" aria-live="polite">
          <h2 id="tour-title">{found?.place.title ?? "One moment"}</h2>
          <p id="tour-text">{found?.place.text ?? "Opening the first stop."}</p>
        </div>
        <div className="tour-foot">
          <ol className="tour-dots" aria-label={`Stop ${at + 1} of ${TOUR_STOPS.length}`}>
            {TOUR_STOPS.map((one, index) => (
              <li
                key={one.id}
                className={index < at ? "is-done" : index === at ? "is-now" : undefined}
              />
            ))}
          </ol>
          {last ? null : (
            <Button variant="quiet" size="sm" onClick={leave}>
              Skip
            </Button>
          )}
          {at > 0 ? (
            <Button variant="secondary" size="sm" onClick={() => goToStop(at - 1)}>
              Back
            </Button>
          ) : null}
          <Button
            size="sm"
            data-tour-next=""
            onClick={() => (last ? finish() : goToStop(at + 1))}
          >
            {last ? "Finish" : "Next"}
          </Button>
        </div>
      </div>
    </div>
  );
}

function findPlace(places: TourPlace[]) {
  if (document.querySelector("#main .settle.is-waiting")) return null;
  for (const place of places) {
    const node = document.querySelector<HTMLElement>(place.target);
    const box = node?.getBoundingClientRect();
    if (node && box && box.width > 0 && box.height > 0) return { node, place };
  }
  return null;
}

/** The light is a little larger than the part, and never runs off the window. */
function lightOver(node: HTMLElement): Light {
  const box = node.getBoundingClientRect();
  const top = Math.max(EDGE / 2, box.top - LIGHT_PAD);
  const left = Math.max(EDGE / 2, box.left - LIGHT_PAD);
  const right = Math.min(window.innerWidth - EDGE / 2, box.right + LIGHT_PAD);
  const bottom = Math.min(window.innerHeight - EDGE / 2, box.bottom + LIGHT_PAD);
  const own = Number.parseFloat(getComputedStyle(node).borderTopLeftRadius) || 16;
  const height = Math.max(0, bottom - top);
  return {
    top,
    left,
    width: Math.max(0, right - left),
    height,
    radius: `${Math.min(own + LIGHT_PAD, height / 2)}px`,
  };
}

/** Beside the light where there is room: under it, over it, or next to it. */
function placeCard(card: HTMLElement, light: Light | null) {
  const { innerWidth, innerHeight } = window;
  const width = card.offsetWidth;
  const height = card.offsetHeight;
  let top = (innerHeight - height) / 2;
  let left = (innerWidth - width) / 2;
  if (light) {
    const under = light.top + light.height + CARD_GAP;
    const over = light.top - CARD_GAP - height;
    const after = light.left + light.width + CARD_GAP;
    const before = light.left - CARD_GAP - width;
    left = light.left;
    if (under + height <= innerHeight - EDGE) top = under;
    else if (over >= EDGE) top = over;
    else if (after + width <= innerWidth - EDGE || before >= EDGE) {
      left = after + width <= innerWidth - EDGE ? after : before;
      top = light.top;
    } else {
      // The part fills the window: the card lies on its lower edge.
      top = innerHeight - height - EDGE * 2;
      left = (innerWidth - width) / 2;
    }
  }
  card.style.left = `${clamp(left, EDGE, innerWidth - width - EDGE)}px`;
  card.style.top = `${clamp(top, EDGE, innerHeight - height - EDGE)}px`;
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high));
