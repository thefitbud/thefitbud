/**
 * One Attention section as its own list (TM-01a6, TM-01a7): the same rows,
 * swipe and actions as on Attention. Back returns to Attention where it was
 * (Attention stays mounted underneath).
 */
import { FlatList, View } from "react-native";
import { SafeArea } from "../../components/SafeArea";
import { spacing } from "@fitbud/ui-mobile";
import { HeaderBack } from "../../components/HeaderBack";
import { PushedScreen } from "../../components/PushedScreen";
import { Button } from "../../components/Button";
import { Mast } from "../../components/Mast";
import { StateHero } from "../../components/StateHero";
import { Text } from "../../components/Text";
import { useHardwareBack } from "../../lib/useHardwareBack";
import { ThemeScope, createThemedStyles } from "../../providers/ThemeProvider";
import { NeedsYouRow, NeedsYouRowShell } from "./NeedsYouView";
import type {
  NeedsYouCardModel,
  NeedsYouSection,
  NeedsYouSectionId,
} from "./needsYouModel";

const EMPTY_COPY: Record<NeedsYouSectionId, { title: string; body: string }> = {
  missed: {
    title: "Nothing missed right now",
    body: "Every missed workout and meal is resolved or noted.",
  },
  asked: {
    title: "No questions right now",
    body: "Every question from a client has an answer.",
  },
  checkins: {
    title: "No check-ins to review",
    body: "Every submitted check-in has been reviewed.",
  },
  off: {
    title: "Nobody is off plan right now",
    body: "Every off-plan item is resolved or noted.",
  },
  reviewed: {
    title: "Nothing noted and still open",
    body: "Items you note stay here until you resolve them.",
  },
};

const SHORT_TITLE: Record<NeedsYouSectionId, string> = {
  missed: "Missed",
  asked: "Asked you",
  checkins: "Check-ins",
  off: "Off plan",
  reviewed: "Noted, still open",
};

export function sectionAllTitle(
  id: NeedsYouSectionId,
  section: NeedsYouSection | null,
): string {
  return section && section.count > 0
    ? `${SHORT_TITLE[id]} · ${section.count}`
    : SHORT_TITLE[id];
}

type Props = {
  sectionId: NeedsYouSectionId;
  /** The live section: null once its last item is resolved or noted. */
  section: NeedsYouSection | null;
  offline: boolean;
  onBack: () => void;
  onCardAction: (card: NeedsYouCardModel) => void;
  onMarkReviewed: (card: NeedsYouCardModel) => void;
  onOpenProfile?: (relationshipId: string) => void;
  animateIn?: boolean;
};

export function SectionAllScreen({
  sectionId,
  section,
  offline,
  onBack,
  onCardAction,
  onMarkReviewed,
  onOpenProfile,
  animateIn,
}: Props) {
  useHardwareBack(onBack);
  return (
    <PushedScreen onBack={onBack} animateIn={animateIn} testID="section-all-screen">
      <ThemeScope scheme="system">
        <Body
          sectionId={sectionId}
          section={section}
          offline={offline}
          onBack={onBack}
          onCardAction={onCardAction}
          onMarkReviewed={onMarkReviewed}
          onOpenProfile={onOpenProfile}
        />
      </ThemeScope>
    </PushedScreen>
  );
}

function Body({
  sectionId,
  section,
  offline,
  onBack,
  onCardAction,
  onMarkReviewed,
  onOpenProfile,
}: Omit<Props, "animateIn">) {
  const styles = useStyles();
  const empty = EMPTY_COPY[sectionId];
  const head = (
    <Mast
      plain
      title={sectionAllTitle(sectionId, section)}
      leading={<HeaderBack onPress={onBack} label="Home" />}
    />
  );
  const swipeable = sectionId === "missed" || sectionId === "off";
  return (
    <SafeArea style={styles.safe}>
      {section && section.cards.length > 0 ? (
        <FlatList
          data={section.cards}
          keyExtractor={(card) => card.key}
          contentContainerStyle={styles.content}
          ListHeaderComponent={head}
          showsVerticalScrollIndicator={false}
          ListFooterComponent={
            <Text style={styles.end}>That’s everything in {SHORT_TITLE[sectionId]}</Text>
          }
          renderItem={({ item, index }) => (
            <NeedsYouRowShell
              card={item}
              offline={offline}
              swipeable={swipeable}
              onMarkReviewed={onMarkReviewed}
              first={index === 0}
              last={index === section.cards.length - 1}
            >
              <NeedsYouRow
                card={item}
                offline={offline}
                dim={sectionId === "reviewed"}
                onAction={() => onCardAction(item)}
                onOpenProfile={onOpenProfile}
              />
            </NeedsYouRowShell>
          )}
        />
      ) : (
        <View style={styles.content} testID="section-all-empty">
          {head}
          <StateHero icon="check" tone="good" title={empty.title} body={empty.body} style={styles.empty}>
            <Button label="Back to Home" variant="tint" onPress={onBack} style={styles.emptyBtn} />
          </StateHero>
        </View>
      )}
    </SafeArea>
  );
}

const useStyles = createThemedStyles((t) => ({
  safe: { flex: 1, backgroundColor: t.colors.bg },
  content: { paddingBottom: spacing.xxxl, paddingHorizontal: t.layout.gutter, paddingTop: 16 },
  end: {
    color: t.colors.ink3,
    fontSize: 13,
    paddingTop: spacing.md,
    textAlign: "center",
  },
  empty: { marginTop: 72, paddingHorizontal: 16 },
  emptyBtn: { alignSelf: "center", marginTop: 20, minWidth: 160 },
}));
