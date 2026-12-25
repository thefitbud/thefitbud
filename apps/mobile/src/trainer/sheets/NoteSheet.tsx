import { useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, Pressable, View } from "react-native";
import type { CreateTrainerNoteRequest } from "@fitbud/contracts";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { Field } from "../../components/Field";
import { Glyph } from "../../components/Glyph";
import { IconButton } from "../../components/IconTile";
import { Text } from "../../components/Text";
import { useHardwareBack } from "../../lib/useHardwareBack";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { DiscardDialog } from "../clientlog/useDiscardGuard";
import { NOTE_MAX_LENGTH, firstNameOf } from "./exceptionSheetContent";

type TrainerNoteVisibility = NonNullable<CreateTrainerNoteRequest["visibility"]>;

export type NoteSaveInput = { body: string; visibility: TrainerNoteVisibility };

type Props = {
  visible: boolean;
  traineeDisplayName: string;
  /** Kept for callers; the TM-04k composer shows no "From …" preview. */
  trainerDisplayName?: string | null;
  acting?: boolean;
  /**
   * False while another screen is pushed above the page that owns this sheet:
   * hardware back then goes to that screen first (D-W14-24, top layer first).
   */
  active?: boolean;
  /** Static, curated error text shown inside the sheet. */
  errorMessage?: string | null;
  onDismiss: () => void;
  onSave: (input: NoteSaveInput) => void;
};

/** TM-04k2/3: the two choices and the one line that says what each means. */
export function noteVisibilityLabels(first: string): {
  only: string;
  also: string;
} {
  return { only: "Only me", also: first ? `${first} too` : "Them too" };
}

export function noteConsequenceLine(
  visibility: TrainerNoteVisibility,
  first: string,
): string {
  if (visibility === "private") return "Only you can see this note.";
  // No pronoun: the client's gender is free text, so never infer one.
  return first
    ? `${first} sees it on Today and gets one notification.`
    : "They see it on Today and get one notification.";
}

/**
 * TM-04k (Z14-24): one note composer for every Add note: a title with Close, a
 * two-option control, "Only me" (default, `visibility` private)
 * or "{first} too" (client), then Save; Close, swipe down, tapping outside and Android
 * back all ask "Discard this note?" only when something was typed.
 */
export function NoteSheet({
  visible,
  traineeDisplayName,
  acting = false,
  active = true,
  errorMessage,
  onDismiss,
  onSave,
}: Props) {
  const styles = useStyles();
  const [body, setBody] = useState("");
  const [shared, setShared] = useState(false);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    if (visible) {
      setBody("");
      setShared(false);
      setAsking(false);
    }
  }, [visible]);

  const first = firstNameOf(traineeDisplayName);
  const trimmed = body.trim();
  const canSave = Boolean(trimmed) && !acting;
  const visibility: TrainerNoteVisibility = shared ? "client" : "private";
  const labels = noteVisibilityLabels(first);

  // Every way out of the sheet comes here.
  const requestClose = () => {
    if (acting) return;
    if (trimmed) setAsking(true);
    else onDismiss();
  };
  // Android back answers for the visible sheet, so a press never skips it and
  // closes the page underneath. Asking "Discard?" is answered first.
  useHardwareBack(() => {
    if (asking) {
      setAsking(false);
      return true;
    }
    requestClose();
    return true;
  }, visible && active);
  const closeRef = useRef(requestClose);
  closeRef.current = requestClose;

  // Swipe down on the header closes it (the BottomSheet has no drag of its own).
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) =>
          g.dy > 10 && Math.abs(g.dy) > Math.abs(g.dx) * 1.5,
        onPanResponderRelease: (_e, g) => {
          if (g.dy > 60 || g.vy > 0.6) closeRef.current();
        },
      }),
    [],
  );

  return (
    <BottomSheet
      visible={visible}
      headerless
      onDismiss={requestClose}
      footer={
        <>
          {errorMessage ? (
            <Text variant="subhead" tone="crit" accessibilityRole="alert">
              {errorMessage}
            </Text>
          ) : null}
          <Button
            label="Save note"
            accessibilityLabel="Save"
            disabled={!canSave && !acting}
            loading={acting}
            onPress={() => onSave({ body: trimmed, visibility })}
            testID="note-save"
          />
        </>
      }
    >
      <View style={styles.header} {...pan.panHandlers}>
        <Text variant="title" accessibilityRole="header" style={styles.title}>
          {first ? `Note for ${first}` : "Note"}
        </Text>
        <IconButton
          icon="close"
          tone="brand"
          accessibilityLabel="Close"
          onPress={requestClose}
        />
      </View>

      <Field
        accessibilityLabel="Note"
        placeholder={first ? `Write a note for ${first}` : "Write a note"}
        multiline
        autoFocus
        value={body}
        onChangeText={setBody}
        maxLength={NOTE_MAX_LENGTH}
      />

      <View style={styles.who}>
        <Text style={styles.label} accessibilityRole="header">
          Who can see it
        </Text>
        <View accessibilityRole="radiogroup" style={styles.seg}>
          <VisibilityOption
            label={labels.only}
            icon="lock"
            selected={!shared}
            onPress={() => setShared(false)}
            testID="note-vis-private"
          />
          <VisibilityOption
            label={labels.also}
            icon="people"
            selected={shared}
            onPress={() => setShared(true)}
            testID="note-vis-client"
          />
        </View>
        <Text variant="caption" testID="note-consequence">
          {noteConsequenceLine(visibility, first)}
        </Text>
      </View>

      <DiscardDialog
        title="Discard this note?"
        body={first ? `Your note for ${first} won’t be saved.` : "Your note won’t be saved."}
        keepLabel="Keep writing"
        visible={asking}
        onKeep={() => setAsking(false)}
        onDiscard={() => {
          setAsking(false);
          setBody("");
          onDismiss();
        }}
      />
    </BottomSheet>
  );
}

function VisibilityOption({
  label,
  icon,
  selected,
  onPress,
  testID,
}: {
  label: string;
  icon: "lock" | "people";
  selected: boolean;
  onPress: () => void;
  testID: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={[styles.segment, selected ? styles.segmentOn : null]}
      testID={testID}
    >
      <Glyph
        name={icon}
        size={16}
        color={selected ? colors.brandInk : colors.ink3}
      />
      <Text style={styles.segText} tone={selected ? "brandInk" : "ink3"}>
        {label}
      </Text>
    </Pressable>
  );
}

const useStyles = createThemedStyles((t) => ({
  header: { alignItems: "center", flexDirection: "row", gap: 10, marginRight: -3 },
  title: { flex: 1 },
  who: { gap: 7 },
  label: { color: t.colors.ink2, fontSize: 13, fontWeight: "600", lineHeight: 18 },
  seg: {
    backgroundColor: t.colors.fill2,
    borderRadius: t.radii.segment,
    flexDirection: "row",
    gap: 2,
    padding: 4,
  },
  segment: {
    alignItems: "center",
    borderRadius: t.radii.segment - 3,
    flex: 1,
    flexDirection: "row",
    gap: 7,
    justifyContent: "center",
    minHeight: 44,
  },
  segmentOn: {
    backgroundColor: t.scheme === "dark" ? t.colors.brandTint2 : t.colors.card,
  },
  segText: { fontSize: 13, fontWeight: "600", lineHeight: 18 },
}));
