import { useCallback, type ReactNode } from "react";
import { View } from "react-native";
import { ApiClientError } from "@fitbud/api-client";
import type { TrainerNote } from "@fitbud/contracts";
import { formatPersonName } from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { ListScreen, PagedListFooter } from "../../components/ListScreen";
import { TilePart } from "../../components/TilePart";
import { StateHero } from "../../components/StateHero";
import { reportError } from "../../lib/reportError";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { usePagedList } from "../usePagedList";
import { NoteRow } from "./NoteRow";
import { Bone } from "../../motion/Bone";

/** D-W14-26: 30 per page. */
export const NOTES_PAGE_SIZE = 30;

type Props = {
  relationshipId: string;
  displayName: string;
  /** The client's name and sections, scrolling with the notes. */
  header: ReactNode;
  /** Changes when a note was added, so the list starts again. */
  refreshKey: number;
};

function isOfflineError(err: unknown): boolean {
  if (err instanceof TypeError) return true;
  return err instanceof ApiClientError && err.status === 0;
}

/**
 * TM-03k: every coach note for one client, newest first, 30 per page by
 * cursor (Z14-20), with who can see each one. Read-only: adding a note is the
 * "+ Note" button in the client header.
 */
export function NotesScreen({ relationshipId, displayName, header, refreshKey }: Props) {
  const styles = useStyles();
  const { api } = useAuth();
  const first = formatPersonName(displayName).split(" ")[0] ?? "";

  const fetchPage = useCallback(
    async (cursor: string | null) => {
      const page = await api.listTrainerNotes(relationshipId, {
        limit: NOTES_PAGE_SIZE,
        ...(cursor ? { cursor } : {}),
      });
      return { items: page.items, nextCursor: page.nextCursor ?? null };
    },
    [api, relationshipId],
  );

  const paged = usePagedList<TrainerNote>({
    queryKey: `${relationshipId}:${refreshKey}`,
    fetchPage,
    getKey: (note) => note.id,
    isOffline: isOfflineError,
    onError: (err) => {
      if (!isOfflineError(err)) reportError("client-notes.load", err);
    },
  });

  const empty = paged.loading ? (
    <View testID="notes-loading" style={styles.skelWrap}>
      {[0, 1, 2].map((i) => (
        <Bone key={i} style={styles.skel} />
      ))}
    </View>
  ) : paged.error && paged.items.length === 0 ? (
    <StateHero
      icon="cloudAlert"
      title={paged.error === "offline" ? "You're offline" : "Couldn't load the notes"}
      body="Pull down to try again."
      style={styles.state}
    />
  ) : paged.items.length === 0 ? (
    <StateHero
      icon="note"
      title="No notes yet."
      body={first ? `Notes you write about ${first} show here.` : undefined}
      style={styles.state}
    />
  ) : null;

  return (
    <ListScreen<TrainerNote>
      v3
      title="Notes"
      testID="client-notes"
      data={paged.items}
      keyExtractor={(note) => note.id}
      header={header}
      empty={empty}
      listFooter={
        <PagedListFooter
          loadingMore={paged.loadingMore}
          failure={paged.moreError}
          onRetry={paged.retryMore}
        />
      }
      refreshing={paged.refreshing}
      onRefresh={paged.refresh}
      onEndReached={paged.loadMore}
      renderItem={({ item, index }) => (
        <TilePart
          first={index === 0}
          last={index === paged.items.length - 1}
        >
          <NoteRow note={item} first={first} divider={index > 0} />
        </TilePart>
      )}
    />
  );
}

const useStyles = createThemedStyles((t) => ({
  state: { paddingTop: 52 },
  skelWrap: { gap: 10 },
  skel: { backgroundColor: t.colors.skel1, borderRadius: t.radii.card, height: 78 },
}));
