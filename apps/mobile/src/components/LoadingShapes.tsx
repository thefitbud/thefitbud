import { View } from "react-native";
import { Bone } from "../motion/Bone";
import { createThemedStyles } from "../providers/ThemeProvider";
import { Card } from "./Card";

/**
 * Loading shapes of the cards that lead a page. Each has the size and layout of
 * the card it stands in for, so nothing jumps when the real one arrives. The
 * grey blocks breathe (`Bone`); the cards around them keep still.
 */

/** `NutritionPanel`: heading, ring, three bars and the line under them. */
export function NutritionShape({
  link = false,
  label,
}: {
  /** With a link beside its heading. */
  link?: boolean;
  /** Spoken name, on a page that has no line of its own to say it is loading. */
  label?: string;
}) {
  const styles = useStyles();
  return (
    <Card style={styles.nutrition} {...(label ? { accessibilityLabel: label } : {})}>
      <View style={[styles.nutritionHead, link ? styles.nutritionHeadLink : null]}>
        <Bone style={[styles.bone, styles.title]} />
      </View>
      <View style={styles.nutritionTop}>
        <Bone style={styles.ring} />
        <View style={styles.macros}>
          {[0, 1, 2].map((row) => (
            <View key={row} style={styles.macro}>
              <View style={styles.between}>
                <Bone style={[styles.bone, styles.short]} />
                <Bone style={[styles.bone, styles.short]} />
              </View>
              <Bone style={[styles.bone, styles.track]} />
            </View>
          ))}
        </View>
      </View>
      <View style={styles.nutritionFoot}>
        <Bone style={[styles.bone, styles.foot]} />
      </View>
    </Card>
  );
}

/** Three counts side by side: label, number, bar. */
export function CountsShape({ card = true }: { card?: boolean }) {
  const styles = useStyles();
  const cells = [0, 1, 2].map((cell) => (
    <View key={cell} style={[styles.count, cell > 0 ? styles.countRule : null]}>
      <Bone style={[styles.bone, styles.countLabel]} />
      <Bone style={[styles.bone, styles.countValue]} />
      <Bone style={[styles.bone, styles.track]} />
    </View>
  ));
  return card ? (
    <Card flush style={styles.counts}>
      {cells}
    </Card>
  ) : (
    <View style={styles.countsBare}>{cells}</View>
  );
}

/** `HeroCard`: the one dark card with its button. */
export function HeroShape() {
  const styles = useStyles();
  return (
    <View style={styles.hero}>
      <View style={styles.heroCopy}>
        <Bone style={[styles.onHero, styles.countLabel]} />
        <Bone style={[styles.onHero, styles.heroTitle]} />
        <Bone style={[styles.onHero, styles.heroDetail]} />
      </View>
      <Bone style={[styles.onHero, styles.heroButton]} />
    </View>
  );
}

/** A section heading with something at its right end. */
export function HeadingShape({ width = 116 }: { width?: number }) {
  const styles = useStyles();
  return (
    <View style={styles.heading}>
      <Bone style={[styles.bone, styles.title, { width }]} />
      <Bone style={[styles.bone, styles.headingRight]} />
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  bone: { backgroundColor: t.colors.skel1, borderRadius: 6 },
  between: { flexDirection: "row", justifyContent: "space-between" },
  title: { height: 14, width: 78 },
  short: { height: 11, width: 46 },
  track: { height: 6 },
  nutrition: { paddingVertical: 13 },
  nutritionHead: { height: 26, justifyContent: "center" },
  nutritionHeadLink: { height: 34 },
  nutritionTop: { alignItems: "center", flexDirection: "row", gap: 16 },
  ring: {
    borderColor: t.colors.skel1,
    borderRadius: 56,
    borderWidth: 8.5,
    height: 112,
    width: 112,
  },
  macros: { flex: 1, gap: 16 },
  macro: { gap: 9 },
  nutritionFoot: { alignItems: "center", height: 28, justifyContent: "flex-end" },
  foot: { height: 11, marginBottom: 3, width: 172 },
  counts: { flexDirection: "row", height: 78, paddingHorizontal: 4, paddingVertical: 13 },
  countsBare: { flex: 1, flexDirection: "row", paddingVertical: 4 },
  count: { flex: 1, justifyContent: "space-between", paddingHorizontal: 10 },
  countRule: { borderLeftColor: t.colors.line, borderLeftWidth: 1 },
  countLabel: { height: 11, width: "64%" },
  countValue: { height: 16, width: "46%" },
  hero: {
    backgroundColor: t.colors.skel1,
    borderRadius: t.radii.card,
    height: 159,
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 17,
  },
  heroCopy: { gap: 11, maxWidth: "60%" },
  onHero: { backgroundColor: t.colors.skel2, borderRadius: 6 },
  heroTitle: { height: 20, width: "82%" },
  heroDetail: { height: 11, width: "100%" },
  heroButton: { borderRadius: t.radii.button, height: 46 },
  heading: {
    alignItems: "center",
    flexDirection: "row",
    height: 44,
    justifyContent: "space-between",
    marginTop: 4,
    paddingHorizontal: 2,
  },
  headingRight: { height: 11, width: 90 },
}));
