import { useState } from "react";
import { Image, Pressable, View } from "react-native";
import type { MediaAsset } from "@fitbud/contracts";
import { formatCivilDate } from "@fitbud/core";
import { BottomSheet } from "../../components/BottomSheet";
import { Card } from "../../components/Card";
import { LinkButton } from "../../components/LinkButton";
import { SectionTitle } from "../../components/Mast";
import { Text } from "../../components/Text";
import { localDateInTimezone } from "../../lib/dates";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { usePhotoUris } from "../usePhotoUris";

const ON_CARD = 3;

/** Body photos the client sent, newest first. Meal photos stay with their meals. */
export function progressPhotos(media: readonly MediaAsset[]): MediaAsset[] {
  return media
    .filter(
      (item) =>
        item.status === "ready" &&
        (item.mediaType === "progress_photo" || item.mediaType === "checkin_photo"),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** The latest photos side by side; all of them, with their dates, in a sheet. */
export function ProgressPhotos({
  media,
  zone,
}: {
  media: readonly MediaAsset[];
  /** The client's time zone. */
  zone: string;
}) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const photos = progressPhotos(media);
  const uris = usePhotoUris(
    (open ? photos : photos.slice(0, ON_CARD)).map((photo) => photo.id),
    "client-progress.photo",
  );
  if (photos.length === 0) return null;
  const taken = (photo: MediaAsset) =>
    formatCivilDate(localDateInTimezone(zone, new Date(photo.createdAt)));
  return (
    <Card>
      <SectionTitle
        first
        title="Progress photos"
        right={
          <LinkButton
            arrow
            label={photos.length > ON_CARD ? `See all ${photos.length}` : "View"}
            accessibilityLabel="See all progress photos"
            onPress={() => setOpen(true)}
          />
        }
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Open progress photos"
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.strip, pressed ? styles.pressed : null]}
      >
        {Array.from({ length: ON_CARD }, (_, index) => photos[index]).map((photo, index) =>
          photo ? (
            <Photo key={photo.id} uri={uris[photo.id]} caption={taken(photo)} />
          ) : (
            <View key={`gap-${index}`} style={styles.cell} />
          ),
        )}
      </Pressable>
      <BottomSheet visible={open} title="Progress photos" onDismiss={() => setOpen(false)}>
        <View style={styles.grid}>
          {photos.map((photo) => (
            <View key={photo.id} style={styles.half}>
              <Photo uri={uris[photo.id]} caption={taken(photo)} />
            </View>
          ))}
        </View>
      </BottomSheet>
    </Card>
  );
}

function Photo({ uri, caption }: { uri: string | undefined; caption: string }) {
  const styles = useStyles();
  return (
    <View style={styles.cell}>
      <View style={styles.tile}>
        {uri ? (
          <Image
            accessibilityLabel={`Photo from ${caption}`}
            source={{ uri }}
            style={styles.image}
            resizeMode="cover"
          />
        ) : null}
      </View>
      <Text variant="caption">{caption}</Text>
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  strip: { flexDirection: "row", gap: 9 },
  pressed: { opacity: 0.7 },
  cell: { flex: 1, gap: 5, minWidth: 0 },
  tile: {
    aspectRatio: 3 / 4,
    backgroundColor: t.colors.fill2,
    borderRadius: 13,
    overflow: "hidden",
  },
  image: { height: "100%", width: "100%" },
  grid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -5 },
  half: { padding: 5, width: "50%" },
}));
