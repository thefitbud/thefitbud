import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import type { ClientDirectoryItem, PlanTemplateListItem } from "@fitbud/contracts";
import { formatPersonName } from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { Glyph } from "../../components/Glyph";
import { LinkButton } from "../../components/LinkButton";
import { SearchField } from "../../components/SearchField";
import { Text } from "../../components/Text";
import { reportError } from "../../lib/reportError";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { ClientAvatar } from "../ClientAvatar";
import { LibraryRows, useLast } from "../plan/library";
import { findClientDraft, type ClientDraft, type PlanEditorTarget } from "../plan/openPlan";
import { usePagedList } from "../usePagedList";
import { TemplateContent } from "./TemplateContent";
import { templateHalf } from "./templateModel";

export type SheetTemplate = Pick<
  PlanTemplateListItem,
  "id" | "title" | "recordVersion" | "templateType" | "structureSummary"
>;
export type TemplateSheetView = "preview" | "clients";

/**
 * One template: what is in it, and which client gets it. Both steps are one
 * sheet, because iOS cannot swap two.
 */
export function TemplateSheet({
  open,
  onDismiss,
  onOpenEditor,
}: {
  open: { template: SheetTemplate; view: TemplateSheetView } | null;
  onDismiss: () => void;
  onOpenEditor: (target: PlanEditorTarget) => void;
}) {
  const shown = useLast(open);
  const [opened, setOpened] = useState(0);
  const [was, setWas] = useState<typeof open>(null);
  if (open !== was) {
    setWas(open);
    if (open) setOpened(opened + 1);
  }
  return shown ? (
    <Sheet
      key={opened}
      visible={open != null}
      template={shown.template}
      start={shown.view}
      onDismiss={onDismiss}
      onOpenEditor={onOpenEditor}
    />
  ) : null;
}

type Picked = { relationshipId: string; name: string; hasPlan: boolean };

