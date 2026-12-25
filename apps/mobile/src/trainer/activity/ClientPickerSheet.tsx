import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { formatPersonName } from "@fitbud/core";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { ChoiceRow } from "../../components/ChoiceRow";
import { SearchField } from "../../components/SearchField";
import { Text } from "../../components/Text";
import { createThemedStyles } from "../../providers/ThemeProvider";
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
          <ChoiceRow
            key={client.relationshipId}
            label={formatPersonName(client.displayName)}
            lead={
              <ClientAvatar name={formatPersonName(client.displayName)} size={38} />
            }
            selected={draftId === client.relationshipId}
            divider={index > 0}
            onPress={() => setDraftId(client.relationshipId)}
          />
        ))}
      </View>
    </BottomSheet>
  );
}

const useStyles = createThemedStyles(() => ({
  searchNote: { marginHorizontal: 2, marginTop: 8 },
  none: { paddingVertical: 14, textAlign: "center" },
}));
