import { useEffect, useState } from "react";
import { View } from "react-native";
import type { FitBudApiClient } from "@fitbud/api-client";
import type { MealAssignment } from "@fitbud/contracts";
import { formatCivilDate, formatClockTime, formatPersonName } from "@fitbud/core";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { Glyph } from "../../components/Glyph";
import { StatusChip } from "../../components/StatusChip";
import { Text } from "../../components/Text";
import { reportError } from "../../lib/reportError";
import {
  activityTag,
  clientEditMarker,
  firstName,
  parseMealComplianceId,
  type ActivityEventLike,
} from "./model";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";

type Props = {
  visible: boolean;
  event: ActivityEventLike | null;
  api: FitBudApiClient;
  zone: string;
  onDismiss: () => void;
  onOpenClient: () => void;
  onAddNote: () => void;
};

/**
 * TM-09b: meal row sheet. Loads the assignment when the compliance id is on
 * the event; food PLAN/ATE line items wait on richer feed payloads (recorded
 * departure — mock shows a food table).
 */
export function ActivityMealSheet({
  visible,
  event,
  api,
  zone,
  onDismiss,
  onOpenClient,
  onAddNote,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [assignment, setAssignment] = useState<MealAssignment | null>(null);

  useEffect(() => {
    if (!visible || !event) {
      setAssignment(null);
      return;
    }
    const complianceId = parseMealComplianceId(event.id);
    if (!complianceId) {
      setAssignment(null);
      return;
    }
    let cancelled = false;
    void api
      .listMealAssignments(event.relationshipId, {
        fromDate: event.occurredAt.slice(0, 10),
        toDate: event.occurredAt.slice(0, 10),
      })
      .then((page) => {
        if (cancelled) return;
        const match =
          page.items.find((item) => item.compliance?.id === complianceId) ??
          null;
        setAssignment(match);
      })
      .catch((err: unknown) => {
        reportError("activity.mealSheet", err);
        if (!cancelled) setAssignment(null);
      });
    return () => {
      cancelled = true;
    };
  }, [api, event, visible]);

  if (!event) return null;

  const first = firstName(event.traineeDisplayName);
  const tag = activityTag(event);
  const mealName = assignment?.mealName ?? "Meal";
  const when = `${formatCivilDate(event.occurredAt.slice(0, 10))} ${formatClockTime(event.occurredAt, zone)}`;
  const ateKcal =
    assignment?.compliance?.loggedTotals?.energyKcal ?? event.kcal ?? null;
  const foodCount = assignment?.prescription?.items?.length ?? 0;
  const edit = clientEditMarker(assignment?.compliance, event.traineeDisplayName ?? "Client", zone);
  const changed =
    tag.kind === "changed" ||
    tag.kind === "ate_out" ||
    assignment?.compliance?.outcome === "modified";

  return (
    <BottomSheet
      visible={visible}
      title={`${first} · ${mealName}`}
      subtitle={`${when}${changed ? " · changed from the plan" : ""}`}
      onDismiss={onDismiss}
      footer={
        <View style={styles.actions}>
          <Button
            label={`Open ${first}`}
            variant="secondary"
            onPress={onOpenClient}
            style={styles.action}
          />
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
      <View style={styles.box}>
        <StatusChip
          label={edit ? "Edited" : tag.label}
          tone={tag.kind === "as_planned" && !edit ? "positive" : "neutral"}
        />
        <Text variant="body" style={styles.summary}>
          {event.summary}
        </Text>
        {ateKcal != null ? (
          <Text variant="bodyStrong" style={styles.kcal}>
            {`${ateKcal.toLocaleString("en-IN")} kcal logged`}
          </Text>
        ) : null}
        {foodCount > 0 ? (
          <Text variant="caption">
            {`${foodCount} food${foodCount === 1 ? "" : "s"} on the plan`}
          </Text>
        ) : null}
        <Text variant="caption">
          {`For ${formatPersonName(event.traineeDisplayName ?? "Client")}`}
        </Text>
      </View>
      {edit ? (
        <View style={styles.editBox} testID="meal-sheet-client-edit">
          <Glyph name="edit" size={18} color={colors.brandInk} />
          <View style={styles.editText}>
            <Text variant="bodyStrong">{edit.by}</Text>
            {edit.was ? <Text variant="caption">{edit.was}</Text> : null}
          </View>
        </View>
      ) : null}
    </BottomSheet>
  );
}

const useStyles = createThemedStyles((t) => ({
  box: {
    backgroundColor: t.colors.fill2,
    borderRadius: t.radii.button,
    gap: 3,
    padding: 14,
  },
  summary: { marginTop: 7 },
  kcal: { marginTop: 5 },
  editBox: {
    alignItems: "center",
    backgroundColor: t.colors.brandTint,
    borderRadius: t.radii.button,
    flexDirection: "row",
    gap: 11,
    padding: 14,
  },
  editText: { flex: 1, gap: 1 },
  actions: { flexDirection: "row", gap: 9 },
  action: { flex: 1 },
}));