function Sheet({
  visible,
  template,
  start,
  onDismiss,
  onOpenEditor,
}: {
  visible: boolean;
  template: SheetTemplate;
  start: TemplateSheetView;
  onDismiss: () => void;
  onOpenEditor: (target: PlanEditorTarget) => void;
}) {
  const styles = useStyles();
  const { api } = useAuth();
  const [view, setView] = useState<TemplateSheetView>(start);
  const [query, setQuery] = useState("");
  const [checking, setChecking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [replacing, setReplacing] = useState<{ client: Picked; draft: ClientDraft } | null>(null);
  const showing = useRef(visible);
  useEffect(() => {
    showing.current = visible;
    return () => {
      showing.current = false;
    };
  }, [visible]);

  function use(client: Picked, draft: ClientDraft | null) {
    onDismiss();
    onOpenEditor({
      owner: "client",
      relationshipId: client.relationshipId,
      displayName: client.name,
      start: {
        kind: "template",
        templateId: template.id,
        ...(draft ? { replaces: draft.recordVersion } : {}),
      },
    });
  }

  async function pick(client: Picked) {
    if (checking) return;
    setChecking(client.relationshipId);
    setError(null);
    try {
      const draft = await findClientDraft(api, client.relationshipId);
      if (!showing.current) return; // Closed while it was looked up.
      // An unpublished draft would be written over: the coach decides first.
      if (draft) setReplacing({ client, draft });
      else use(client, null);
    } catch (err) {
      reportError("templates.client-draft", err);
      setError(userFacingMessage(err, { fallback: "Couldn't open this client's plan. Try again." }));
    } finally {
      setChecking(null);
    }
  }

  const half = templateHalf(template);
  if (replacing) {
    const { client, draft } = replacing;
    const first = client.name.split(" ")[0] || client.name;
    return (
      <BottomSheet
        visible={visible}
        title={half ? `Replace the ${half.replaces} in ${first}’s draft?` : `Replace ${first}’s draft?`}
        onDismiss={onDismiss}
        footer={
          <>
            <Button
              label={`Replace ${half?.replaces ?? "draft"}`}
              onPress={() => use(client, draft)}
            />
            <LinkButton
              label="Choose another client"
              onPress={() => setReplacing(null)}
              style={styles.link}
            />
          </>
        }
      >
        <Text variant="body" tone="ink2">
          {`${client.name} has a draft that isn’t published yet: ${draft.title}, v${draft.versionNumber}. ${
            half
              ? `${template.title} replaces its ${half.replaces}. The ${half.keeps} stay as they are.`
              : `${template.title} takes its place.`
          }${
            client.hasPlan ? ` The plan ${first} follows now stays as it is.` : ""
          }`}
        </Text>
      </BottomSheet>
    );
  }

  return (
    <BottomSheet
      visible={visible}
      title={view === "preview" ? template.title : "Choose client"}
      subtitle={
        view !== "clients"
          ? undefined
          : half
            ? `${template.title} opens as a draft with new ${half.replaces}. A client’s ${half.keeps} stay as they are.`
            : `${template.title} opens as a draft. Publish when ready.`
      }
      onDismiss={onDismiss}
      pinned={
        view === "clients" ? (
          <SearchField value={query} onChangeText={setQuery} placeholder="Search clients" />
        ) : undefined
      }
      footer={
        view === "preview" ? (
          <Button label="Use for client" onPress={() => setView("clients")} />
        ) : error ? (
          <Text variant="subhead" tone="crit" accessibilityRole="alert">
            {error}
          </Text>
        ) : undefined
      }
    >
      {view === "preview" ? (
        <TemplateContent template={template} />
      ) : (
        <Clients
          query={query}
          enabled={visible}
          checking={checking}
          onPick={(client) => void pick(client)}
        />
      )}
    </BottomSheet>
  );
}

function isOffline(err: unknown): boolean {
  if (err instanceof TypeError) return true;
  return err instanceof ApiClientError && err.status === 0;
}

/** Clients a plan can be made for: past their intake, and not ended. */
function Clients({
  query,
  enabled,
  checking,
  onPick,
}: {
  query: string;
  enabled: boolean;
  checking: string | null;
  onPick: (client: Picked) => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { api } = useAuth();
  const q = query.trim();
  const list = usePagedList<ClientDirectoryItem>({
    queryKey: q,
    enabled,
    debounceMs: 300,
    getKey: (item) => item.relationshipId ?? item.traineeDisplayName,
    isOffline,
    onError: (err) => {
      if (!isOffline(err)) reportError("templates.clients", err);
    },
    fetchPage: async (cursor) => {
      const page = await api.listClients({
        limit: 30,
        status: ["coaching_ready", "active"],
        ...(cursor ? { cursor } : {}),
        ...(q ? { q } : {}),
      });
      return {
        items: page.items.filter((item) => item.relationshipId),
        nextCursor: page.nextCursor,
      };
    },
  });
  return (
    <View style={styles.list}>
      <LibraryRows
        list={list}
        empty={q ? "No clients match." : "No clients are ready for a plan yet."}
      >
        {(item, index) => {
          const name = formatPersonName(item.traineeDisplayName);
          const line =
            checking === item.relationshipId
              ? "Opening…"
              : (item.effectivePlan?.title ?? "No plan yet");
          return (
            <Pressable
              key={item.relationshipId}
              accessibilityRole="button"
              accessibilityLabel={`${name}, ${line}`}
              accessibilityState={{ disabled: checking != null }}
              disabled={checking != null}
              onPress={() =>
                onPick({
                  relationshipId: item.relationshipId!,
                  name,
                  hasPlan: item.effectivePlan != null,
                })
              }
              style={({ pressed }) => [
                styles.row,
                index > 0 ? styles.rule : null,
                pressed ? styles.pressed : null,
              ]}
            >
              <ClientAvatar name={name} size={38} />
              <View style={styles.copy}>
                <Text variant="bodyStrong">{name}</Text>
                <Text variant="caption" numberOfLines={1}>
                  {line}
                </Text>
              </View>
              <Glyph name="next" size={18} color={colors.ink3} />
            </Pressable>
          );
        }}
      </LibraryRows>
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  link: { alignSelf: "center", minHeight: 44 },
  list: { minHeight: 320 },
  row: {
    alignItems: "center",
    flexDirection: "row",
    gap: 11,
    minHeight: 62,
    paddingVertical: 10,
  },
  rule: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  pressed: { opacity: 0.6 },
  copy: { flex: 1, gap: 2, minWidth: 0 },
}));
