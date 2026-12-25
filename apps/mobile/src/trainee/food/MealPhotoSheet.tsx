import { View } from "react-native";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { Glyph } from "../../components/Glyph";
import { ListRow } from "../../components/ListRow";
import { Text } from "../../components/Text";
import { createThemedStyles } from "../../providers/ThemeProvider";

type Props = {
  visible: boolean;
  /** The meal's name, e.g. "Evening snack". */
  mealName: string;
  /**
   * The coach's first name, set when the plan asks for a photo of this meal
   * (D-W14-19): the sheet opens after the log and says so. Without it the
   * sheet was opened from the card's Add photo, with no prompt text (TR-07m4).
   */
  coachAsks?: string | null;
  onTakePhoto: () => void;
  onChooseFromGallery: () => void;
  onNotNow: () => void;
};

/**
 * TR-07m: the photo choice. Take photo / Choose from gallery / Not now. Each
 * row is a 44 pt+ target; Not now only closes the sheet (the card keeps its
 * Add photo for 24 hours).
 */
export function MealPhotoSheet({
  visible,
  mealName,
  coachAsks,
  onTakePhoto,
  onChooseFromGallery,
  onNotNow,
}: Props) {
  const styles = useStyles();
  const asked = Boolean(coachAsks);
  return (
    <BottomSheet
      visible={visible}
      title={asked ? `${mealName} logged` : "Add a photo"}
      subtitle={asked ? `${coachAsks} asks for a photo of this meal.` : mealName}
      onDismiss={onNotNow}
    >
      <View testID="meal-photo-sheet">
        <ListRow
          flush
          title="Take photo"
          icon={(color) => <Glyph name="camera" size={18} color={color} />}
          onPress={onTakePhoto}
          testID="meal-photo-take"
        />
        <ListRow
          flush
          divider
          title="Choose from gallery"
          icon={(color) => <Glyph name="photo" size={18} color={color} />}
          onPress={onChooseFromGallery}
          testID="meal-photo-gallery"
        />
        <Button
          label="Not now"
          variant="tint"
          onPress={onNotNow}
          style={styles.notNow}
          testID="meal-photo-not-now"
        />
        {asked ? (
          <Text variant="caption" style={styles.foot}>
            You can add it from the meal for 24 hours.
          </Text>
        ) : null}
      </View>
    </BottomSheet>
  );
}

const useStyles = createThemedStyles(() => ({
  notNow: { marginTop: 12 },
  foot: { marginTop: 10, textAlign: "center" },
}));
