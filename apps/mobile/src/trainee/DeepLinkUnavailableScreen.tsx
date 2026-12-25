import { ThemeScope, createThemedStyles } from "../providers/ThemeProvider";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Glyph } from "../components/Glyph";
import { HeaderBack } from "../components/HeaderBack";
import { ListRow } from "../components/ListRow";
import { Mast, SectionTitle } from "../components/Mast";
import { SafeArea } from "../components/SafeArea";
import { StateHero } from "../components/StateHero";
import { M2ScrollBody } from "../components/m2";

export type UnavailableReplacement = {
  title: string;
  subtitle: string;
  onPress?: () => void;
};

type Props = {
  reason?: string;
  updatedOnLabel?: string;
  replacement?: UnavailableReplacement | null;
  onGoToday?: () => void;
  onBack?: () => void;
  insetTabBar?: boolean;
};

function DeepLinkUnavailableScreenBody({
  reason,
  updatedOnLabel,
  replacement,
  onGoToday,
  onBack,
  insetTabBar = false,
}: Props) {
  const styles = useStyles();
  const goToday = onGoToday ?? onBack ?? (() => undefined);
  const body =
    reason ??
    "It may have been replaced by a plan update, coaching ended, or this isn't your account.";

  const footer = (
    <Button label="Go to Today" onPress={goToday} />
  );

  return (
    <SafeArea style={styles.root}>
      <Mast title="" leading={<HeaderBack onPress={onBack ?? goToday} />} />
      <M2ScrollBody footer={footer} insetTabBar={insetTabBar}>
        <StateHero
          icon="calendar"
          title="This item isn't available anymore"
          body={
            updatedOnLabel
              ? `${body.replace(/\.$/, "")} on ${updatedOnLabel}.`
              : body
          }
          style={styles.hero}
        />

        {replacement ? (
          <>
            <SectionTitle title="Tonight instead" />
            <Card style={styles.listCard}>
              <ListRow
                flush
                icon={(color) => <Glyph name="moon" color={color} size={18} />}
                title={replacement.title}
                subtitle={replacement.subtitle}
                onPress={replacement.onPress}
              />
            </Card>
          </>
        ) : null}
      </M2ScrollBody>
    </SafeArea>
  );
}

const useStyles = createThemedStyles((t) => ({
  root: {
    backgroundColor: t.colors.mast,
    flex: 1,
  },
  hero: { marginBottom: 32, marginTop: 64 },
  listCard: { paddingVertical: 3 },
}));

/** DeepLinkUnavailableScreen in the system theme (Z12-49): its own styles read the scope. */
export function DeepLinkUnavailableScreen(props: Parameters<typeof DeepLinkUnavailableScreenBody>[0]) {
  return (
    <ThemeScope scheme="system">
      <DeepLinkUnavailableScreenBody {...props} />
    </ThemeScope>
  );
}
