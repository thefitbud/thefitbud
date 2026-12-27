import { useState } from "react";
import { Linking } from "react-native";
import { ApiClientError } from "@fitbud/api-client";
import type { LegalAgreementDue } from "@fitbud/contracts";
import { LEGAL_AGREEMENT_COPY as copy, LEGAL_SUPPORT_EMAIL } from "@fitbud/core";
import { useAuth } from "../auth/AuthProvider";
import {
  AgreementBoxes,
  allTicked,
  type AgreementTicks,
} from "../components/AgreementBoxes";
import { Button } from "../components/Button";
import { Text } from "../components/Text";
import { authErrorCopy } from "../lib/authErrors";
import { reportError } from "../lib/reportError";
import { createThemedStyles } from "../providers/ThemeProvider";
import { AuthPage, InlineError } from "./auth/authParts";
import { useLegalDocument } from "./LegalDocumentScreen";

/**
 * Read the terms and agree, before the app opens (docs/tasks/AGREE). Shown
 * after sign-in to a person who has not agreed for this role yet, and again
 * when a document has a new version. A new client agrees on Accept invite and
 * does not see this.
 */
export function AgreementScreen({
  role,
  due,
}: {
  role: "trainer" | "trainee";
  due: LegalAgreementDue[];
}) {
  const { api, applyAgreementsDue, reloadMe, signOutKeepingLogs } = useAuth();
  const legal = useLegalDocument();
  const [ticks, setTicks] = useState<AgreementTicks>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { title, lead } = due.some((item) => item.changed) ? copy.changed : copy.first;

  async function agree() {
    setBusy(true);
    setError(null);
    try {
      const result = await api.agreeToLegal({
        role,
        agreements: due.map(({ document, version }) => ({ document, version })),
      });
      applyAgreementsDue(result.agreementsDue);
    } catch (err) {
      setError(authErrorCopy(err, "general", "agreeToLegal"));
      if (err instanceof ApiClientError && err.code === "AGREEMENT_OUT_OF_DATE") {
        // Newer versions exist: load them and ask for a fresh tick.
        setTicks({});
        await reloadMe();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthPage
      brand
      title={title}
      subtitle={lead}
      testID="agreement-screen"
      footer={
        <>
          {error ? <InlineError message={error} testID="agreement-error" /> : null}
          <Button
            label={copy.button}
            loading={busy}
            disabled={!allTicked(role, due, ticks)}
            onPress={() => {
              void agree();
            }}
          />
          <Button
            label="Sign out"
            variant="tertiary"
            disabled={busy}
            onPress={signOutKeepingLogs}
          />
        </>
      }
    >
      <AgreementBoxes
        role={role}
        items={due}
        ticks={ticks}
        onChange={setTicks}
        onOpen={legal.open}
      />
      <Decline />
      {legal.modal}
    </AuthPage>
  );
}

function Decline() {
  const styles = useStyles();
  return (
    <Text tone="ink3" style={styles.decline}>
      {copy.decline}{" "}
      <Text
        accessibilityRole="link"
        style={styles.link}
        onPress={() => {
          void Linking.openURL(`mailto:${LEGAL_SUPPORT_EMAIL}`).catch((err: unknown) =>
            reportError("Agreement.support", err),
          );
        }}
      >
        {LEGAL_SUPPORT_EMAIL}
      </Text>
      .
    </Text>
  );
}

const useStyles = createThemedStyles((t) => ({
  decline: { fontSize: 13, lineHeight: 18, paddingVertical: 8 },
  link: { color: t.colors.coachInk, fontSize: 13, fontWeight: "600", textDecorationLine: "underline" },
}));
