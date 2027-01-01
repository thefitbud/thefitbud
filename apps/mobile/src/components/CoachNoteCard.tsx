import { View } from "react-native";
import { Card } from "./Card";
import { IconTile } from "./IconTile";
import { Text } from "./Text";
import { createThemedStyles } from "../providers/ThemeProvider";
import { layout } from "./pagePadding";

/** What the coach wrote on a plan, workout or meal: "From Rahul" and the text. */
export function CoachNoteCard({ coachName, note }: { coachName: string; note: string }) {
  const styles = useStyles();
  return (
    <Card style={styles.card} accessibilityLabel={`${coachName}: ${note}`}>
      <IconTile icon="note" />
      <View style={styles.copy}>
        <Text variant="bodyStrong">{`From ${coachName}`}</Text>
        <Text variant="caption">{note}</Text>
      </View>
    </Card>
  );
}

const useStyles = createThemedStyles(() => ({
  card: { flexDirection: "row", gap: 10, paddingHorizontal: layout.tileInset, paddingVertical: 13 },
  copy: { flex: 1, gap: 3, minWidth: 0 },
}));
