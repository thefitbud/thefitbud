import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { userFacingMessage } from "@fitbud/api-client";
import { normalizeWhatsappE164 } from "@fitbud/core";
import {
  Check,
  ClipboardCheck,
  ClipboardList,
  Dumbbell,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { BrandMark } from "../components/BrandMark";
import { Button } from "../components/Button";
import { AddClientForm } from "../components/invite/AddClientForm";
import { apiClient } from "../lib/api";
import { intakeFormName } from "../lib/intakeFormName";
import { stage1Api } from "../lib/stage1-api";
import "./AddClientPage.css";
import "./WelcomePage.css";
import { formatTimeZone } from "./client-settings/clientSettingsFormat";

const DRAFT_KEY = "fitbud.welcome.draft";

const STEPS = [
  { n: 1, title: "Your coaching profile" },
  { n: 2, title: "Your starting templates" },
  { n: 3, title: "Invite your first client" },
] as const;

type StarterKind = "workout" | "nutrition" | "intake" | "checkin";

/** What each kind is for. The names below each come from the trainer's real library. */
const STARTER_KINDS: {
  kind: StarterKind;
  one: string;
  many: string;
  tile: string;
  Icon: LucideIcon;
}[] = [
  { kind: "workout", one: "workout plan", many: "workout plans", tile: "", Icon: Dumbbell },
  { kind: "nutrition", one: "meal plan", many: "meal plans", tile: " is-meal", Icon: UtensilsCrossed },
  { kind: "intake", one: "intake form", many: "intake forms", tile: " is-info", Icon: ClipboardList },
  { kind: "checkin", one: "check-in form", many: "check-in forms", tile: " is-info", Icon: ClipboardCheck },
];

type Starters = Record<StarterKind, string[]>;

/** FitBud's own templates, by kind. A kind that fails to load is left out. */
async function loadStarters(): Promise<Starters> {
  const [plans, intakes, checkins] = await Promise.allSettled([
    apiClient.listPlanTemplates({ scope: "bases", limit: 50 }),
    apiClient.listOnboardingFormTemplates({ limit: 50 }),
    apiClient.listCheckinFormTemplates({ scope: "bases", limit: 50 }),
  ]);
  const plansOf = (type: string) =>
    plans.status === "fulfilled"
      ? plans.value.items
          .filter((t) => t.ownership === "global" && t.templateType === type)
          .map((t) => t.title)
      : [];
  return {
    workout: plansOf("workout"),
    nutrition: plansOf("nutrition"),
    intake:
      intakes.status === "fulfilled"
        ? intakes.value.items
            .filter((t) => t.ownership === "global")
            .map(intakeFormName)
        : [],
    checkin:
      checkins.status === "fulfilled"
        ? checkins.value.items
            .filter((t) => t.ownership === "global")
            .map((t) => t.name)
        : [],
  };
}

type Draft = {
  step: number;
  displayName: string;
  whatsapp: string;
  timezone: string;
};

function loadDraft(): Draft | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Draft;
  } catch {
    return null;
  }
}

/** Frame 125: "India Standard Time (IST) · detected" — never raw IANA in the control. */
function timezoneOptionLabel(iana: string, detected: string): string {
  const base = formatTimeZone(iana);
  return iana === detected ? `${base} · detected` : base;
}

