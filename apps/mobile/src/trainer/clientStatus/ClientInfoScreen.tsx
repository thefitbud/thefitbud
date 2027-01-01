/** TM-03f: Goal, intake and limitations (read-only summary; the answers open in full). */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { View } from "react-native";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import type {
  ClientWorkspace,
  OnboardingFormResponse,
} from "@fitbud/contracts";
import { formatPersonName } from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { Card } from "../../components/Card";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Glyph } from "../../components/Glyph";
import { HeaderBack } from "../../components/HeaderBack";
import { ListRow } from "../../components/ListRow";
import { Mast, SectionTitle } from "../../components/Mast";
import { Screen } from "../../components/Screen";
import { StatusChip } from "../../components/StatusChip";
import { Text } from "../../components/Text";
import { reportError } from "../../lib/reportError";
import {
  coachingRows,
  contactRows,
  heightFromAnswers,
  intakeRows,
  intakeSubmittedLabel,
  limitationBlock,
  setupLine,
  type InfoRow,
} from "./infoModel";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { Bone } from "../../motion/Bone";

type Props = {
  relationshipId: string;
  displayName: string;
  workspace?: ClientWorkspace | null;
  onOpenIntake: () => void;
  onBack: () => void;
};

export function ClientInfoScreen({
  relationshipId,
  displayName,
  workspace: workspaceProp = null,
  onOpenIntake,
  onBack,
}: Props) {
  const styles = useStyles();
  const { api } = useAuth();
  const [workspace, setWorkspace] = useState<ClientWorkspace | null>(
    workspaceProp,
  );
  const [intake, setIntake] = useState<OnboardingFormResponse | null>(null);
  const [startWeightKg, setStartWeightKg] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const ws =
        workspaceProp ?? (await api.getClientWorkspace(relationshipId));
      setWorkspace(ws);

      let response: OnboardingFormResponse | null = null;
      try {
        response = await api.getOnboardingResponse(relationshipId);
      } catch (err) {
        if (!(err instanceof ApiClientError && err.status === 404)) {
          reportError("clientInfo.intake", err);
        }
      }
      setIntake(response);

      let start: number | null = null;
      try {
        const metrics = await api.getProgressMetrics(relationshipId, {
          keys: ["weight"],
          range: "all",
        });
        const weight = metrics.series.find((s) => s.key === "weight");
        const first = weight?.points
          ?.slice()
          .sort((a, b) => a.localDate.localeCompare(b.localDate))[0];
        if (first && typeof first.value === "number") start = first.value;
      } catch (err) {
        reportError("clientInfo.progress", err);
      }
      setStartWeightKg(start);
    } catch (err) {
      setError(
        userFacingMessage(err, { fallback: "Couldn't load client info." }),
      );
    } finally {
      setLoading(false);
    }
  }, [api, relationshipId, workspaceProp]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const name = formatPersonName(
    workspace?.header.traineeDisplayName || displayName,
  );
  const first = name.split(" ")[0] || name;
  const answers = intake?.answers ?? null;
  const coaching = workspace
    ? coachingRows({
        workspace,
        startWeightKg,
        heightCm: heightFromAnswers(answers),
      })
    : [];
  const limitation = limitationBlock(answers);
  const intakeSummary = intakeRows(answers);
  const contact = workspace ? contactRows(workspace) : [];
  const submitted = intakeSubmittedLabel(intake);

  return (
    <Screen
      v3
      title={`${first} · info`}
      chrome="app"
      showHeader={false}
      refreshing={false}
      onRefresh={() => {
        setLoading(true);
        void load();
      }}
    >
      <Mast
        plain
        title="Goal and intake"
        subtitle={name}
        leading={<HeaderBack onPress={onBack} label={first} />}
      />

      {error ? <ErrorBanner message={error} /> : null}
      {loading && !workspace ? (
        <View style={styles.skel}>
          <Bone style={styles.skelBar} />
          <Bone style={styles.skelBar} />
        </View>
      ) : null}

      {workspace ? (
        <>
          <Section title="Coaching">
            {coaching.map((row, index) => (
              <InfoLine key={row.label} row={row} divider={index > 0} />
            ))}
            <ListRow
              divider
              icon={(color) => <Glyph name="target" size={18} color={color} />}
              title="Expectations"
              subtitle={setupLine(workspace.configuration.configuration)}
            />
          </Section>

          {limitation ? (
            <Section title="Limitations and injuries">
              <View style={styles.limit}>
                <StatusChip label="Limitation" tone="attention" />
                <Text variant="body">{limitation.body}</Text>
                <Text variant="caption">{limitation.footer}</Text>
              </View>
            </Section>
          ) : null}

          <Section title="Intake">
            {intakeSummary.map((row, index) => (
              <InfoLine key={row.label} row={row} divider={index > 0} />
            ))}
            <ListRow
              divider={intakeSummary.length > 0}
              icon={(color) => <Glyph name="book" size={18} color={color} />}
              title="Intake answers"
              subtitle={
                submitted ??
                (workspace.header.onboardingStatus === "onboarding_pending"
                  ? "Not sent yet"
                  : "Read them in full")
              }
              onPress={onOpenIntake}
            />
          </Section>

          <Section title="Contact">
            {contact.map((row, index) => (
              <InfoLine key={row.label} row={row} divider={index > 0} />
            ))}
          </Section>
        </>
      ) : null}
    </Screen>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <View>
      <SectionTitle title={title} />
      <Card flush>{children}</Card>
    </View>
  );
}

/** A label and its value on one line of a card. */
export function InfoLine({ row, divider }: { row: InfoRow; divider: boolean }) {
  const styles = useStyles();
  return (
    <View>
      {divider ? <View style={styles.divider} /> : null}
      <View style={styles.line}>
        <Text variant="body" tone="ink3" style={styles.lineLabel}>
          {row.label}
        </Text>
        <Text variant="bodyStrong" style={styles.lineValue}>
          {row.value}
        </Text>
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  divider: { backgroundColor: t.colors.line, height: 1, marginHorizontal: t.layout.tileInset },
  line: {
    flexDirection: "row",
    gap: 12,
    justifyContent: "space-between",
    minHeight: 48,
    paddingHorizontal: t.layout.tileInset,
    paddingVertical: 13,
  },
  lineLabel: { maxWidth: "42%" },
  // A long email wraps instead of running off the card.
  lineValue: { flex: 1, minWidth: 0, textAlign: "right" },
  limit: { gap: 9, paddingHorizontal: t.layout.tileInset, paddingVertical: 13 },
  skel: { gap: 10, marginTop: 12 },
  skelBar: {
    backgroundColor: t.colors.skel1,
    borderRadius: t.radii.card,
    height: 120,
  },
}));
