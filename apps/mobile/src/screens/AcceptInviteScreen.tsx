import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import * as Linking from "expo-linking";
import { ApiClientError } from "@fitbud/api-client";
import { LEGAL_AGREEMENT_COPY, legalAgreementsDue } from "@fitbud/core";
import { useAuth } from "../auth/AuthProvider";
import { allTicked, type AgreementTicks } from "../components/AgreementBoxes";
import {
  INVITE_PROOF_COPY,
  authErrorCopy,
  inviteGone,
  isOtpRejected,
  mismatchedResponseCopy,
  type InviteGone,
} from "../lib/authErrors";
import { pickSessionRefresh } from "../lib/api";
import {
  NO_INVITE,
  inviteFromPaste,
  inviteParamsFromUrl,
  type InviteLinkParams,
} from "../lib/inviteLink";
import { reportError } from "../lib/reportError";
import { stage1Api } from "../lib/stage1Api";
import { useHardwareBack } from "../lib/useHardwareBack";
import { BrandLoader } from "../motion/BrandDots";
import { StepPane, useStepSide } from "../motion/StepPane";
import { ThemeScope, createThemedStyles } from "../providers/ThemeProvider";
import { InviteDetailsPage } from "./invite/InviteDetailsPage";
import {
  InviteAccountPage,
  InviteCoachedPage,
  InviteCodePage,
  InviteGonePage,
  InviteJoiningPage,
  InviteVerifyPage,
} from "./invite/InvitePages";
import {
  coachFirstName,
  inviteFormErrors,
  type InviteForm,
  type InviteFormErrors,
} from "./invite/inviteForm";
import { useLegalDocument } from "./LegalDocumentScreen";

/** A second code can be asked for after this long. */
const RESEND_SECONDS = 60;

/** The steps, in order: a page comes in from the side of the one it follows. */
const STEPS = ["paste", "details", "verify", "joining", "account"] as const;
type Step = (typeof STEPS)[number];

type Coach = { name: string | null; loading: boolean };

type Props = {
  /** Signed out: to sign in, with the email that is known to have an account. */
  onBackToSignIn?: ((email?: string) => void) | undefined;
  /** Signed in with something to go back to: leave the invite. */
  onLeave?: (() => void) | undefined;
  initialToken?: string | undefined;
  initialEmail?: string | null;
  /** They typed or pasted it, so it is always answered, a used one included. */
  initialTyped?: boolean | undefined;
};

/**
 * Joining a coach from an invite (TR-02a, TR-02b): the invite is read first, so
 * one that is over says so at once; then the details, the emailed code, and the
 * account is made. Signed in already, only a name and the documents are asked.
 * An email that has an account signs in first, and the same invite opens again.
 */
