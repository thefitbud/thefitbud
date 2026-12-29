import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { Text } from "../../components/Text";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { Bone } from "../../motion/Bone";

/** A section whose own read failed: what is missing, and a way to ask again. */
export function SectionFailed({ text, onRetry }: { text: string; onRetry: () => void }) {
  const styles = useStyles();
  return (
    <Card style={styles.failed}>
      <Text variant="body" tone="ink2">
        {text}
      </Text>
      <Button label="Try again" variant="tint" size="sm" onPress={onRetry} />
    </Card>
  );
}

/** Quiet lines in the shape of the card that is loading. */
export function SectionLoading({ label, lines = 3 }: { label: string; lines?: number }) {
  const styles = useStyles();
  return (
    <Card style={styles.loading} accessibilityLabel={`${label}, loading`}>
      {Array.from({ length: lines }, (_, index) => (
        <Bone
          key={index}
          style={[styles.line, { width: index % 2 === 0 ? "88%" : "56%" }]}
        />
      ))}
    </Card>
  );
}

const useStyles = createThemedStyles((t) => ({
  failed: { gap: 12 },
  loading: { gap: 11 },
  line: { backgroundColor: t.colors.skel1, borderRadius: 7, height: 13 },
}));
