import type { ReactNode } from "react";
import { View } from "react-native";
import { Glyph } from "../../components/Glyph";
import { IconButton } from "../../components/IconTile";
import { Text } from "../../components/Text";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { ClientAvatar, ClientNameLink } from "../ClientAvatar";

/** Whose item this is: avatar, name (opens the profile), goal and week. */
export function ReviewIdentity({
  name,
  subtitle,
  muted = false,
  onOpenProfile,
  right,
}: {
  name: string;
  subtitle: string;
  /** An ended client: grey avatar. */
  muted?: boolean;
  onOpenProfile?: (() => void) | undefined;
  right?: ReactNode;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.identity}>
      <ClientAvatar
        name={name}
        size={42}
        tone={
          muted
            ? { backgroundColor: colors.fill2, color: colors.ink3 }
            : undefined
        }
        onPress={onOpenProfile}
      />
      <View style={styles.identityText}>
        <View style={styles.nameRow}>
          <View style={styles.name}>
            <ClientNameLink name={name} variant="headline" onPress={onOpenProfile}>
              {name}
            </ClientNameLink>
          </View>
          {onOpenProfile ? (
            <Glyph name="next" size={16} color={colors.ink3} />
          ) : null}
        </View>
        {subtitle ? <Text variant="caption">{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

/** "1 of 3" between two arrow tiles: the only way between a client's items. */
export function ItemStepper({
  label,
  canPrev,
  canNext,
  onPrev,
  onNext,
  nextLabel = "Next item",
  tone = "brand",
  testIDs,
}: {
  label: string;
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  nextLabel?: string;
  /** `card` on the page, `brand` in a sheet. */
  tone?: "brand" | "card";
  testIDs?: { root: string; prev: string; label: string; next: string };
}) {
  const styles = useStyles();
  return (
    <View style={styles.stepper} testID={testIDs?.root}>
      <IconButton
        icon="back"
        tone={tone}
        accessibilityLabel="Previous item"
        disabled={!canPrev}
        onPress={onPrev}
        testID={testIDs?.prev}
      />
      <Text
        style={styles.stepLabel}
        tone="ink2"
        accessibilityLabel={`Item ${label}`}
        testID={testIDs?.label}
      >
        {label}
      </Text>
      <IconButton
        icon="next"
        tone={tone}
        accessibilityLabel={nextLabel}
        disabled={!canNext}
        onPress={onNext}
        testID={testIDs?.next}
      />
    </View>
  );
}

const useStyles = createThemedStyles(() => ({
  identity: { alignItems: "center", flexDirection: "row", gap: 12 },
  identityText: { flex: 1, gap: 1, minWidth: 0 },
  name: { flexShrink: 1 },
  nameRow: { alignItems: "center", flexDirection: "row", gap: 3 },
  stepper: { alignItems: "center", flexDirection: "row", gap: 2 },
  stepLabel: {
    fontSize: 13,
    fontVariant: ["tabular-nums"],
    fontWeight: "600",
    lineHeight: 18,
    minWidth: 46,
    textAlign: "center",
  },
}));
