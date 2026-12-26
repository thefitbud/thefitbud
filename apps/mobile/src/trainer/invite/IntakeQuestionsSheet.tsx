import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { userFacingMessage } from "@fitbud/api-client";
import type { OnboardingFormVersion } from "@fitbud/contracts";
import { useAuth } from "../../auth/AuthProvider";
import { BottomSheet } from "../../components/BottomSheet";
import { Text } from "../../components/Text";
import { reportError } from "../../lib/reportError";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { SectionFailed, SectionLoading } from "../clientStatus/SectionState";

type Questions = OnboardingFormVersion["fields"];

/** The questions of an intake form, as the client will get them. Read only. */
export function IntakeQuestionsSheet({
  visible,
  templateId,
  title,
  onDismiss,
}: {
  visible: boolean;
  templateId: string;
  title: string;
  onDismiss: () => void;
}) {
  const styles = useStyles();
  const { api } = useAuth();
  const [read, setRead] = useState<{ id: string; questions: Questions } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const questions = read?.id === templateId ? read.questions : null;
  const wanted = visible && !questions;

  const load = useCallback(async () => {
    setFailed(null);
    try {
      const detail = await api.getOnboardingFormTemplate(templateId);
      const version =
        detail.versions.find((item) => item.id === detail.latestVersionId) ?? detail.versions[0];
      setRead({ id: templateId, questions: version?.fields ?? [] });
    } catch (err) {
      reportError("add-client.questions", err);
      setFailed(userFacingMessage(err, { fallback: "Couldn’t load the questions. Try again." }));
    }
  }, [api, templateId]);

  useEffect(() => {
    if (wanted) void load();
  }, [wanted, load]);

  return (
    <BottomSheet
      visible={visible}
      title={title}
      {...(questions
        ? {
            subtitle: `${questions.length} ${questions.length === 1 ? "question" : "questions"}`,
          }
        : {})}
      onDismiss={onDismiss}
    >
      {questions ? (
        <View>
          {questions.map((field, index) => (
            <View key={field.id} style={[styles.row, index > 0 ? styles.rule : null]}>
              <Text variant="body" style={styles.label}>
                {field.label}
              </Text>
              {field.required ? null : <Text variant="caption">Optional</Text>}
            </View>
          ))}
        </View>
      ) : failed ? (
        <SectionFailed text={failed} onRetry={() => void load()} />
      ) : (
        <SectionLoading label="Questions" lines={5} />
      )}
    </BottomSheet>
  );
}

const useStyles = createThemedStyles((t) => ({
  row: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    justifyContent: "space-between",
    minHeight: 46,
    paddingVertical: 10,
  },
  rule: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  label: { flex: 1 },
}));
