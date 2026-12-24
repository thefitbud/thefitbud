import { ThemeScope, createThemedStyles } from "../../providers/ThemeProvider";
import { useMemo, useState } from "react";
import { Linking, Pressable, ScrollView, View } from "react-native";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { Text } from "../../components/Text";
import type {
  CoachingRelationship,
  CreateCoachAskRequest,
} from "@fitbud/contracts";
import {
  askCoachGoLink,
  buildAskCoachMessage,
  whatsappHref,
} from "@fitbud/core";
import { spacing, touchTargetMin } from "@fitbud/ui-mobile";
import { userFacingMessage } from "@fitbud/api-client";
import { reportError } from "../../lib/reportError";
import { stage1Api } from "../../lib/stage1Api";
import { useAuth } from "../../auth/AuthProvider";
import { ErrorBanner } from "../../components/ErrorBanner";
import { WhatsAppGlyph } from "../../components/m2/WhatsAppGlyph";

type CoachAskItemType = CreateCoachAskRequest["itemType"];

const MEAL_TOPICS = [
  "Swap a food",
  "Portion size",
  "Form check",
  "Pain or discomfort",
  "Can't do this today",
  "Other",
] as const;

const WORKOUT_TOPICS = [
  "Form check",
  "Pain or discomfort",
  "Can't do this today",
  "Other",
] as const;

const CHECKIN_TOPICS = ["Pain or discomfort", "Other"] as const;

function topicsForItemType(itemType: CoachAskItemType): readonly string[] {
  switch (itemType) {
    case "meal_assignment":
    case "plan_version":
      return MEAL_TOPICS;
    case "workout_assignment":
    case "exercise_execution":
      return WORKOUT_TOPICS;
    case "checkin":
      return CHECKIN_TOPICS;
    default: {
      const _exhaustive: never = itemType;
      return _exhaustive;
    }
  }
}

type Props = {
  relationship?: CoachingRelationship;
  relationshipId?: string;
  coachName?: string;
  phone?: string | null;
  itemType: CoachAskItemType;
  itemId: string;
  itemLabel: string;
  dateLabel: string;
  topic?: string;
  onDone: () => void;
  onCancel: () => void;
};

function goKindForItem(
  itemType: CoachAskItemType,
): "meal" | "workout" | "checkin" | "exercise" | "plan" {
  switch (itemType) {
    case "meal_assignment":
      return "meal";
    case "workout_assignment":
      return "workout";
    case "exercise_execution":
      return "exercise";
    case "checkin":
      return "checkin";
    case "plan_version":
      return "plan";
    default: {
      const _exhaustive: never = itemType;
      return _exhaustive;
    }
  }
}

function firstName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "your coach";
  return trimmed.split(/\s+/)[0] ?? trimmed;
}

