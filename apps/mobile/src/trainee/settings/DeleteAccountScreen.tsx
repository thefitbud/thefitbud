import { useEffect, useRef, useState } from "react";
import { Keyboard, Linking, View } from "react-native";
import { ApiClientError, type FitBudApiClient, userFacingMessage } from "@fitbud/api-client";
import { accountArchivedErrorDetailsSchema, type Role } from "@fitbud/contracts";
import {
  ACCOUNT_DELETION_CONFIRM_WORD,
  ACCOUNT_DELETION_EMAIL,
  ACCOUNT_DELETION_MAILTO,
  accountDeletionCopy as copy,
} from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/Button";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Field } from "../../components/Field";
import { Text } from "../../components/Text";
import { createMobileApiClient } from "../../lib/api";
import { authFailure, mismatchedResponseCopy } from "../../lib/authErrors";
import { reportError } from "../../lib/reportError";
import { useHardwareBack } from "../../lib/useHardwareBack";
import { stage1Api } from "../../lib/stage1Api";
import { ThemeScope, createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import {
  CodeBoxes,
  InlineError,
  PasswordInput,
  TextLink,
} from "../../screens/auth/authParts";
import { verifyCodeError } from "../../screens/auth/verifyCodeError";
import { CURRENT_WRONG_COPY } from "./PasswordScreen";
import { M2Page } from "./m2";
import { Glyph } from "../../components/Glyph";
import { countsFromFacets } from "../../trainer/clientCounts";

type Props = {
  onBack: () => void;
  /**
   * The coach's app: opens the Clients tab. Given, the screen says up front when
   * clients are still being coached; the server refuses the request either way.
   */
  onGoToClients?: () => void;
};

/** The typed word matches (spaces around it ignored; letters must be capitals). */
export function isDeleteConfirmed(typed: string): boolean {
  return typed.trim() === ACCOUNT_DELETION_CONFIRM_WORD;
}

/** The red button while the request is under way: what happens, not a bare spinner. */
export const DELETING_LABEL = "Deleting…";

/** Shown when a fresh sign-in returns another account than the one signed in. */
export const OTHER_ACCOUNT_COPY =
  "Those details are for a different account. Use the ones for this account.";

export type DeletionOutcome =
  | { kind: "archived"; purgeAfter: string }
  | { kind: "active_clients"; copy: string }
  | { kind: "error"; copy: string };

/**
 * POST /account/deletion with the token from a sign-in made just now
 * (D-W6-31: the token's `auth_time` must be within 5 minutes). The session's
 * own token is never used: it may be hours old.
 *
 * - 409 ACTIVE_CLIENTS: nothing is archived; the count comes from the
 *   trainer's own client list (falls back to the API's own message).
 * - 403 ACCOUNT_ARCHIVED (a second tap or another device got there first): the
 *   account is archived, with the server's purge date.
 * - Anything else: the API's curated message or a short code (D-W3-12).
 */
export async function requestAccountDeletion(input: {
  client: FitBudApiClient;
  /** The same token as a trainer, to count active clients for the 409 copy. */
  trainerClient: FitBudApiClient | null;
}): Promise<DeletionOutcome> {
  try {
    const result = await input.client.deleteAccount();
    return { kind: "archived", purgeAfter: result.purgeAfter };
  } catch (err) {
    if (err instanceof ApiClientError) {
      if (err.status === 409 && err.code === "ACTIVE_CLIENTS") {
        return { kind: "active_clients", copy: await activeClientsCopy(input.trainerClient, err) };
      }
      if (err.status === 403 && err.code === "ACCOUNT_ARCHIVED") {
        const details = accountArchivedErrorDetailsSchema.safeParse(err.details);
        if (details.success) {
          return { kind: "archived", purgeAfter: details.data.purgeAfter };
        }
      }
    }
    return { kind: "error", copy: authFailure(err, "general", "DeleteAccount.delete").copy };
  }
}

/** Clients being coached now: not the ended ones, nor invites nobody has accepted. */
async function countActiveClients(trainerClient: FitBudApiClient): Promise<number> {
  const page = await trainerClient.listClients({ limit: 1 });
  if (!page.facets) throw new Error("GET /clients answered without facets");
  const counts = countsFromFacets(page.facets);
  return counts.all - counts.invites;
}

async function activeClientsCopy(
  trainerClient: FitBudApiClient | null,
  err: ApiClientError,
): Promise<string> {
  if (trainerClient) {
    try {
      const count = await countActiveClients(trainerClient);
      if (count > 0) return copy.activeClients(count);
    } catch (countErr) {
      reportError("DeleteAccount.countClients", countErr);
    }
  }
  // The API's own static text ("End coaching with your clients first.").
  return userFacingMessage(err);
}

type Step = "confirm" | "proof";
type ProofMode = "password" | "code";

/**
 * Z12-29: More → Delete account, for both roles (D-MFX1-30), and Privacy →
 * Delete account for clients. BP1-delete-account-ios.png restyled on v3
 * tokens, with D-W12-6's copy (TR-20d's sample copy is not used, D-W12-25).
 * Typed confirm, then a fresh sign-in (password or a code), then the request.
 * On success the session ends and the archived notice shows (AuthProvider).
 */
export function DeleteAccountScreen(props: Props) {
  // The screen's own styles must read the system theme too, not only M2Page's
  // subtree (Z12-49 pattern), so the cards go dark in dark mode.
  return (
    <ThemeScope scheme="system">
      <DeleteAccountBody {...props} />
    </ThemeScope>
  );
}

function DeleteAccountBody({ onBack, onGoToClients }: Props) {
  const { api, me, selectedRole, selectRole, finishAccountDeletion } = useAuth();
  const s1 = stage1Api(api);
  const theme = useTheme();
  const styles = useStyles();
  const [step, setStep] = useState<Step>("confirm");
  const [typed, setTyped] = useState("");
  const [mode, setMode] = useState<ProofMode>("password");
  const knownEmail = me?.email ?? null;
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeClients, setActiveClients] = useState<string | null>(null);
  const forCoach = Boolean(onGoToClients);
  const [checkingClients, setCheckingClients] = useState(forCoach);

  // A coach hears about active clients before typing anything. A failed count
  // stops nobody here: the server checks again when the account is deleted.
  useEffect(() => {
    if (!forCoach) return;
    let open = true;
    countActiveClients(api)
      .then((count) => {
        if (open && count > 0) setActiveClients(copy.activeClients(count));
      })
      .catch((err: unknown) => reportError("DeleteAccount.countClients", err))
      .finally(() => {
        if (open) setCheckingClients(false);
      });
    return () => {
      open = false;
    };
  }, [api, forCoach]);

  const confirmed = isDeleteConfirmed(typed);
  const proofIdentifier = (knownEmail ?? identifier).trim();
  const canTrainer = me?.permittedRoles.includes("trainer") ?? false;

  function clearErrors() {
    setFieldError(null);
    setError(null);
    setActiveClients(null);
  }

  async function run(task: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    clearErrors();
    // The footer says what is happening, so it must not be under the keyboard.
    Keyboard.dismiss();
    try {
      await task();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  /** No way out while the request runs: it can't be called back. */
  function backToConfirm() {
    if (busyRef.current) return;
    clearErrors();
    setStep("confirm");
  }
  useHardwareBack(backToConfirm, step === "proof");

  /** The sign-in made just now: delete with its token. */
  async function deleteWith(fresh: { token: string; userId: string }) {
    if (!me || fresh.userId !== me.userId) {
      setFieldError(OTHER_ACCOUNT_COPY);
      return;
    }
    const role: Role | null = selectedRole;
    const client = createMobileApiClient({
      getAccessToken: () => fresh.token,
      getSelectedRole: () => role,
    });
    const trainerClient = canTrainer
      ? createMobileApiClient({
          getAccessToken: () => fresh.token,
          getSelectedRole: () => "trainer",
        })
      : null;
    const outcome = await requestAccountDeletion({ client, trainerClient });
    if (outcome.kind === "archived") {
      finishAccountDeletion(outcome.purgeAfter);
      return;
    }
    if (outcome.kind === "active_clients") {
      setActiveClients(outcome.copy);
      if (forCoach) setStep("confirm");
      return;
    }
    setError(outcome.copy);
  }

  function submitPassword() {
    if (!proofIdentifier || !password) return;
    void run(async () => {
      let fresh: { token: string; userId: string };
      try {
        fresh = await s1.login({ identifier: proofIdentifier, password });
      } catch (err) {
        const failure = authFailure(err, "password-login", "DeleteAccount.password");
        // Only the API's INVALID_CREDENTIALS proves the password was wrong.
        if (failure.kind === "wrong-credentials") setFieldError(CURRENT_WRONG_COPY);
        else setError(failure.copy);
        return;
      }
      await deleteWith(fresh);
    });
  }

  function sendCode() {
    if (!proofIdentifier) return;
    void run(async () => {
      try {
        await s1.startOtp({ identifier: proofIdentifier, purpose: "login" });
        setCodeSentTo(proofIdentifier);
        setCode("");
      } catch (err) {
        setError(authFailure(err, "code-send", "DeleteAccount.sendCode").copy);
      }
    });
  }

  function submitCode(value: string) {
    if (value.length !== 6 || !codeSentTo) return;
    void run(async () => {
      let result;
      try {
        result = await s1.verifyOtp({ identifier: codeSentTo, purpose: "login", code: value });
      } catch (err) {
        setFieldError(verifyCodeError(err));
        return;
      }
      if (result.purpose !== "login") {
        setError(mismatchedResponseCopy("DeleteAccount.verifyCode.purpose"));
        return;
      }
      await deleteWith(result);
    });
  }

  const activeClientsBlock = activeClients ? (
    <View style={styles.blocked} accessibilityRole="alert" testID="delete-account-active-clients">
      <Text style={styles.blockedText}>{activeClients}</Text>
      {forCoach ? (
        <Text style={styles.blockedText}>{copy.endCoachingHow}</Text>
      ) : canTrainer ? (
        <TextLink
          label={copy.goToClients}
          align="flex-start"
          onPress={() => {
            void selectRole("trainer");
          }}
        />
      ) : null}
    </View>
  ) : null;

  if (step === "proof") {
    const passwordReady = Boolean(proofIdentifier) && password.length > 0;
    return (
      <M2Page
        title={copy.proofTitle}
        onBack={backToConfirm}
        testID="delete-account-proof"
        footer={
          <View style={styles.footer}>
            {mode === "password" ? (
              <Button
                label={copy.confirmButton}
                variant="danger"
                loading={busy}
                loadingLabel={DELETING_LABEL}
                disabled={!passwordReady || busy}
                onPress={submitPassword}
                testID="delete-account-submit"
              />
            ) : codeSentTo ? (
              <Button
                label={copy.confirmButton}
                variant="danger"
                loading={busy}
                loadingLabel={DELETING_LABEL}
                disabled={code.length !== 6 || busy}
                onPress={() => submitCode(code)}
                testID="delete-account-submit"
              />
            ) : (
              <Button
                label={copy.proofSendCode}
                variant="primary"
                loading={busy}
                disabled={!proofIdentifier || busy}
                onPress={sendCode}
                testID="delete-account-send-code"
              />
            )}
            <Button label={copy.cancel} variant="text" disabled={busy} onPress={onBack} />
          </View>
        }
      >
        {error ? <ErrorBanner message={error} /> : null}
        {activeClientsBlock}
        {knownEmail ? null : (
          <Field
            label="Mobile number or email"
            value={identifier}
            onChangeText={(value) => {
              setIdentifier(value);
              setCodeSentTo(null);
            }}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="username"
            testID="delete-account-identifier"
          />
        )}
        {mode === "password" ? (
          <>
            <Text variant="body" tone="ink2" style={styles.lead}>
              {copy.proofPasswordLead}
            </Text>
            <PasswordInput
              label={copy.proofPasswordLabel}
              value={password}
              onChangeText={(value) => {
                setPassword(value);
                setFieldError(null);
              }}
              textContentType="password"
              invalid={Boolean(fieldError)}
              onSubmitEditing={submitPassword}
              testID="delete-account-password"
            />
            {fieldError ? <InlineError message={fieldError} /> : null}
            <TextLink
              label={copy.proofUseCode}
              disabled={busy}
              onPress={() => {
                clearErrors();
                setMode("code");
              }}
            />
          </>
        ) : (
          <>
            {codeSentTo ? (
              <>
                <Text variant="body" tone="ink2" style={styles.lead}>
                  {copy.proofCodeSent(codeSentTo)}
                </Text>
                <CodeBoxes
                  value={code}
                  onChange={(value) => {
                    setCode(value);
                    setFieldError(null);
                  }}
                  onComplete={submitCode}
                  invalid={Boolean(fieldError)}
                />
                {fieldError ? <InlineError message={fieldError} /> : null}
                <TextLink label={copy.proofResend} onPress={sendCode} disabled={busy} />
              </>
            ) : null}
            <TextLink
              label={copy.proofUsePassword}
              disabled={busy}
              onPress={() => {
                clearErrors();
                setMode("password");
              }}
            />
          </>
        )}
      </M2Page>
    );
  }

  function toProof() {
    clearErrors();
    setStep("proof");
  }

  // Nothing to type yet: the coach ends coaching first, from Clients.
  const blocked = forCoach && activeClients !== null;
  return (
    <M2Page
      title={copy.title}
      onBack={onBack}
      testID="delete-account"
      footer={
        <View style={styles.footer}>
          {blocked ? (
            <Button
              label={copy.goToClients}
              onPress={onGoToClients}
              testID="delete-account-go-to-clients"
            />
          ) : (
            <Button
              label={copy.confirmButton}
              variant="danger"
              disabled={!confirmed}
              onPress={toProof}
              testID="delete-account-continue"
            />
          )}
          <Button label={copy.cancel} variant="text" onPress={onBack} />
        </View>
      }
    >
      {blocked ? activeClientsBlock : null}
      <View style={styles.card}>
        <View style={styles.heading}>
          <View style={styles.alertTile}>
            <Glyph name="alert" color={theme.colors.crit} size={26} />
          </View>
          <Text style={styles.cardTitle} accessibilityRole="header">
            {copy.title}
          </Text>
        </View>
        <Text style={styles.cardBody}>{copy.body}</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.emailBody}>
          {copy.emailLead}
          <Text
            style={styles.emailLink}
            accessibilityRole="link"
            accessibilityLabel={`Email ${ACCOUNT_DELETION_EMAIL}`}
            onPress={() => {
              void Linking.openURL(ACCOUNT_DELETION_MAILTO).catch((err: unknown) =>
                reportError("DeleteAccount.mailto", err),
              );
            }}
          >
            {ACCOUNT_DELETION_EMAIL}
          </Text>
          {copy.emailTail}
        </Text>
      </View>
      {blocked || checkingClients ? null : (
        <>
          <Field
            label={copy.confirmLabel}
            value={typed}
            onChangeText={setTyped}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            accessibilityLabel={copy.confirmLabel}
            returnKeyType="next"
            onSubmitEditing={() => {
              if (confirmed) toProof();
            }}
            testID="delete-account-confirm"
          />
          <Text variant="body" tone="ink2" style={styles.hint}>
            {copy.proofHintPassword}
          </Text>
        </>
      )}
    </M2Page>
  );
}

const useStyles = createThemedStyles((t) => ({
  card: {
    ...t.lift,
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: t.radii.card,
    borderWidth: 1,
    gap: 12,
    padding: t.layout.tileInset,
  },
  heading: { alignItems: "center", flexDirection: "row", gap: 14 },
  alertTile: {
    alignItems: "center",
    backgroundColor: t.colors.critTint,
    borderRadius: 24,
    height: 48,
    justifyContent: "center",
    width: 48,
  },
  cardTitle: { color: t.colors.ink, fontSize: 20, fontWeight: "600" },
  cardBody: { color: t.colors.ink, fontSize: 14, lineHeight: 20 },
  emailBody: { color: t.colors.ink, fontSize: 14, lineHeight: 20 },
  emailLink: { color: t.colors.brand, fontWeight: "500", textDecorationLine: "underline" },
  hint: { lineHeight: 22, marginTop: -4 },
  lead: { lineHeight: 22, marginBottom: 14 },
  footer: { gap: 6 },
  blocked: {
    backgroundColor: t.colors.critTint,
    borderRadius: 16,
    gap: 6,
    marginBottom: 14,
    padding: t.layout.tileInset,
  },
  blockedText: { color: t.colors.critInk, fontSize: 14, lineHeight: 20 },
}));