export function WelcomePage() {
  const { me, refreshMe } = useAuth();
  const [params] = useSearchParams();
  const capturePreview =
    import.meta.env.DEV && params.get("capture") === "welcome";
  const draft = loadDraft();
  const detectedZone = useMemo(
    () =>
      me?.timezone ??
      (typeof Intl !== "undefined"
        ? Intl.DateTimeFormat().resolvedOptions().timeZone
        : "Asia/Kolkata"),
    [me?.timezone],
  );
  const [step, setStep] = useState(draft?.step ?? 1);
  const [displayName, setDisplayName] = useState(
    draft?.displayName ?? me?.trainerProfile?.displayName ?? "",
  );
  const [whatsapp, setWhatsapp] = useState(() => {
    if (draft?.whatsapp) return draft.whatsapp;
    const raw = me?.trainerProfile?.whatsappE164 ?? "";
    return raw.replace(/^\+?91/, "");
  });
  const [timezone, setTimezone] = useState(
    draft?.timezone ?? detectedZone,
  );
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  const [starters, setStarters] = useState<Starters | null>(null);
  const [invited, setInvited] = useState(false);

  useEffect(() => {
    sessionStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({ step, displayName, whatsapp, timezone }),
    );
  }, [step, displayName, whatsapp, timezone]);

  useEffect(() => {
    if (step !== 2) return;
    let cancelled = false;
    void loadStarters().then((next) => {
      if (!cancelled) setStarters(next);
    });
    return () => {
      cancelled = true;
    };
  }, [step]);

  const [started] = useState(
    () => !me?.trainerProfile?.displayName || Boolean(draft),
  );

  const timezoneChoices = useMemo(() => {
    const set = new Set<string>(["Asia/Kolkata", detectedZone, timezone]);
    return [...set].filter(Boolean);
  }, [detectedZone, timezone]);

  if (me?.trainerProfile?.displayName && !capturePreview && !started && !done) {
    return <Navigate to="/" replace />;
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setFieldError(null);
    const digits = whatsapp.trim();
    let normalized: string | null = null;
    if (digits) {
      normalized = normalizeWhatsappE164(
        digits.startsWith("+") ? digits : `+91${digits.replace(/\D/g, "")}`,
      );
      if (!normalized) {
        setFieldError("Enter a valid 10-digit Indian mobile number.");
        setSaving(false);
        return;
      }
    }
    try {
      await stage1Api.updateTrainerProfile({
        displayName: displayName.trim(),
        whatsappE164: normalized,
        timezone,
      });
      await refreshMe();
      setStep(2);
    } catch (err) {
      setError(
        userFacingMessage(err, { fallback: "Could not save profile." }),
      );
    } finally {
      setSaving(false);
    }
  }

  function clearDraft() {
    sessionStorage.removeItem(DRAFT_KEY);
  }

  function finish() {
    clearDraft();
    setDone(true);
  }

  if (done) {
    return (
      <main className="welcome-shell" data-testid="screen-TW-02">
        <div className="welcome-done" data-testid="welcome-done">
          <BrandMark size={40} />
          <h1>You&apos;re set</h1>
          <p>FitBud will show you who needs attention here.</p>
          <Link className="button-primary" to="/">
            Go to Home
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="welcome-shell" data-testid="screen-TW-02">
      <header className="welcome-top">
        <div className="welcome-brand">
          <BrandMark size={28} />
          <span>FitBud</span>
        </div>
        {step > 1 ? (
          <p className="welcome-draft-note">
            Profile saved
            <span className="welcome-draft-more"> · you can do the rest later</span>
          </p>
        ) : null}
      </header>

      <div className="welcome-main">
        <ol className="welcome-stepper" aria-label="Onboarding progress">
          {STEPS.map((s) => {
            const state =
              step > s.n ? "is-done" : step === s.n ? "is-active" : "";
            return (
              <li key={s.n} className={`welcome-stepper-item ${state}`.trim()}>
                <div className="welcome-stepper-label">
                  <span className="welcome-stepper-num" aria-hidden="true">
                    {step > s.n ? <Check size={14} strokeWidth={2.5} /> : s.n}
                  </span>
                  <span className="welcome-stepper-title">{s.title}</span>
                </div>
                <div className="welcome-stepper-rail" />
              </li>
            );
          })}
        </ol>

        {step === 1 ? (
          <form className="welcome-step-block" onSubmit={saveProfile}>
            <div className="welcome-card welcome-stack">
              <p className="welcome-kicker">Step 1 of 3</p>
              <h1>Your coaching profile</h1>
              <p className="welcome-lede">This is what your clients see.</p>

              <label className="field">
                <span>Display name</span>
                <span className="input-shell">
                  <input
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    autoComplete="name"
                  />
                </span>
                <span className="welcome-field-hint">
                  Shown to clients in the app and in reminders.
                </span>
              </label>

              <label className="field">
                <span>WhatsApp number</span>
                <span className="input-shell">
                  <span className="phone-prefix">+91</span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    placeholder="98765 43210"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    autoComplete="tel-national"
                  />
                </span>
                {fieldError ? (
                  <span className="form-error" role="alert">
                    {fieldError}
                  </span>
                ) : (
                  <span className="welcome-field-hint">
                    Used for your clients&apos; Ask coach links.
                  </span>
                )}
              </label>

              <label className="field">
                <span>Time zone</span>
                <span className="input-shell">
                  <select
                    required
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    aria-label="Time zone"
                  >
                    {timezoneChoices.map((z) => (
                      <option key={z} value={z}>
                        {timezoneOptionLabel(z, detectedZone)}
                      </option>
                    ))}
                  </select>
                </span>
              </label>

              {error ? (
                <p className="form-error" role="alert">
                  {error}
                </p>
              ) : null}
              <div className="welcome-actions">
                <Button type="submit" variant="primary" disabled={saving}>
                  {saving ? "Saving…" : "Continue"}
                </Button>
              </div>
            </div>
          </form>
        ) : null}

        {step === 2 ? (
          <div className="welcome-step-block">
            <div className="welcome-card">
              <p className="welcome-kicker">Step 2 of 3</p>
              <h1>Your starting templates</h1>
              <p className="welcome-lede">
                Ready to use for any client. Copy one to make it your own.
              </p>
              <ul className="welcome-template-grid" aria-busy={starters === null}>
                {STARTER_KINDS.map(({ kind, one, many, tile, Icon }) => {
                  const names = starters?.[kind] ?? [];
                  return (
                    <li key={kind} className="welcome-template-card">
                      <span className={`ui-tile${tile}`} aria-hidden="true">
                        <Icon strokeWidth={1.75} />
                      </span>
                      <div>
                        <h2>
                          {names.length > 0
                            ? `${names.length} ${names.length === 1 ? one : many}`
                            : `${many.charAt(0).toUpperCase()}${many.slice(1)}`}
                        </h2>
                        {names.length > 0 ? (
                          <ul className="welcome-template-names">
                            {names.slice(0, 3).map((name) => (
                              <li key={name}>{name}</li>
                            ))}
                            {names.length > 3 ? (
                              <li>and {names.length - 3} more</li>
                            ) : null}
                          </ul>
                        ) : (
                          <p className="welcome-template-meta">
                            {starters === null
                              ? "Loading…"
                              : "You'll find these under Templates."}
                          </p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div className="welcome-actions">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setStep(1)}
                >
                  Back
                </Button>
                <Button type="button" variant="primary" onClick={() => setStep(3)}>
                  Continue
                </Button>
              </div>
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="welcome-step-block">
            <div className="welcome-card welcome-stack">
              <p className="welcome-kicker">Step 3 of 3</p>
              <h1>{invited ? "Send the invite" : "Invite your first client"}</h1>
              {invited ? null : (
                <p className="welcome-lede">
                  They&apos;ll get a link to join and fill their intake.
                </p>
              )}
              <AddClientForm
                embedded
                onPhaseChange={(phase) => setInvited(phase === "success")}
                leadingActions={
                  <>
                    <button
                      type="button"
                      className="link welcome-skip"
                      onClick={finish}
                    >
                      Skip for now
                    </button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setStep(2)}
                    >
                      Back
                    </Button>
                  </>
                }
              />
              {invited ? (
                <div className="welcome-actions">
                  <Link className="button-primary" to="/" onClick={clearDraft}>
                    Go to Home
                  </Link>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </main>
  );
}
