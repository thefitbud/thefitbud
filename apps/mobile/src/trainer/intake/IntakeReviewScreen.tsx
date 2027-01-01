import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { userFacingMessage } from "@fitbud/api-client";
import type {
  ClientWorkspace,
  OnboardingFormResponse,
  OnboardingFormVersion,
} from "@fitbud/contracts";
import { formatCivilDate, formatPersonName } from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { Glyph } from "../../components/Glyph";
import { HeaderBack } from "../../components/HeaderBack";
import { Mast, SectionTitle } from "../../components/Mast";
import { Notice } from "../../components/Notice";
import { Screen } from "../../components/Screen";
import { StateHero } from "../../components/StateHero";
import { Text } from "../../components/Text";
import { WhatsAppGlyph } from "../../components/m2";
import { localDateInTimezone } from "../../lib/dates";
import { createIdempotencyKey } from "../../lib/idempotency";
import { reportError } from "../../lib/reportError";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { SectionLoading } from "../clientStatus/SectionState";
import { openContextualWhatsApp } from "../whatsapp";
import {
  readClientIntake,
  readIntake,
  type ClientIntake,
  type IntakeAnswer,
} from "./intakeModel";

type Loaded = ClientIntake & { header: ClientWorkspace["header"] };

/** Everything a client answered at intake, and the one step that ends the review. */
export function IntakeReviewScreen({
  relationshipId,
  displayName,
  backLabel,
  onBack,
  onReviewed,
  onSetUpCoaching,
}: {
  relationshipId: string;
  displayName: string;
  /** Short name of the screen below, for the iOS back label. */
  backLabel?: string | undefined;
  onBack: () => void;
  /** The client is ready to coach: pages below show an older state. */
  onReviewed: () => void;
  onSetUpCoaching: () => void;
}) {
  const styles = useStyles();
  const { api } = useAuth();
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One key per visit: a retry after a lost answer is the same review.
  const reviewKey = useRef(createIdempotencyKey());
  const left = useRef(false);
  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
    };
  }, []);

  const load = useCallback(async () => {
    setFailed(null);
    try {
      const [workspace, intake] = await Promise.all([
        api.getClientWorkspace(relationshipId),
        readClientIntake(api, relationshipId),
      ]);
      setData({ header: workspace.header, ...intake });
    } catch (err) {
      reportError("intake-review.load", err);
      setFailed(userFacingMessage(err, { fallback: "Couldn't load the intake. Try again." }));
    }
  }, [api, relationshipId]);

  useEffect(() => {
    void load();
  }, [load]);

  const header = data?.header ?? null;
  const name = formatPersonName(header?.traineeDisplayName || displayName);
  const first = name.split(" ")[0] || name;
  const status = header?.onboardingStatus;
  const response = data?.response ?? null;
  const toReview = status === "onboarding_submitted" && response != null;
  const toSetUp = status === "coaching_ready" && response != null;

  async function markReady() {
    if (sending) return;
    setSending(true);
    setError(null);
    try {
      await api.reviewOnboarding(relationshipId, { outcome: "coaching_ready" }, reviewKey.current);
      onReviewed();
      // Gone back in the meantime: the setup waits on the client's page.
      if (left.current) return;
      setData((current) =>
        current
          ? { ...current, header: { ...current.header, onboardingStatus: "coaching_ready" } }
          : current,
      );
      onSetUpCoaching();
    } catch (err) {
      reportError("intake-review.ready", err);
      setError(userFacingMessage(err, { fallback: "Couldn't mark the client ready. Try again." }));
    } finally {
      setSending(false);
    }
  }

  const sentOn = response?.submittedAt
    ? formatCivilDate(
        localDateInTimezone(
          header?.traineeTimezone ?? "Asia/Kolkata",
          new Date(response.submittedAt),
        ),
      )
    : null;

  return (
    <Screen
      v3
      title=""
      showHeader={false}
      chrome="app"
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void load().finally(() => setRefreshing(false));
      }}
      footer={
        toReview || toSetUp ? (
          <View style={styles.footer}>
            {error ? (
              <Text variant="subhead" tone="crit" accessibilityRole="alert">
                {error}
              </Text>
            ) : (
              <Text variant="caption" style={styles.center}>
                {toReview
                  ? `${first} can use the app once you mark them ready.`
                  : `You marked ${first} ready. Coaching setup is next.`}
              </Text>
            )}
            <Button
              testID="intake-ready"
              label={toReview ? "Mark ready and set up coaching" : "Set up coaching"}
              loading={sending}
              onPress={() => (toReview ? void markReady() : onSetUpCoaching())}
            />
          </View>
        ) : undefined
      }
    >
      <Mast
        plain
        title="Intake"
        subtitle={[name, sentOn ? `sent ${sentOn}` : null].filter(Boolean).join(" · ")}
        leading={<HeaderBack onPress={onBack} label={backLabel} />}
      />
      {failed && data ? (
        <Notice icon="cloudAlert" tone="attention" text={failed} style={styles.stale} />
      ) : null}
      {failed && !data ? (
        <StateHero
          icon="cloudAlert"
          title="Couldn’t load the intake"
          body={failed}
          style={styles.state}
        >
          <Button
            label="Try again"
            variant="tint"
            onPress={() => void load()}
            style={styles.stateButton}
          />
        </StateHero>
      ) : !data ? (
        <View style={styles.loading}>
          <SectionLoading label="Intake" lines={3} />
          <SectionLoading label="Answers" lines={6} />
        </View>
      ) : !response ? (
        <StateHero
          icon="clock"
          title={`${first} hasn’t sent the intake yet`}
          body="The answers show here once it’s sent."
          style={styles.state}
        />
      ) : (
        <>
          <Answers form={data.form} response={response} />
          {(toReview || toSetUp) && header?.clientWhatsappE164 ? (
            <Button
              label={`Message ${first} on WhatsApp`}
              variant="tint"
              icon={<WhatsAppGlyph size={18} />}
              onPress={() =>
                void openContextualWhatsApp({
                  phoneE164: header.clientWhatsappE164,
                  draftText: `Thanks for filling your intake, ${first}. I'll review it and set up your coaching next.`,
                })
              }
              style={styles.message}
            />
          ) : null}
        </>
      )}
    </Screen>
  );
}

