import { BootScreen } from "../components/BootScreen";
import { NotFoundState } from "../components/StatePanels";
import { useAuth } from "../auth/AuthProvider";
import { AppShell } from "../layout/AppShell";
import { OfflineBanner } from "../components/OfflineBanner";

/**
 * Frame 185 — unknown route. When signed in, render inside the shell so the
 * card matches the locked frame (catch-all in App.tsx sits outside RequireAuth).
 */
export function NotFoundPage() {
  const { me, loading } = useAuth();
  const card = (
    <div className="state-card-mount page" data-testid="screen-TW-33">
      <NotFoundState
        message="The link may be old, or the page has moved. Check the address or start again from Home."
        backTo="/"
        backLabel="Go to Home"
      />
    </div>
  );

  if (loading) {
    return <BootScreen />;
  }

  if (me?.permittedRoles.includes("trainer")) {
    return (
      <AppShell>
        <OfflineBanner />
        {card}
      </AppShell>
    );
  }

  return <main className="state-card-mount">{card}</main>;
}
