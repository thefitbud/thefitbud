/** Two of the check-in's photos side by side; each side picks from all of them. */
import { useState } from "react";
import { Image, View } from "react-native";
import type { CheckinReviewPhoto } from "@fitbud/contracts";
import { BottomSheet } from "../../components/BottomSheet";
import { IconButton } from "../../components/IconTile";
import { Text } from "../../components/Text";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { photoDate } from "./Photos";

type Props = {
  visible: boolean;
  photos: readonly CheckinReviewPhoto[];
  uris: Record<string, string>;
  onClose: () => void;
};

export function PhotoCompare({ visible, photos, uris, onClose }: Props) {
  const styles = useStyles();
  const [left, setLeft] = useState(0);
  const [right, setRight] = useState<number | null>(null);
  const last = photos.length - 1;
  const sides =
    photos.length > 1
      ? [
          { id: "First", index: Math.min(left, last), pick: setLeft },
          { id: "Second", index: Math.min(right ?? last, last), pick: setRight },
        ]
      : [{ id: "First", index: 0, pick: setLeft }];

  return (
    <BottomSheet
      visible={visible}
      title={photos.length > 1 ? "Compare photos" : "Photo"}
      onDismiss={onClose}
    >
      <View style={styles.pair}>
        {sides.map((side) => {
          const photo = photos[side.index];
          if (!photo) return null;
          return (
            <View key={side.id} style={styles.slot}>
              <View style={styles.frame}>
                {uris[photo.id] ? (
                  <Image
                    accessibilityLabel={`${side.id} photo, ${photoDate(photo)}`}
                    source={{ uri: uris[photo.id] }}
                    style={styles.image}
                    resizeMode="cover"
                  />
                ) : null}
              </View>
              <Text variant="bodyStrong" style={styles.center}>
                {photoDate(photo)}
              </Text>
              {photos.length > 2 ? (
                <View style={styles.picker}>
                  <IconButton
                    icon="back"
                    tone="brand"
                    accessibilityLabel={`${side.id} side, previous photo`}
                    disabled={side.index === 0}
                    onPress={() => side.pick(side.index - 1)}
                  />
                  <Text variant="caption">{`${side.index + 1} of ${photos.length}`}</Text>
                  <IconButton
                    icon="next"
                    tone="brand"
                    accessibilityLabel={`${side.id} side, next photo`}
                    disabled={side.index === last}
                    onPress={() => side.pick(side.index + 1)}
                  />
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
    </BottomSheet>
  );
}

const useStyles = createThemedStyles((t) => ({
  pair: { flexDirection: "row", gap: 10 },
  slot: { flex: 1, gap: 6, minWidth: 0 },
  frame: {
    aspectRatio: 3 / 4,
    backgroundColor: t.colors.fill2,
    borderRadius: t.radii.tile,
    overflow: "hidden",
  },
  image: { height: "100%", width: "100%" },
  center: { textAlign: "center" },
  picker: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
    gap: 2,
  },
}));
