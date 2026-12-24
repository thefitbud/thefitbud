/**
 * TM-12b: one meal of the client's day, planned beside logged.
 * WhatsApp is a wa.me prefill the trainer sends — never auto-send.
 */
import { useState } from "react";
import { View } from "react-native";
import type { MealAssignment } from "@fitbud/contracts";
import { formatCivilDate, formatPersonName } from "@fitbud/core";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { Glyph } from "../../components/Glyph";
import { StatusChip } from "../../components/StatusChip";
import { WhatsAppGlyph } from "../../components/m2";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { openContextualWhatsApp } from "../whatsapp";
import { MealLogBody } from "./MealLogBody";
import { dietMealBadge, dietMealTone } from "./model";

type Props = {
  visible: boolean;
  meal: MealAssignment | null;
  displayName: string;
  whatsappE164?: string | null;
  /** The client's zone, for the time of an edit (Z14-16). */
  clientZone?: string;
  onDismiss: () => void;
  onAddNote: () => void;
};

export function DietMealSheet({
  visible,
  meal,
  displayName,
  whatsappE164,
  clientZone = "Asia/Kolkata",
  onDismiss,
  onAddNote,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  // The last meal stays drawn while the sheet slides away.
  const [shown, setShown] = useState(meal);
  if (meal && meal !== shown) setShown(meal);
  const first = formatPersonName(displayName).split(/\s+/)[0] || "Client";
  const badge = shown ? dietMealBadge(shown) : null;
  return (
    <BottomSheet
      visible={visible && meal != null}
      title={shown ? `${first} · ${shown.mealName}` : undefined}
      subtitle={shown ? formatCivilDate(shown.localDate) : undefined}
      onDismiss={onDismiss}
      footer={
        <View style={styles.actions}>
          <Button
            label="Add note"
            variant="tint"
            icon={<Glyph name="note" size={17} color={colors.brandInk} />}
            onPress={onAddNote}
            style={styles.action}
          />
          <Button
            label="WhatsApp"
            variant="tint"
            icon={<WhatsAppGlyph size={17} />}
            onPress={() => {
              void openContextualWhatsApp({
                phoneE164: whatsappE164,
                draftText: `Hi ${first}, about your ${(shown?.mealName ?? "meal").toLowerCase()}…`,
              });
            }}
            style={styles.action}
          />
        </View>
      }
    >
      {shown && badge ? (
        <>
          <View style={styles.chip}>
            <StatusChip label={badge.label} tone={dietMealTone(badge)} />
          </View>
          <MealLogBody meal={shown} displayName={displayName} first={first} zone={clientZone} />
        </>
      ) : null}
    </BottomSheet>
  );
}

const useStyles = createThemedStyles(() => ({
  chip: { flexDirection: "row", marginBottom: 12 },
  actions: { flexDirection: "row", gap: 9 },
  action: { flex: 1 },
}));
