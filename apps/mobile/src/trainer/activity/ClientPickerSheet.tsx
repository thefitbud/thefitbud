import { useEffect, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { formatPersonName } from "@fitbud/core";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { Glyph } from "../../components/Glyph";
import { SearchField } from "../../components/SearchField";
import { Text } from "../../components/Text";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { ClientAvatar } from "../ClientAvatar";

export type ActivityClientOption = {
  relationshipId: string;
  displayName: string;
};

/** Z14-33: the server search, classified by the screen that owns the API. */
export type ClientSearchResult =
  | { kind: "ok"; clients: ActivityClientOption[] }
  | { kind: "offline" }
  | { kind: "error" };

/** How long typing pauses before the picker asks the server. */
export const CLIENT_SEARCH_DEBOUNCE_MS = 250;

type Props = {
  visible: boolean;
  /** Searches every client by name; without it the picker filters `clients`. */
  onSearch?: (query: string) => Promise<ClientSearchResult>;
  clients: ActivityClientOption[];
  selectedId: string | null;
  onSelect: (client: ActivityClientOption | null) => void;
  onDismiss: () => void;
};

/** TM-09d: pick one client to scope the activity feed. */
export function ClientPickerSheet({
  visible,
  clients,
  onSearch,
  selectedId,
  onSelect,
  onDismiss,
}: Props) {
  const styles = useStyles();
  const [query, setQuery] = useState("");
  const [draftId, setDraftId] = useState<string | null>(selectedId);

  const [remote, setRemote] = useState<ActivityClientOption[] | null>(null);
  const [searchNote, setSearchNote] = useState<string | null>(null);
  const trimmed = query.trim();

  // Each opening starts from the client in use, with an empty search.
  useEffect(() => {
    if (!visible) return;
    setDraftId(selectedId);
    setQuery("");
  }, [visible, selectedId]);

  useEffect(() => {
    if (!onSearch || !trimmed) {
      setRemote(null);
      setSearchNote(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void onSearch(trimmed).then((result) => {
        if (cancelled) return;
        if (result.kind === "ok") {
          setRemote(result.clients);
          setSearchNote(null);
        } else {
          // Keep the loaded clients usable (filtered locally) and say why.
          setRemote(null);
          setSearchNote(
            result.kind === "offline"
              ? "You're offline. Showing the clients already loaded."
              : "Couldn't search just now. Try again.",
          );
        }
      });
    }, CLIENT_SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [onSearch, trimmed]);

  const filtered = useMemo(() => {
    const q = trimmed.toLowerCase();
    if (!q) return clients;
    if (remote) return remote;
    return clients.filter((client) =>
      client.displayName.toLowerCase().includes(q),
    );
  }, [clients, remote, trimmed]);

  return (
    <BottomSheet
      visible={visible}
      title="Show activity for"
      onDismiss={onDismiss}
      pinned={
        <>
          <SearchField
            value={query}
            onChangeText={setQuery}
            placeholder="Search clients"
          />
          {searchNote ? (
            <Text
              testID="client-search-note"
              variant="caption"
              style={styles.searchNote}
            >
              {searchNote}
            </Text>
          ) : null}
        </>
      }
      footer={
        <>
          <Button
            label="Done"
            onPress={() => {
              const picked =
                [...clients, ...(remote ?? [])].find(
                  (client) => client.relationshipId === draftId,
                ) ?? null;
              onSelect(picked);
              onDismiss();
            }}
          />
          <Button
            label="Show all clients"
            variant="text"
            onPress={() => {
              onSelect(null);
              onDismiss();
            }}
          />
        </>
      }
    >
      <View>
        {filtered.length === 0 ? (
          <Text variant="body" tone="ink2" style={styles.none}>
            No clients match.
          </Text>
        ) : null}
        {filtered.map((client, index) => (
          <ClientOption
            key={client.relationshipId}
            name={formatPersonName(client.displayName)}
            selected={draftId === client.relationshipId}
            divider={index > 0}
            onPress={() => setDraftId(client.relationshipId)}
          />
        ))}
      </View>
    </BottomSheet>
  );
}

function ClientOption({
  name,
  selected,
  divider,
  onPress,
}: {
  name: string;
  selected: boolean;
  divider: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        divider ? styles.divider : null,
        pressed ? styles.pressed : null,
      ]}
    >
      <ClientAvatar name={name} size={38} />
      <Text variant="bodyStrong" style={styles.name}>
        {name}
      </Text>
      <View style={[styles.mark, selected ? styles.markOn : null]}>
        {selected ? (
          <Glyph name="check" size={15} color={colors.onSolid} />
        ) : null}
      </View>
    </Pressable>
  );
}

const useStyles = createThemedStyles((t) => ({
  searchNote: { marginHorizontal: 2, marginTop: 8 },
  none: { paddingVertical: 14, textAlign: "center" },
  row: {
    alignItems: "center",
    flexDirection: "row",
    gap: 11,
    minHeight: 60,
    paddingVertical: 10,
  },
  divider: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  pressed: { opacity: 0.6 },
  name: { flex: 1 },
  mark: {
    alignItems: "center",
    borderColor: t.colors.inputEdge,
    borderRadius: 13,
    borderWidth: 1.5,
    height: 26,
    justifyContent: "center",
    width: 26,
  },
  markOn: { backgroundColor: t.colors.solid, borderColor: t.colors.solid },
}));