function AcceptInviteScreenBody({
  onBackToSignIn,
  onLeave,
  initialToken,
  initialEmail,
  initialTyped = false,
}: Props = {}) {
  const styles = useStyles();
  const {
    api,
    refreshSession,
    signInWithToken,
    signOutKeepingLogs,
    keepInvite,
    claimLaunchInvite,
    inviteJoined,
    accessToken,
    me,
    errorMessage,
    clearError,
  } = useAuth();
  const s1 = useMemo(() => stage1Api(api), [api]);
  const legal = useLegalDocument();
  const signedIn = Boolean(accessToken);

  const [invite, setInvite] = useState<InviteLinkParams>(() => {
    const token = initialToken?.trim();
    if (!token) return NO_INVITE;
    const email = initialEmail?.trim() || null;
    return initialTyped ? { token, email, typed: true } : { token, email };
  });
  /** Whether the link that opened the app has been read; until then nothing is asked. */
  const [linkRead, setLinkRead] = useState(Boolean(invite.token));
  const [step, setStep] = useState<Step>("details");
  const [coach, setCoach] = useState<Coach>({ name: null, loading: Boolean(invite.token) });
  const [gone, setGone] = useState<InviteGone | null>(null);
  /** Another coach coaches them now, so this one has to wait (D-MFX1-51). */
  const [coachedBy, setCoachedBy] = useState<{ name: string | null } | null>(null);
  const over = Boolean(gone ?? coachedBy);

  const [form, setForm] = useState<InviteForm>({
    name: "",
    mobile: "",
    email: invite.email ?? "",
    password: "",
  });
  const [errors, setErrors] = useState<InviteFormErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [ticks, setTicks] = useState<AgreementTicks>({});
  const [busy, setBusy] = useState(false);

  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<{ copy: string; rejected: boolean } | null>(null);
  /** The email a code was last sent to, and the proof its code gave. */
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [proof, setProof] = useState<{ email: string; value: string } | null>(null);
  const [resendSeconds, setResendSeconds] = useState(0);
  /** One request at a time, whatever is tapped twice in the same frame. */
  const running = useRef(false);

  // A signed-in client is asked only for what is still open; anyone else for
  // every client document (docs/tasks/AGREE).
  const agreementItems = useMemo(
    () =>
      me?.permittedRoles.includes("trainee") && me.agreementsDue
        ? me.agreementsDue.filter((item) => item.role === "trainee")
        : legalAgreementsDue("trainee", []),
    [me],
  );

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = setTimeout(() => setResendSeconds((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendSeconds]);

  /** Start over with this invite. What the client typed about themselves stays. */
  const open = useCallback((next: InviteLinkParams) => {
    setInvite(next);
    setForm((was) => ({ ...was, email: next.email ?? "" }));
    setStep("details");
    setGone(null);
    setCoachedBy(null);
    setErrors({});
    setFailure(null);
    setCode("");
    setCodeError(null);
    setProof(null);
  }, []);

  const opened = useRef(invite.token);
  useEffect(() => {
    let left = false;
    void (async () => {
      const launch = opened.current
        ? NO_INVITE
        : inviteParamsFromUrl(await Linking.getInitialURL());
      if (left) return;
      if (!opened.current && launch.token && claimLaunchInvite()) open(launch);
      // Demo / capture: a seeded invite, so the card shows a coach.
      else if (!opened.current && process.env.EXPO_PUBLIC_SCREEN_CAPTURE === "1") {
        open({
          token: "fitbud-demo-anita-invite-pending",
          email: "anita.invite@demo.fitbud.test",
        });
      }
      setLinkRead(true);
    })();
    const sub = Linking.addEventListener("url", (event) => {
      const fromLink = inviteParamsFromUrl(event.url);
      if (fromLink.token) open(fromLink);
    });
    return () => {
      left = true;
      sub.remove();
    };
  }, [open, claimLaunchInvite]);

  const userId = me?.userId;
  /** Read each time, not taken from the app: the coach may have just ended it. */
  const coachesNow = useCallback(async (): Promise<string[]> => {
    if (!signedIn) return [];
    try {
      const page = await api.listRelationships({ limit: 50 });
      return page.items
        .filter((item) => item.status === "active" && item.traineeUserId === userId)
        .map((item) => item.trainerDisplayName?.trim() ?? "")
        .filter(Boolean);
    } catch (error) {
      // Join asks the API, which decides.
      reportError("inviteCurrentCoach", error);
      return [];
    }
  }, [api, signedIn, userId]);

  const leave = useRef(onLeave);
  leave.current = onLeave;
  // Reads the invite each time one is opened, the same link twice included.
  useEffect(() => {
    const { token } = invite;
    if (!token) return;
    let left = false;
    setCoach({ name: null, loading: true });
    void (async () => {
      try {
        const [result, coaches] = await Promise.all([
          s1.getInvitationPreview(token),
          coachesNow(),
        ]);
        if (left) return;
        // A client who taps the link they joined with just gets the app.
        if (result.status === "accepted" && leave.current && !invite.typed) {
          leave.current();
          return;
        }
        setCoach({ name: result.trainerDisplayName, loading: false });
        if (result.status !== "pending") {
          setGone(result.status === "accepted" ? "used" : result.status);
        } else if (coaches[0] && !coaches.includes(result.trainerDisplayName.trim())) {
          setCoachedBy({ name: coaches[0] });
        }
      } catch (error) {
        // Only the API can say the invite is gone. Anything else hides the
        // coach's name; joining is still possible and reports its own failure.
        reportError("invitePreview", error);
        if (left) return;
        setCoach({ name: null, loading: false });
        setGone(inviteGone(error));
      }
    })();
    return () => {
      left = true;
    };
  }, [invite, s1, coachesNow]);

  const page: Step = invite.token ? step : "paste";
  /** What is on screen when an answer arrives: another invite, or a page back. */
  const shown = useRef({ invite, page });
  shown.current = { invite, page };
  /** An invite that can still be used waits, and opens again once they are in. */
  function toSignIn(email?: string) {
    keepInvite(invite.token && !gone ? invite : null);
    onBackToSignIn?.(email);
  }
  const signIn = onBackToSignIn ? () => toSignIn() : undefined;
  /** Android's back does what the page's own Back does; it never leaves mid-join. */
  function goBack(): boolean {
    if ((page === "verify" || page === "account") && !over) {
      setStep("details");
      return true;
    }
    if (page === "joining" && !over) return true;
    const out = signIn ?? onLeave;
    out?.();
    return Boolean(out);
  }
  useHardwareBack(goBack);

  async function once(run: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await run();
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  async function sendCode(email: string): Promise<boolean> {
    try {
      await s1.startOtp({ identifier: email, purpose: "invite" });
    } catch (error) {
      const copy = authErrorCopy(error, "invite-send", "sendInviteCode");
      if (shown.current.invite !== invite) return false;
      if (page === "verify") setCodeError({ copy, rejected: false });
      else setFailure(copy);
      return false;
    }
    setCodeSentTo(email);
    setResendSeconds(RESEND_SECONDS);
    return shown.current.invite === invite;
  }

  /** Makes the account and the coaching. `otpProof` is null for someone signed in. */
  async function accept(otpProof: string | null) {
    const common = {
      token: invite.token ?? "",
      displayName: form.name.trim() || undefined,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      agreements: agreementItems.map(({ document, version }) => ({ document, version })),
    };
    try {
      if (otpProof === null) {
        await api.acceptInvitation(common);
        await inviteJoined();
        return;
      }
      const result = await api.acceptInvitation({
        ...common,
        password: form.password.trim(),
        otpProof,
        mobileE164: form.mobile ? `+91${form.mobile}` : undefined,
      });
      // Joined: it must not open again after the sign-in below.
      keepInvite(null);
      if ("token" in result && result.token) {
        await signInWithToken(result.token, pickSessionRefresh(result));
      } else {
        await refreshSession();
      }
    } catch (error) {
      const copy = authErrorCopy(error, "invite-accept", "acceptInvite");
      if (shown.current.invite !== invite) return;
      const apiCode = error instanceof ApiClientError ? error.code : "";
      if (apiCode === "ACCOUNT_EXISTS") {
        setStep("account");
        return;
      }
      // Asked for a session it did not need before: this invite has been joined
      // with, for example when the first answer never reached the phone.
      const joined = otpProof !== null && apiCode === "UNAUTHENTICATED";
      if (apiCode === "ALREADY_COACHED") setCoachedBy({ name: null });
      setGone(joined ? "used" : inviteGone(error));
      setStep("details");
      if (apiCode === "OTP_PROOF_INVALID") {
        // Its code is spent too: Join sends a new one.
        setProof(null);
        setCodeSentTo(null);
        setErrors({ email: INVITE_PROOF_COPY });
      } else if (apiCode === "MOBILE_IN_USE") {
        setErrors({ mobile: copy });
      } else if (apiCode.startsWith("PASSWORD_")) {
        setErrors({ password: copy });
      } else {
        setFailure(copy);
      }
    }
  }

  function join() {
    clearError();
    setFailure(null);
    const found: InviteFormErrors = signedIn ? {} : inviteFormErrors(form);
    // Before anything is sent, the emailed code included.
    if (!allTicked("trainee", agreementItems, ticks)) {
      found.agreements = LEGAL_AGREEMENT_COPY.missing;
    }
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    void once(async () => {
      if (signedIn) {
        await accept(null);
        return;
      }
      const email = form.email.trim();
      if (proof?.email === email) {
        await accept(proof.value);
        return;
      }
      // Back and forth inside the minute keeps the code that was just sent.
      if (codeSentTo !== email || resendSeconds === 0) {
        if (!(await sendCode(email))) return;
      }
      setCode("");
      setCodeError(null);
      setStep("verify");
    });
  }

  function verify(full: string) {
    clearError();
    void once(async () => {
      setCodeError(null);
      const email = form.email.trim();
      let value: string;
      try {
        const result = await s1.verifyOtp({ identifier: email, purpose: "invite", code: full });
        if (shown.current.invite !== invite) return;
        if (result.purpose !== "invite" || !("otpProof" in result) || !result.otpProof) {
          setCodeError({
            copy: mismatchedResponseCopy("verifyInviteCode.purpose"),
            rejected: false,
          });
          return;
        }
        value = result.otpProof;
      } catch (error) {
        const copy = authErrorCopy(error, "invite-verify", "verifyInviteCode");
        if (shown.current.invite !== invite) return;
        setCodeError({ copy, rejected: isOtpRejected(error) });
        return;
      }
      setProof({ email, value });
      // Gone back to change something: Join goes on from there, without a code.
      if (shown.current.page !== "verify") return;
      setStep("joining");
      await accept(value);
    });
  }

  function change(patch: Partial<InviteForm>) {
    setForm((was) => ({ ...was, ...patch }));
    setErrors((was) => {
      const next = { ...was };
      for (const key of Object.keys(patch) as (keyof InviteForm)[]) delete next[key];
      return next;
    });
    setFailure(null);
  }

  // An invite that is over ends the flow, wherever it was found out.
  const at = over ? STEPS.length : STEPS.indexOf(page);
  const from = useStepSide(at);
  if (!linkRead) return <View style={styles.page} />;
  // Over an app that is there already, nothing shows until the invite is known.
  if (onLeave && coach.loading) return <BrandLoader />;

  const first = coachFirstName(coach.name);
  const exit = onLeave
    ? { label: "Not now", onPress: onLeave }
    : signedIn
      ? { label: "Sign out", onPress: signOutKeepingLogs }
      : undefined;
  return (
    <View style={styles.page}>
      <StepPane key={at} from={from}>
        {gone ? (
          <InviteGonePage
            why={gone}
            coach={first}
            onPaste={() => open({ token: null, email: null })}
            onSignIn={signIn}
            onLeave={onLeave}
          />
        ) : coachedBy ? (
          <InviteCoachedPage
            current={coachFirstName(coachedBy.name)}
            coach={first}
            exit={
              onLeave
                ? { label: "Got it", onPress: onLeave }
                : (exit ??
                  (signIn
                    ? { label: "Sign in", onPress: () => toSignIn(form.email.trim()) }
                    : undefined))
            }
          />
        ) : page === "paste" ? (
          <InviteCodePage
            onSubmit={(pasted) => open(inviteFromPaste(pasted))}
            onBack={signIn}
            exit={exit}
          />
        ) : page === "verify" ? (
          <InviteVerifyPage
            email={form.email.trim()}
            code={code}
            error={codeError?.copy ?? null}
            rejected={codeError?.rejected ?? false}
            checking={busy}
            resendSeconds={resendSeconds}
            onChange={(next) => {
              setCode(next);
              setCodeError(null);
            }}
            onVerify={verify}
            onResend={() => {
              setCode("");
              setCodeError(null);
              void once(async () => {
                await sendCode(form.email.trim());
              });
            }}
            onBack={goBack}
          />
        ) : page === "joining" ? (
          <InviteJoiningPage coach={first} />
        ) : page === "account" ? (
          <InviteAccountPage
            onSignIn={signIn ? () => toSignIn(form.email.trim()) : undefined}
          />
        ) : (
          <InviteDetailsPage
            coach={coach}
            signedIn={signedIn}
            named={me?.permittedRoles.includes("trainee") ?? false}
            form={form}
            emailLocked={Boolean(invite.email)}
            errors={errors}
            failure={failure ?? errorMessage}
            loading={busy}
            onChange={change}
            agreements={{ items: agreementItems, ticks }}
            onTicks={(next) => {
              setTicks(next);
              setErrors((current) => ({ ...current, agreements: undefined }));
            }}
            onOpenDocument={legal.open}
            onJoin={join}
            onSignIn={signIn}
            exit={exit}
          />
        )}
      </StepPane>
      {legal.modal}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  page: { backgroundColor: t.colors.bg, flex: 1 },
}));

/** AcceptInviteScreen in the system theme (Z12-49): its own styles read the scope. */
export function AcceptInviteScreen(props: Parameters<typeof AcceptInviteScreenBody>[0]) {
  return (
    <ThemeScope scheme="system">
      <AcceptInviteScreenBody {...props} />
    </ThemeScope>
  );
}
