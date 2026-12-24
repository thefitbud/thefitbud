import { useState } from "react";
import {
  ActionSheetIOS,
  Image,
  Linking,
  Platform,
  Pressable,
  View,
} from "react-native";
import { Camera, Image as ImageIcon, Trash2, X } from "lucide-react-native";
import { isNetworkFailure, userFacingMessage } from "@fitbud/api-client";
import { touchTargetMin } from "@fitbud/ui-mobile";
import { BottomSheet } from "../../components/BottomSheet";
import { Text } from "../../components/Text";
import { useAuth } from "../../auth/AuthProvider";
import { reportError } from "../../lib/reportError";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import {
  MealPhotoError,
  pickMealPhoto,
  prepareMealPhoto,
  uploadCheckinPhotoFile,
  type MealPhotoSource,
} from "../mealActions";

export type CheckinPhotoState = { uri: string } | null;
export type PhotoProblem = { message: string; settings: boolean };

type Props = {
  slot: string;
  relationshipId: string;
  checkinId: string;
  /** The stored answer: "noted" when a photo is on this tile. */
  value: string;
  /** The picked picture, kept by the screen so it survives step changes. */
  photo: CheckinPhotoState;
  onPhoto: (photo: CheckinPhotoState) => void;
  onChange: (next: string) => void;
  onBlur: () => void;
  /** Reports a message to show under the tiles (null clears it). */
  onProblem: (problem: PhotoProblem | null) => void;
};

/**
 * A check-in Photos tile (D-DPF-12): tap for Take photo / Choose from library /
 * Cancel, then the thumbnail with remove. The stored answer stays "noted".
 * Offline: the upload fails with the friendly offline copy and the tile stays
 * empty; there is no photo queue.
 */
