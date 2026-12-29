import { useEffect, useState } from "react";
import { View } from "react-native";
import type { FitBudApiClient } from "@fitbud/api-client";
import type { MealAssignment } from "@fitbud/contracts";
import { formatCivilDate, formatClockTime, formatLocalDate, formatPersonName } from "@fitbud/core";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { Glyph } from "../../components/Glyph";
import { StatusChip } from "../../components/StatusChip";
import { Text } from "../../components/Text";
import { addDays } from "../../lib/dates";
import { reportError } from "../../lib/reportError";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { MealLogBody } from "../diet/MealLogBody";
import { dietMealBadge, dietMealTone } from "../diet/model";
import {
  activityTag,
  firstName,
  parseMealComplianceId,
  type ActivityEventLike,
} from "./model";
import { Bone } from "../../motion/Bone";

type Props = {
  visible: boolean;
  event: ActivityEventLike | null;
  api: FitBudApiClient;
  zone: string;
  onDismiss: () => void;
  onOpenClient: () => void;
  onAddNote: () => void;
  /** Already on the client's page: nothing to open. */
  ownPage?: boolean;
};

/**
 * TM-09b: the meal behind an Activity row, planned beside logged. The feed
 * carries only a line, so the meal itself is read when the sheet opens; until
 * then, or when it is gone, the feed's own line stands.
 */
export function ActivityMealSheet({
  visible,
  event,
  api,
  zone,
  onDismiss,
  onOpenClient,
  onAddNote,
  ownPage = false,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [meal, setMeal] = useState<MealAssignment | null>(null);
  const [reading, setReading] = useState(false);

  useEffect(() => {
    setMeal(null);
    const complianceId = visible && event ? parseMealComplianceId(event.id) : null;
    if (!complianceId || !event) {
      setReading(false);
      return;
    }
    let cancelled = false;
    setReading(true);
    // Logged late or from another time zone, the meal can sit a day either side.
    const day = event.mealDate ?? event.occurredAt.slice(0, 10);
    void api
      .listMealAssignments(event.relationshipId, {
        fromDate: addDays(day, -1),
        toDate: addDays(day, 1),
      })
      .then((page) => {
        if (cancelled) return;
        setMeal(page.items.find((item) => item.compliance?.id === complianceId) ?? null);
      })
      .catch((err: unknown) => reportError("activity.mealSheet", err))
      .finally(() => {
        if (!cancelled) setReading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api, event, visible]);

  if (!event) return null;

  const clientName = formatPersonName(event.traineeDisplayName ?? "Client");
  const first = firstName(clientName);
  const tag = activityTag(event);
  const badge = meal ? dietMealBadge(meal) : null;
  return (
    <BottomSheet
      visible={visible}
      title={`${first} · ${meal?.mealName ?? "Meal"}`}
      subtitle={`${formatCivilDate(formatLocalDate(new Date(event.occurredAt), zone))} ${formatClockTime(event.occurredAt, zone)}`}
      onDismiss={onDismiss}
      footer={
        <View style={styles.actions}>
          {ownPage ? null : (
            <Button
              label={`Open ${first}`}
              variant="secondary"
              onPress={onOpenClient}
              style={styles.action}
            />
          )}
          <Button
            label="Add note"
            variant="tint"
            icon={<Glyph name="note" size={17} color={colors.brandInk} />}
            onPress={onAddNote}
            style={styles.action}
          />
        </View>
      }
    >
      <View style={styles.chip}>
        {badge ? (
          <StatusChip label={badge.label} tone={dietMealTone(badge)} />
        ) : (
          <StatusChip
            label={tag.label}
            tone={tag.kind === "as_planned" ? "positive" : "neutral"}
          />
        )}
      </View>
      {meal ? (
        <MealLogBody meal={meal} displayName={clientName} first={first} zone={zone} />
      ) : reading ? (
        <View accessibilityLabel="Loading the meal" style={styles.loading}>
          <Bone style={[styles.block, { height: 58 }]} />
          <Bone style={[styles.block, { height: 40 }]} />
          <Bone style={[styles.block, { height: 40 }]} />
        </View>
      ) : (
        <Text variant="body">
          {event.kcal != null
            ? `${event.summary} · ${event.kcal.toLocaleString("en-IN")} kcal`
            : event.summary}
        </Text>
      )}
    </BottomSheet>
  );
}

const useStyles = createThemedStyles((t) => ({
  chip: { flexDirection: "row", marginBottom: 12 },
  loading: { gap: 10 },
  block: { backgroundColor: t.colors.skel1, borderRadius: t.radii.tile },
  actions: { flexDirection: "row", gap: 9 },
  action: { flex: 1 },
}));
