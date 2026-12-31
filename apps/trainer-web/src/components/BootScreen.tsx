import { LogoLoader } from "./ui/LogoLoader";
import "./boot-screen.css";

/** The whole window, for the moment before we know who is signed in. */
export function BootScreen() {
  return (
    <main className="boot" role="status" aria-busy="true">
      <LogoLoader size={104} />
      <span className="boot-name" aria-hidden="true">
        FitBud
      </span>
      <span className="sr-only">Loading FitBud…</span>
    </main>
  );
}
