import { useEffect, useRef, useState } from "react";
import { LogoLoader } from "../components/ui/LogoLoader";
import { endGreeting, useGreeting, type Greeting } from "./greeting";
import "./SignInCurtain.css";

/** Long enough to read the greeting; the page behind it is loading meanwhile. */
const SHORTEST_MS = 1150;
/** After this the page shows, loaded or not. */
const LONGEST_MS = 2100;
const PART_MS = 660;

/** A page to show: the app's, or one before it (Welcome, the agreement, a client's account). */
const ARRIVED =
  '#main, .welcome-shell, .centered-status, [data-testid="agreement"], [data-testid="whatsapp-required"]';
const STILL_LOADING =
  '#main [aria-busy="true"], #main [data-loading], #main .settle.is-waiting';

/**
 * The moment after signing in (D-WEB-51). The navy half of the sign-in page grows over
 * the window and greets the trainer, then shrinks into the sidebar with the page ready
 * behind it. It only covers time the page needs to load, and never takes a click.
 */
export function SignInCurtain() {
  const greeting = useGreeting();
  return greeting ? <Curtain key={greeting.id} greeting={greeting} /> : null;
}

function Curtain({ greeting }: { greeting: Greeting }) {
  const box = useRef<HTMLDivElement>(null);
  const [parting, setParting] = useState(false);

  useEffect(() => {
    if (parting) {
      const done = window.setTimeout(endGreeting, PART_MS);
      return () => window.clearTimeout(done);
    }
    const from = performance.now();
    const look = window.setInterval(() => {
      const waited = performance.now() - from;
      const ready = document.querySelector(ARRIVED) && !document.querySelector(STILL_LOADING);
      if (waited < SHORTEST_MS || (!ready && waited < LONGEST_MS)) return;
      const side = document.querySelector<HTMLElement>(".shell-side");
      const width = side?.getBoundingClientRect();
      // Where there is no sidebar beside the page, the curtain goes up instead.
      if (width && width.width > 0 && width.left >= 0) {
        box.current?.style.setProperty("--side", `${width.width}px`);
        box.current?.setAttribute("data-into", "side");
      }
      setParting(true);
    }, 50);
    return () => window.clearInterval(look);
  }, [parting]);

  return (
    <div
      ref={box}
      className={parting ? "curtain is-parting" : "curtain"}
      data-testid="sign-in-curtain"
      aria-hidden="true"
    >
      <div className="curtain-navy" />
      <div className="curtain-words">
        <LogoLoader size={132} onNavy once />
        <p>{greeting.name ? `Welcome back, ${greeting.name}` : "Welcome to FitBud"}</p>
      </div>
    </div>
  );
}
