import { LogoLockup } from "./ui/LogoLockup";
import "./boot-screen.css";

/** The whole window, for the moment before we know who is signed in. */
export function BootScreen() {
  return (
    <main className="boot" role="status" aria-busy="true">
      <LogoLockup />
      <span className="boot-bar" aria-hidden="true" />
      <span className="sr-only">Loading FitBud…</span>
    </main>
  );
}