function Answers({
  form,
  response,
}: {
  form: OnboardingFormVersion;
  response: OnboardingFormResponse;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { first, groups } = readIntake(form, response);
  return (
    <View testID="intake-answers">
      <View style={styles.first}>
        {first.map((group) => (
          <Card key={group.title} flush style={styles.keep}>
            <View style={styles.keepHead}>
              <Glyph name="alert" size={18} color={colors.warn} />
              <Text variant="headline" accessibilityRole="header">
                {group.title}
              </Text>
            </View>
            {group.answers.map((answer, index) => (
              <AnswerRow key={answer.id} answer={answer} divider={index > 0} />
            ))}
          </Card>
        ))}
      </View>
      {groups.map((group) => {
        const answered = group.answers.filter((answer) => answer.text).length;
        return (
          <View key={group.title}>
            <SectionTitle
              title={group.title}
              right={
                answered < group.answers.length
                  ? `${answered} of ${group.answers.length} answered`
                  : undefined
              }
              style={styles.section}
            />
            <Card flush>
              {group.answers.map((answer, index) => (
                <AnswerRow key={answer.id} answer={answer} divider={index > 0} />
              ))}
            </Card>
          </View>
        );
      })}
    </View>
  );
}

function AnswerRow({ answer, divider }: { answer: IntakeAnswer; divider: boolean }) {
  const styles = useStyles();
  return (
    <View style={[styles.row, divider ? styles.rule : null]} accessible>
      {answer.question ? <Text variant="caption">{answer.question}</Text> : null}
      {answer.choices ? (
        <View style={styles.choices}>
          {answer.choices.map((choice) => (
            <View key={choice} style={styles.choice}>
              <Text variant="subhead" tone="brandInk" style={styles.choiceText}>
                {choice}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <Text variant="body" tone={answer.text ? "ink" : "ink3"}>
          {answer.text ?? "Not answered"}
        </Text>
      )}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  footer: { gap: 9 },
  center: { textAlign: "center" },
  loading: { gap: 14 },
  stale: { marginBottom: 12 },
  state: { marginTop: 44 },
  stateButton: { marginTop: 16, minWidth: 180 },
  first: { gap: 12 },
  keep: { borderColor: t.colors.warn, borderWidth: 1.5 },
  keepHead: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: t.layout.tileInset,
    paddingTop: 14,
  },
  section: { marginTop: t.layout.section },
  row: { gap: 5, paddingHorizontal: t.layout.tileInset, paddingVertical: 13 },
  rule: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 2 },
  choice: {
    backgroundColor: t.colors.brandTint,
    borderRadius: t.radii.tile,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  choiceText: { fontWeight: "600" },
  message: { marginTop: 18 },
}));
