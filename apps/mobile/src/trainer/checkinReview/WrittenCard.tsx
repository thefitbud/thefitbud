import { View } from "react-native";
import { DarkCard } from "../../components/DarkCard";
import { HeroButton } from "../../components/HeroCard";
import { Text } from "../../components/Text";
import { createThemedStyles } from "../../providers/ThemeProvider";
import type { ReviewTextRow } from "../checkinReviewRows";

/** What the client wrote, in their words: the page's one violet card. */
export function WrittenCard({
  eyebrow,
  texts,
  replyLabel,
  replyDisabled,
  onReply,
}: {
  eyebrow: string;
  texts: readonly ReviewTextRow[];
  /** Undefined hides the reply action. */
  replyLabel?: string | undefined;
  replyDisabled: boolean;
  onReply: () => void;
}) {
  const styles = useStyles();
  return (
    <DarkCard testID="checkin-written">
      <Text variant="label" tone="heroSub">
        {eyebrow}
      </Text>
      {texts.map((item) => (
        <View key={item.fieldId} style={styles.block}>
          <Text variant="caption" tone="heroSub">
            {item.label}
          </Text>
          <Text variant="headline" tone="heroFg" style={styles.quote}>
            {`“${item.text}”`}
          </Text>
        </View>
      ))}
      {replyLabel ? (
        <HeroButton label={replyLabel} disabled={replyDisabled} onPress={onReply} />
      ) : null}
    </DarkCard>
  );
}

const useStyles = createThemedStyles(() => ({
  block: { gap: 2, marginTop: 10 },
  quote: { fontWeight: "600" },
}));
