import { View } from "react-native";
import type { TrainerNote } from "@fitbud/contracts";
import { formatCivilDate } from "@fitbud/core";
import { Glyph } from "../../components/Glyph";
import { Text } from "../../components/Text";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";

/** "Aarav sees it" or "Only you": the mark never relies on the icon alone. */
export function noteVisibilityText(
  visibility: TrainerNote["visibility"],
  first: string,
): string {
  if (visibility === "client") return first ? `${first} sees it` : "Client sees it";
  return "Only you";
}

/** One coach note (TM-03b3, TM-03k): the text, then who can see it and the date. */
export function NoteRow({
  note,
  first,
  divider = false,
}: {
  note: TrainerNote;
  first: string;
  divider?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View testID="note-row">
      {divider ? <View style={styles.divider} /> : null}
      <View style={styles.block}>
        <Text variant="body">{note.body}</Text>
        <View style={styles.meta}>
          <Glyph
            name={note.visibility === "client" ? "people" : "lock"}
            color={colors.ink3}
            size={14}
          />
          <Text variant="caption" style={styles.metaText}>
            {`${noteVisibilityText(note.visibility, first)} · ${formatCivilDate(note.createdAt.slice(0, 10))}`}
          </Text>
        </View>
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  divider: { backgroundColor: t.colors.line, height: 1, marginHorizontal: t.layout.tileInset },
  block: { gap: 5, paddingHorizontal: t.layout.tileInset, paddingVertical: 13 },
  meta: { alignItems: "center", flexDirection: "row", gap: 6 },
  metaText: { flex: 1 },
}));
