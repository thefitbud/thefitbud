import { Button } from "../components/Button";
import { Screen } from "../components/Screen";
import { Mast } from "../components/Mast";
import { StateHero } from "../components/StateHero";
import { createThemedStyles } from "../providers/ThemeProvider";

/** A plan tab once coaching has ended: nothing to do here, history is one tap away. */
export function EndedTabPage({
  title,
  onOpenHistory,
}: {
  title: "Workout" | "Diet";
  onOpenHistory: () => void;
}) {
  const styles = useStyles();
  return (
    <Screen v3 chrome="app" title={title} mast={<Mast title={title} />}>
      <StateHero
        icon="clock"
        title="Coaching has ended"
        body={`Your past ${title === "Diet" ? "meals" : "workouts"} stay in Past coaching.`}
        style={styles.hero}
      >
        <Button
          label="View past coaching"
          variant="tint"
          onPress={onOpenHistory}
          style={styles.button}
        />
      </StateHero>
    </Screen>
  );
}

const useStyles = createThemedStyles(() => ({
  hero: { marginTop: 48, paddingHorizontal: 16 },
  button: { alignSelf: "stretch", marginTop: 16 },
}));
