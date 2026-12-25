import { useState } from "react";
import { Image, Pressable, View } from "react-native";
import type { CheckinReviewPhoto } from "@fitbud/contracts";
import { deviceTimeZone, formatCivilDate, formatLocalDate } from "@fitbud/core";
import { Card } from "../../components/Card";
import { SectionTitle } from "../../components/Mast";
import { Text } from "../../components/Text";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { usePhotoUris } from "../usePhotoUris";
import { PhotoCompare } from "./PhotoCompare";

const MAX_THUMBNAILS = 3;

/** This check-in's own uploaded photos; the payload also carries other recent photos. */
export function checkinPhotos(
  photos: readonly CheckinReviewPhoto[],
  checkinId: string,
): CheckinReviewPhoto[] {
  return photos.filter(
    (photo) =>
      photo.status === "ready" &&
      photo.domainEntityType === "checkin" &&
      photo.domainEntityId === checkinId,
  );
}

/** "Fri 16 Oct" in the trainer's zone; "" when the upload time is missing. */
export function photoDate(photo: CheckinReviewPhoto): string {
  const at = new Date(photo.createdAt ?? "");
  if (Number.isNaN(at.getTime())) return "";
  return formatCivilDate(formatLocalDate(at, deviceTimeZone()));
}

export function Photos({
  photos,
  checkinId,
}: {
  photos: readonly CheckinReviewPhoto[];
  checkinId: string;
}) {
  const styles = useStyles();
  const [compareOpen, setCompareOpen] = useState(false);
  const own = checkinPhotos(photos, checkinId)
    .slice()
    .sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? ""));
  const shown = own.slice(0, MAX_THUMBNAILS);
  // Only the thumbnails until the comparison needs the rest.
  const uris = usePhotoUris(
    (compareOpen ? own : shown).map((photo) => photo.id),
    "checkinReview.photo",
  );

  if (own.length === 0) return null;
  return (
    <View>
      <SectionTitle title="Photos" right={String(own.length)} />
      <Card>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Compare photos"
          onPress={() => setCompareOpen(true)}
          style={styles.row}
        >
          {shown.map((photo) => (
            <View key={photo.id} style={styles.item}>
              <View style={styles.tile}>
                {uris[photo.id] ? (
                  <Image
                    accessibilityLabel="Check-in photo"
                    source={{ uri: uris[photo.id] }}
                    style={styles.image}
                    resizeMode="cover"
                  />
                ) : null}
              </View>
              <Text variant="caption" style={styles.caption}>
                {photoDate(photo)}
              </Text>
            </View>
          ))}
        </Pressable>
        {own.length >= 2 ? (
          <Text variant="caption" style={styles.hint}>
            Tap to compare
          </Text>
        ) : null}
      </Card>
      <PhotoCompare
        visible={compareOpen}
        photos={own}
        uris={uris}
        onClose={() => setCompareOpen(false)}
      />
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  row: { flexDirection: "row", gap: 8 },
  item: { flex: 1, gap: 4, maxWidth: "33%" },
  tile: {
    aspectRatio: 3 / 4,
    backgroundColor: t.colors.fill2,
    borderRadius: t.radii.tile,
    overflow: "hidden",
  },
  image: { height: "100%", width: "100%" },
  caption: { textAlign: "center" },
  hint: { marginTop: 8, textAlign: "center" },
}));
