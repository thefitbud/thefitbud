import { useState } from "react";
import { View } from "react-native";
import { Unlink } from "lucide-react-native";
import { Button } from "../../components/Button";
import { Glyph } from "../../components/Glyph";
import { Text } from "../../components/Text";
import type { InviteGone } from "../../lib/authErrors";
import { DoneTile } from "../../motion/DrawnTick";
import { createThemedStyles } from "../../providers/ThemeProvider";
import {
  AuthInput,
  AuthPage,
  CenteredState,
  CodeBoxes,
  InlineError,
  ResendRow,
  TextLink,
} from "../auth/authParts";

/** Signed in, or here without a link: open the invite, or paste it. */
export function InviteCodePage({
  onSubmit,
  onBack,
  onSignOut,
}: {
  onSubmit: (pasted: string) => void;
  onBack?: (() => void) | undefined;
  onSignOut?: (() => void) | undefined;
}) {
  const [pasted, setPasted] = useState("");
  return (
    <AuthPage
      brand={!onBack}
      {...(onBack ? { onBack } : {})}
      title="Join your coach"
      subtitle="Open the invite link your coach sent you, or paste it here."
      testID="invite-paste"
      footer={
        onSignOut ? <Button label="Sign out" variant="tertiary" onPress={onSignOut} /> : null
      }
    >
      <AuthInput
        label="Invite link or code"
        value={pasted}
        onChangeText={setPasted}
        placeholder="Paste it here"
        autoCapitalize="none"
        autoCorrect={false}
        onSubmitEditing={() => {
          if (pasted.trim()) onSubmit(pasted);
        }}
      />
      <Button
        label="Continue"
        disabled={!pasted.trim()}
        onPress={() => onSubmit(pasted)}
      />
    </AuthPage>
  );
}

/** The emailed code (TR-01c). Six digits go in by themselves; there is no button to find. */
export function InviteVerifyPage({
  email,
  code,
  error,
  rejected,
  checking,
  resendSeconds,
  onChange,
  onVerify,
  onResend,
  onBack,
}: {
  email: string;
  code: string;
  error: string | null;
  /** The API refused these digits; any other failure leaves the boxes as they are. */
  rejected: boolean;
  checking: boolean;
  resendSeconds: number;
  onChange: (code: string) => void;
  onVerify: (code: string) => void;
  onResend: () => void;
  onBack: () => void;
}) {
  const styles = useStyles();
  return (
    <AuthPage
      onBack={onBack}
      title="Enter your code"
      subtitle={
        <Text variant="caption">
          Sent to <Text style={styles.strong}>{email}</Text>. Check spam if it isn&apos;t there.
        </Text>
      }
      testID="invite-verify"
    >
      <CodeBoxes value={code} onChange={onChange} invalid={rejected} onComplete={onVerify} />
      {error ? <InlineError message={error} testID="invite-verify-error" /> : null}
      <ResendRow
        seconds={resendSeconds}
        busy={checking}
        note={checking ? "Checking your code…" : undefined}
        onResend={onResend}
      />
      {error && !rejected && code.length === 6 ? (
        <Button label="Try again" loading={checking} onPress={() => onVerify(code)} />
      ) : null}
    </AuthPage>
  );
}

/** The code was right: a green tick while the account and the coaching are set up. */
export function InviteJoiningPage({ coach }: { coach: string | null }) {
  return (
    <CenteredState
      brand
      tile={<DoneTile size={72} testID="invite-confirmed-tick" />}
      title="Email confirmed"
      body={`Setting things up with ${coach ?? "your coach"}…`}
      testID="invite-joining"
    />
  );
}

/** TR-02b: an invite that can no longer be used, and what to do about it. */
export function InviteGonePage({
  why,
  coach,
  onPaste,
  onSignIn,
}: {
  why: InviteGone;
  coach: string | null;
  onPaste: () => void;
  onSignIn?: (() => void) | undefined;
}) {
  const from = coach ?? "your coach";
  const says = {
    expired: {
      title: "This invite has expired",
      body: `Ask ${from} to send you a new one.`,
    },
    revoked: {
      title: "This invite is no longer active",
      body: `Ask ${from} to send you a new one.`,
    },
    used: {
      title: "This invite was already used",
      body: `If you joined with it, sign in to continue. If not, ask ${from} to send you a new one.`,
    },
    missing: {
      title: "We can't find this invite",
      body: `The link may be cut short. Open it again from ${coach ? `${coach}'s` : "your coach's"} message, or paste it here.`,
    },
  }[why];
  const signIn = onSignIn ? { label: "Sign in", onPress: onSignIn } : null;
  const paste = {
    label: why === "missing" ? "Paste the link" : "I have a new invite",
    onPress: onPaste,
  };
  // Someone who has joined before most likely wants to sign in.
  const [first, second] = why === "used" && signIn ? [signIn, paste] : [paste, signIn];
  return (
    <CenteredState
      brand
      icon={(color) =>
        why === "used" ? (
          <Glyph name="check" color={color} size={30} />
        ) : (
          <Unlink color={color} size={30} strokeWidth={1.8} />
        )
      }
      title={says.title}
      body={says.body}
      action={first}
      actionTint={first !== signIn}
      {...(second ? { link: second } : {})}
      testID={`invite-${why}`}
    />
  );
}

/** "Already have an account? Sign in" under the main action (TR-02a). */
export function SignInLine({ onSignIn }: { onSignIn: () => void }) {
  const styles = useStyles();
  return (
    <View style={styles.line}>
      <Text variant="caption">Already have an account?</Text>
      <TextLink label="Sign in" onPress={onSignIn} />
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  strong: { color: t.colors.ink, fontWeight: "600" },
  line: { alignItems: "center", flexDirection: "row", gap: 6, justifyContent: "center" },
}));
