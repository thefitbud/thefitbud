import { View } from "react-native";
import { fontFamilySemiBold } from "@fitbud/ui-mobile";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { Text } from "../../components/Text";
import { coachLogLabel, type CoachLogRoles } from "./coachLogLabel";
import { Glyph } from "../../components/Glyph";

type Props = CoachLogRoles & {
  /** The entry's `updatedAt`; shown as the date on an "Edited" label. */
  editedAt?: string | null;
  timeZone: string;
};

/** Shared label for coach-logged and coach-edited meal and measurement entries. */
export function CoachLogBadge({ editedAt, timeZone, ...roles }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const label = coachLogLabel(roles, editedAt, timeZone);
  if (!label) return null;
  return (
    <View style={styles.row} accessible accessibilityLabel={label}>
      <Glyph name="user" color={colors.brandInk} size={14} />
      <Text style={styles.text}>{label}</Text>
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  row: {
    alignItems: "center",
    alignSelf: "flex-start",
    backgroundColor: t.colors.brandTint,
    borderRadius: 999,
    flexDirection: "row",
    gap: 5,
    marginTop: 4,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  text: { color: t.colors.brandInk, fontFamily: fontFamilySemiBold, fontSize: 12 },
}));