export function CheckinPhotoTile({
  slot,
  relationshipId,
  checkinId,
  value,
  photo,
  onPhoto,
  onChange,
  onBlur,
  onProblem,
}: Props) {
  const { api } = useAuth();
  const theme = useTheme();
  const styles = useStyles();
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const added = value === "noted";

  const remove = () => {
    onProblem(null);
    onPhoto(null);
    onChange("");
    onBlur();
  };

  const run = async (source: MealPhotoSource) => {
    if (busy) return;
    onProblem(null);
    setBusy(true);
    try {
      const picked = await pickMealPhoto(source);
      if (!picked) return;
      const prepared = await prepareMealPhoto(picked);
      await uploadCheckinPhotoFile(
        api,
        relationshipId,
        checkinId,
        prepared.bytes,
      );
      onPhoto({ uri: prepared.uri });
      onChange("noted");
      onBlur();
    } catch (err) {
      if (err instanceof MealPhotoError && err.step === "permission") {
        onProblem({
          message:
            source === "camera"
              ? "FitBud can't use the camera. Allow it in your phone's settings, or choose from your library."
              : "FitBud can't open your photos. Allow it in your phone's settings, or take a photo.",
          settings: true,
        });
      } else {
        reportError("CheckinPhotoTile.add", err);
        onProblem({
          message: isNetworkFailure(err)
            ? "You're offline. Add this photo again when you're back."
            : userFacingMessage(err, {
                fallback: "Couldn't add that photo. Try again.",
              }),
          settings: false,
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const openMenu = () => {
    if (busy) return;
    if (Platform.OS === "ios") {
      const options = added
        ? ["Take photo", "Choose from library", "Remove photo", "Cancel"]
        : ["Take photo", "Choose from library", "Cancel"];
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options,
          cancelButtonIndex: options.length - 1,
          destructiveButtonIndex: added ? 2 : undefined,
        },
        (index) => {
          if (index === 0) void run("camera");
          else if (index === 1) void run("gallery");
          else if (added && index === 2) remove();
        },
      );
      return;
    }
    setMenuOpen(true);
  };

  const choose = (action: () => void) => () => {
    setMenuOpen(false);
    action();
  };

  return (
    <>
      <View style={styles.wrap}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${slot} photo: ${added ? "Added" : "Add photo"}`}
          accessibilityState={{ selected: added, busy }}
          style={[styles.tile, added ? styles.tileDone : styles.tileEmpty]}
          onPress={openMenu}
        >
          {added && photo ? (
            <>
              <Image
                source={{ uri: photo.uri }}
                style={styles.thumb}
                resizeMode="cover"
                accessibilityIgnoresInvertColors
              />
              <View style={styles.thumbLabel}>
                <Text style={styles.label}>{slot}</Text>
              </View>
            </>
          ) : (
            <>
              <Text style={styles.label}>{slot}</Text>
              <Text style={styles.sub}>
                {busy ? "Adding…" : added ? "Photo added" : "Add photo"}
              </Text>
            </>
          )}
        </Pressable>
        {added ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Remove ${slot} photo`}
            onPress={remove}
            style={styles.remove}
          >
            <X size={16} color={theme.colors.ink} strokeWidth={2.5} />
          </Pressable>
        ) : null}
      </View>
      <BottomSheet
        visible={menuOpen}
        headerless
        onDismiss={() => setMenuOpen(false)}
      >
        <View style={styles.menu}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Take photo"
            style={styles.menuRow}
            onPress={choose(() => void run("camera"))}
          >
            <Camera size={20} strokeWidth={1.9} color={theme.colors.brandInk} />
            <Text variant="body">Take photo</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Choose from library"
            style={styles.menuRow}
            onPress={choose(() => void run("gallery"))}
          >
            <ImageIcon
              size={20}
              strokeWidth={1.9}
              color={theme.colors.brandInk}
            />
            <Text variant="body">Choose from library</Text>
          </Pressable>
          {added ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Remove photo"
              style={styles.menuRow}
              onPress={choose(remove)}
            >
              <Trash2
                size={20}
                strokeWidth={1.9}
                color={theme.colors.brandInk}
              />
              <Text variant="body">Remove photo</Text>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cancel"
            style={styles.menuRow}
            onPress={() => setMenuOpen(false)}
          >
            <Text variant="bodyStrong">Cancel</Text>
          </Pressable>
        </View>
      </BottomSheet>
    </>
  );
}

/** Friendly message under the tiles, with Open Settings for a denied permission. */
export function CheckinPhotoProblem({ problem }: { problem: PhotoProblem }) {
  const styles = useStyles();
  return (
    <View style={styles.problem} accessibilityLiveRegion="polite">
      <Text variant="subhead">{problem.message}</Text>
      {problem.settings ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open Settings"
          style={styles.settings}
          onPress={() => void Linking.openSettings()}
        >
          <Text variant="bodyStrong">Open Settings</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  wrap: { flex: 1 },
  tile: {
    alignItems: "center",
    borderRadius: t.radii.card,
    gap: 6,
    height: 128,
    justifyContent: "center",
    overflow: "hidden",
  },
  tileDone: { backgroundColor: t.colors.brandTint2 },
  tileEmpty: {
    backgroundColor: t.colors.card,
    borderColor: t.colors.line2,
    borderStyle: "dashed",
    borderWidth: 1.5,
  },
  thumb: { height: "100%", width: "100%" },
  thumbLabel: {
    backgroundColor: t.colors.card,
    borderRadius: 10,
    bottom: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
    position: "absolute",
  },
  label: { color: t.colors.ink, fontSize: 13, fontWeight: "600" },
  sub: { color: t.colors.ink3, fontSize: 12, fontWeight: "500" },
  remove: {
    alignItems: "center",
    backgroundColor: t.colors.card,
    borderRadius: touchTargetMin / 2,
    height: touchTargetMin,
    justifyContent: "center",
    position: "absolute",
    right: -6,
    top: -6,
    width: touchTargetMin,
  },
  menu: { gap: 4 },
  menuRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 14,
  },
  problem: { gap: 8, marginTop: 12 },
  settings: {
    alignSelf: "flex-start",
    justifyContent: "center",
    minHeight: touchTargetMin,
  },
}));
