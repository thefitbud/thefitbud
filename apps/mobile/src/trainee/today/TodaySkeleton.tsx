import { View } from "react-native";
import { Card } from "../../components/Card";
import { CountsShape, HeadingShape, HeroShape, NutritionShape } from "../../components/LoadingShapes";
import { Text } from "../../components/Text";
import { Bone } from "../../motion/Bone";
import { createThemedStyles } from "../../providers/ThemeProvider";

/** Today while it loads: the same cards at the same places. */
export function TodaySkeleton() {
  const styles = useStyles();
  return (
    <View style={styles.stack} accessibilityLabel="Loading today">
      {/* Kept as text for screen readers and the Maestro wait on it. */}
      <Text style={styles.srOnly}>Loading your day…</Text>
      <NutritionShape link />
      <CountsShape />
      <HeroShape />
      <View>
        <HeadingShape width={52} />
        <Card style={styles.meal}>
          <View style={styles.lines}>
            <Bone style={[styles.bone, styles.time]} />
            <Bone style={[styles.bone, styles.name]} />
            <Bone style={[styles.bone, styles.kcal]} />
          </View>
          <Bone style={[styles.bone, styles.tile]} />
        </Card>
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  stack: { gap: t.layout.block },
  srOnly: { height: 1, overflow: "hidden", position: "absolute", width: 1 },
  meal: { alignItems: "center", flexDirection: "row", gap: 12, minHeight: 120 },
  lines: { flex: 1, gap: 11 },
  bone: { backgroundColor: t.colors.skel1, borderRadius: 6 },
  time: { height: 11, width: 112 },
  name: { height: 14, width: "82%" },
  kcal: { height: 11, width: 74 },
  tile: { borderRadius: t.radii.tile, height: 38, width: 38 },
}));