function AskCoachSheetBody({
  relationship,
  relationshipId,
  coachName,
  phone,
  itemType,
  itemId,
  itemLabel,
  dateLabel,
  topic: initialTopic,
  onDone,
  onCancel,
}: Props) {
  const styles = useStyles();
  const { api } = useAuth();
  const s1 = stage1Api(api);
  const resolvedRelationshipId = relationship?.id ?? relationshipId ?? "";
  const coach =
    coachName?.trim() ||
    relationship?.trainerDisplayName?.trim() ||
    "Your coach";
  const coachShort = firstName(coach);
  const phoneE164 = phone ?? relationship?.trainerWhatsappE164 ?? null;

  const topics = useMemo(() => topicsForItemType(itemType), [itemType]);
  const defaultTopic = topics[0] ?? "Other";
  const initialAllowed =
    initialTopic && topics.some((t) => t.toLowerCase() === initialTopic.toLowerCase())
      ? topics.find((t) => t.toLowerCase() === initialTopic!.toLowerCase())!
      : defaultTopic;
  const [topic, setTopic] = useState<string>(initialAllowed);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [painAck, setPainAck] = useState(false);

  const hasNumber = Boolean(phoneE164 && phoneE164.replace(/\D/g, "").length >= 10);
  const isPain = topic === "Pain or discomfort";

  const preview = useMemo(() => {
    const link = askCoachGoLink(goKindForItem(itemType), itemId);
    const topicText =
      topic.trim().toLowerCase() === itemLabel.trim().toLowerCase()
        ? "a question"
        : topic.toLowerCase();
    const built = buildAskCoachMessage({
      coachName: coachShort,
      itemLabel,
      date: dateLabel,
      topic: topicText,
      link,
    });
    const shortLink = link.includes("fitbud.app/go/")
      ? "fitbud.app/go/…"
      : link.length > 36
        ? `${link.slice(0, 32)}…`
        : link;
    const plainText = built.hrefText.replace(link, "").trimEnd();
    return { ...built, plainText, shortLink };
  }, [coachShort, dateLabel, itemId, itemLabel, itemType, topic]);

  async function openWhatsApp() {
    if (!hasNumber || !resolvedRelationshipId) return;
    if (isPain && !painAck) {
      setPainAck(true);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await s1.createCoachAsk({
        relationshipId: resolvedRelationshipId,
        itemType,
        itemId,
        topic: topic.slice(0, 64),
      });
      const url = whatsappHref({
        phoneE164,
        draftText: preview.hrefText,
      });
      try {
        await Linking.openURL(url);
      } catch (openErr) {
        reportError("AskCoachSheet.openWhatsApp", openErr);
        setError("Couldn't open WhatsApp. Your question was still noted.");
        setLoading(false);
        return;
      }
      onDone();
    } catch (err) {
      // AGENTS.md no misleading catch: only the API's own curated message is
      // shown as-is; anything else gets a short code and is reported.
      reportError("AskCoachSheet.createAsk", err);
      setError(
        userFacingMessage(err, { fallback: "Couldn't send your question. Check your connection and try again." }),
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <BottomSheet
      visible
      title={`Ask ${coachShort}`}
      subtitle={`About: ${itemLabel} · ${dateLabel}`}
      onDismiss={onCancel}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        style={styles.scroll}
        contentContainerStyle={styles.sheetScroll}
      >
            {error ? <ErrorBanner message={error} /> : null}

            <View style={styles.chips}>
              {topics.map((option) => {
                const selected = topic === option;
                return (
                  <Pressable
                    key={option}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => {
                      setTopic(option);
                      setPainAck(false);
                    }}
                    style={[styles.chip, selected && styles.chipOn]}
                  >
                    <Text
                      style={[styles.chipLabel, selected && styles.chipLabelOn]}
                    >
                      {option}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text variant="bodyStrong">Message preview</Text>
            <View style={styles.waprev}>
              <Text style={styles.waprevText} numberOfLines={4}>
                {preview.plainText}
              </Text>
              {preview.shortLink ? (
                <Text style={styles.waprevLink} numberOfLines={1}>
                  {preview.shortLink}
                </Text>
              ) : null}
            </View>

            {isPain && painAck ? (
              <Text style={styles.safety}>
                If it&apos;s sharp pain or you feel unwell, stop and get medical
                help.
              </Text>
            ) : null}

            {!hasNumber ? (
              <Text style={styles.fallback}>
                {coachShort} hasn&apos;t added a WhatsApp number yet.
              </Text>
            ) : null}

            <Button
              label={isPain && !painAck ? "Continue" : "Open in WhatsApp"}
              loading={loading}
              disabled={!hasNumber || !resolvedRelationshipId}
              icon={isPain && !painAck ? undefined : <WhatsAppGlyph size={20} />}
              onPress={() => void openWhatsApp()}
            />
            <Text style={styles.caption}>
              Your message is sent from your WhatsApp. FitBud only notes that you
              asked.
            </Text>
      </ScrollView>
    </BottomSheet>
  );
}

const useStyles = createThemedStyles((t) => ({
  sheet: {
    backgroundColor: t.colors.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: "88%",
    paddingBottom: spacing.xl,
    paddingHorizontal: 16,
    paddingTop: spacing.sm,
    shadowColor: t.colors.fixedNavy,
    shadowOffset: { width: 0, height: -10 },
    shadowOpacity: 0.22,
    shadowRadius: 40,
  },
  scroll: { maxHeight: 520 },
  sheetScroll: { gap: spacing.md },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  chip: {
    backgroundColor: t.colors.brandTint,
    borderRadius: t.radii.button,
    justifyContent: "center",
    minHeight: touchTargetMin,
    paddingHorizontal: 13,
    paddingVertical: spacing.sm,
  },
  chipOn: { backgroundColor: t.colors.brand },
  chipLabel: { color: t.colors.brandInk, fontSize: 13, fontWeight: "600" },
  chipLabelOn: { color: t.colors.onBrand },
  waprev: {
    backgroundColor: t.colors.waBubble,
    borderColor: t.colors.line,
    borderRadius: 16,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderBottomRightRadius: 16,
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  waprevText: {
    color: t.colors.ink,
    fontSize: 14,
    lineHeight: 20,
  },
  waprevLink: {
    color: t.colors.waInk,
    fontSize: 12,
    marginTop: 4,
  },
  safety: {
    color: t.colors.ink2,
    fontSize: 13,
    lineHeight: 18,
  },
  fallback: {
    color: t.colors.ink3,
    fontSize: 13,
  },
  caption: {
    color: t.colors.ink3,
    fontSize: 12,
    lineHeight: 17,
    textAlign: "center",
  },
}));

/** AskCoachSheet in the system theme (Z12-49): its own styles read the scope. */
export function AskCoachSheet(props: Parameters<typeof AskCoachSheetBody>[0]) {
  return (
    <ThemeScope scheme="system" drivesSystemBars={false}>
      <AskCoachSheetBody {...props} />
    </ThemeScope>
  );
}
