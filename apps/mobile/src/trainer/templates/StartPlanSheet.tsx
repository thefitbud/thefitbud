import { useState } from "react";
import { ApiClientError } from "@fitbud/api-client";
import type { PlanTemplateListItem } from "@fitbud/contracts";
import { useAuth } from "../../auth/AuthProvider";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { LinkButton } from "../../components/LinkButton";
import { SearchField } from "../../components/SearchField";
import { Text } from "../../components/Text";
import { reportError } from "../../lib/reportError";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { LibraryRow, LibraryRows } from "../plan/library";
import type { ClientDraft, PlanEditorTarget } from "../plan/openPlan";
import { usePagedList } from "../usePagedList";
import { NewPlanForm, type NewPlan } from "./NewPlanForm";
import { TemplateContent } from "./TemplateContent";
import { templateParts } from "./templateModel";

type View_ =
  | { kind: "list" }
  | { kind: "template"; template: PlanTemplateListItem }
  | { kind: "blank" };

function isOffline(err: unknown): boolean {
  if (err instanceof TypeError) return true;
  return err instanceof ApiClientError && err.status === 0;
}

/** Starts a client's plan from a template, or from nothing when there is no plan yet. */
export function StartPlanSheet({
  visible,
  client,
  hasPlan,
  draft,
  onDismiss,
  onOpenEditor,
}: {
  visible: boolean;
  client: { relationshipId: string; name: string };
  /** A live plan: a template then becomes its next version. */
  hasPlan: boolean;
  /** An unpublished draft the template would replace. */
  draft: ClientDraft | null;
  onDismiss: () => void;
  onOpenEditor: (target: PlanEditorTarget) => void;
}) {
  const styles = useStyles();
  const { api } = useAuth();
  const first = client.name.split(" ")[0] || client.name;
  const [view, setView] = useState<View_>({ kind: "list" });
  const [query, setQuery] = useState("");
  const [form, setForm] = useState<NewPlan>({ title: "", templateType: "combined" });
  const [open, setOpen] = useState(visible);
  if (open !== visible) {
    setOpen(visible);
    if (visible) {
      setView({ kind: "list" });
      setQuery("");
      setForm({ title: "", templateType: "combined" });
    }
  }
  const q = query.trim();
  const list = usePagedList<PlanTemplateListItem>({
    queryKey: q,
    enabled: visible,
    debounceMs: 300,
    getKey: (item) => item.id,
    isOffline,
    onError: (err) => {
      if (!isOffline(err)) reportError("client-plan.templates", err);
    },
    fetchPage: (cursor) =>
      api.listPlanTemplates({
        limit: 30,
        scope: "all",
        ...(cursor ? { cursor } : {}),
        ...(q ? { q } : {}),
      }),
  });

  function start(target: Extract<PlanEditorTarget, { owner: "client" }>["start"]) {
    onDismiss();
    onOpenEditor({
      owner: "client",
      relationshipId: client.relationshipId,
      displayName: client.name,
      start: target,
    });
  }

  if (view.kind === "template") {
    const { template } = view;
    return (
      <BottomSheet
        visible={visible}
        title={template.title}
        onDismiss={onDismiss}
        footer={
          <>
            <Text variant="caption" style={styles.center}>
              {draft
                ? `This replaces ${first}’s unpublished draft, v${draft.versionNumber}.`
                : "Opens as a draft. Publish when ready."}
            </Text>
            <Button
              label={draft ? "Replace draft" : `Use for ${first}`}
              onPress={() =>
                start({
                  kind: "template",
                  templateId: template.id,
                  ...(draft ? { replaces: draft.recordVersion } : {}),
                })
              }
            />
            <LinkButton
              label="All templates"
              onPress={() => setView({ kind: "list" })}
              style={styles.link}
            />
          </>
        }
      >
        <TemplateContent key={template.id} template={template} />
      </BottomSheet>
    );
  }

  if (view.kind === "blank") {
    const title = form.title.trim();
    return (
      <BottomSheet
        visible={visible}
        title="New plan"
        subtitle={`For ${client.name}`}
        onDismiss={onDismiss}
        footer={
          <>
            <Button
              label="Start plan"
              disabled={!title}
              onPress={() => start({ kind: "blank", title, templateType: form.templateType })}
            />
            <LinkButton
              label="Use a template instead"
              onPress={() => setView({ kind: "list" })}
              style={styles.link}
            />
          </>
        }
      >
        <NewPlanForm value={form} onChange={setForm} />
      </BottomSheet>
    );
  }

  return (
    <BottomSheet
      visible={visible}
      title={hasPlan ? "Start from a template" : "Build a plan"}
      subtitle={`For ${client.name}`}
      onDismiss={onDismiss}
      pinned={
        <SearchField value={query} onChangeText={setQuery} placeholder="Search templates" />
      }
    >
      {!hasPlan && !draft && !q ? (
        <LibraryRow
          icon="plus"
          title="Start from scratch"
          line="Add your own sessions and meals"
          divider={false}
          onPress={() => setView({ kind: "blank" })}
        />
      ) : null}
      <LibraryRows list={list} empty="No templates match.">
        {(item, index) => (
          <LibraryRow
            key={item.id}
            icon={(item.structureSummary?.workoutDays ?? 1) > 0 ? "lift" : "meal"}
            title={item.title}
            line={
              templateParts(item)
                .map((part) => part.text)
                .join(" · ") || "Plan"
            }
            divider={index > 0 || (!hasPlan && !draft && !q)}
            onPress={() => setView({ kind: "template", template: item })}
          />
        )}
      </LibraryRows>
    </BottomSheet>
  );
}

const useStyles = createThemedStyles(() => ({
  center: { textAlign: "center" },
  link: { alignSelf: "center", minHeight: 44 },
}));
