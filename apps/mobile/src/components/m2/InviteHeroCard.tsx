import { View } from "react-native";
import {
  Calendar,
  ChartLine,
  CircleCheck,
} from "lucide-react-native";
import { fontFamilyBold, spacing } from "@fitbud/ui-mobile";
import {
  createThemedStyles,
  useTheme,
  withAlpha,
} from "../../providers/ThemeProvider";
import { Bone, useWaited } from "../../motion/Bone";
import { Reveal } from "../../motion/Reveal";
import { Glyph } from "../Glyph";
import { Text } from "../Text";
import { initialsFromName } from "./M2Layout";

type Props = {
  /** Null when the invite's owner could not be read: the card then says "Your coach". */
  coachName: string | null;
  /** The name is on its way: the card holds its shape. */
  loading?: boolean;
};

const BULLETS = [
  { icon: Calendar, text: "Your plan, day by day" },
  { icon: CircleCheck, text: "Log meals and workouts in a tap" },
  { icon: ChartLine, text: (coach: string) => `${coach} sees your progress` },
] as const;

export function InviteHeroCard({ coachName, loading = false }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const waited = useWaited(loading);
  if (loading) {
    return (
      <View style={styles.card} accessibilityLabel="Your invite, loading">
        <View style={styles.row}>
          <Bone style={[styles.bone, styles.avatar]} />
          <View style={styles.boneTitle}>
            <Bone style={[styles.bone, styles.boneLine, { width: "92%" }]} />
            <Bone style={[styles.bone, styles.boneLine, { width: "64%" }]} />
          </View>
        </View>
        <View style={styles.list}>
          {[148, 206, 172].map((width) => (
            <View key={width} style={styles.bulletRow}>
              <Bone style={[styles.bone, styles.boneIcon]} />
              <View style={styles.boneBullet}>
                <Bone style={[styles.bone, { height: 11, width }]} />
              </View>
            </View>
          ))}
        </View>
      </View>
    );
  }
  const coach = coachName?.trim() || "Your coach";
  const known = Boolean(coachName?.trim());
  return (
    <View style={styles.card} accessibilityRole="summary">
      <Reveal play={waited} style={styles.row}>
        <View style={styles.avatar}>
          {known ? (
            <Text style={styles.avatarText}>{initialsFromName(coach)}</Text>
          ) : (
            <Glyph name="user" color={colors.heroFg} size={22} />
          )}
        </View>
        <Text style={styles.title} accessibilityRole="header">
          {coach} invited you to coaching on FitBud
        </Text>
      </Reveal>
      <View style={styles.list}>
        {BULLETS.map((bullet, index) => {
          const Icon = bullet.icon;
          const line =
            typeof bullet.text === "function"
              ? bullet.text(known ? coach.split(/\s+/)[0]! : coach)
              : bullet.text;
          return (
            <Reveal key={line} play={waited} index={index + 1} style={styles.bulletRow}>
              <Icon size={18} color={withAlpha(colors.heroFg, 0.72)} strokeWidth={1.75} />
              <Text style={styles.bulletText}>{line}</Text>
            </Reveal>
          );
        })}
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  card: {
    // v3 hero surface: navy in light, a raised charcoal card in dark (DESIGN-SYSTEM-v3 §9).
    backgroundColor: t.colors.heroB,
    borderRadius: t.radii.card,
    borderWidth: t.scheme === "dark" ? 1 : 0,
    borderColor: t.colors.edge,
    overflow: "hidden",
    padding: 18,
  },
  bone: { backgroundColor: withAlpha(t.colors.heroFg, 0.16), borderRadius: 6 },
  boneTitle: { flex: 1, gap: 12, height: 52, justifyContent: "center" },
  boneLine: { height: 14 },
  boneIcon: { borderRadius: 9, height: 18, width: 18 },
  boneBullet: { height: 20, justifyContent: "center" },
  row: {
    alignItems: "center",
    flexDirection: "row",
    gap: spacing.md,
  },
  avatar: {
    alignItems: "center",
    backgroundColor: withAlpha(t.colors.heroFg, 0.14),
    borderRadius: 14,
    height: 48,
    justifyContent: "center",
    width: 48,
  },
  avatarText: {
    color: t.colors.heroFg,
    fontSize: 17,
    fontWeight: "700",
  },
  title: {
    color: t.colors.heroFg,
    flex: 1,
    fontFamily: fontFamilyBold,
    fontSize: 20,
    fontWeight: "700",
    letterSpacing: -0.3,
    lineHeight: 26,
  },
  list: {
    gap: spacing.sm,
    marginTop: 14,
  },
  bulletRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
  },
  bulletText: {
    color: withAlpha(t.colors.heroFg, 0.88),
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
  },
}));
