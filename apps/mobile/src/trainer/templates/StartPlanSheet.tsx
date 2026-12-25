import { useEffect, useRef, useState } from "react";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import type { PlanTemplateListItem } from "@fitbud/contracts";
import { useAuth } from "../../auth/AuthProvider";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { ErrorBanner } from "../../components/ErrorBanner";
import { LinkButton } from "../../components/LinkButton";
import { SearchField } from "../../components/SearchField";
import { Text } from "../../components/Text";
import { reportError } from "../../lib/reportError";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { LibraryRow, LibraryRows } from "../plan/library";
import { findClientDraft, type ClientDraft, type PlanEditorTarget } from "../plan/openPlan";
import { usePagedList } from "../usePagedList";
import { NewPlanForm, type NewPlan } from "./NewPlanForm";
import { TemplateContent } from "./TemplateContent";
import { templateHalf, templateParts } from "./templateModel";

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
  draft: known,
  onDismiss,
  onOpenEditor,
}: {
  visible: boolean;
  client: { relationshipId: string; name: string };
  /** A live plan: a template then becomes its next version. */
  hasPlan: boolean;
  /** The unpublished draft a template would replace, as far as the page knows. */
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
  const [found, setFound] = useState<ClientDraft | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const draft = known ?? found;
  /** The latest draft check; going back or closing makes its answer stale. */
  const check = useRef(0);
  useEffect(() => () => void (check.current += 1), []);
  const [open, setOpen] = useState(visible);
  if (open !== visible) {
    setOpen(visible);
    check.current += 1;
    setChecking(false);
    if (visible) {
      setView({ kind: "list" });
      setQuery("");
      setForm({ title: "", templateType: "combined" });
      setFound(null);
      setError(null);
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

  async function pickTemplate(templateId: string) {
    if (draft) {
      start({ kind: "template", templateId, replaces: draft.recordVersion });
      return;
    }
    const mine = (check.current += 1);
    setChecking(true);
    setError(null);
    try {
      // The page may not know of a draft yet: the coach is asked before it is replaced.
      const waiting = await findClientDraft(api, client.relationshipId);
      if (mine !== check.current) return;
      if (waiting) setFound(waiting);
      else start({ kind: "template", templateId });
    } catch (err) {
      reportError("client-plan.draft", err);
      if (mine !== check.current) return;
      setError(userFacingMessage(err, { fallback: "Couldn't open this client's plan. Try again." }));
    } finally {
      if (mine === check.current) setChecking(false);
    }
  }

  if (view.kind === "template") {
    const { template } = view;
    const half = templateHalf(template);
    return (
      <BottomSheet
        visible={visible}
        title={template.title}
        onDismiss={onDismiss}
        footer={
          <>
            {error ? (
              <ErrorBanner message={error} />
            ) : (
              <Text variant="caption" style={styles.center} accessibilityLiveRegion="polite">
                {draft
                  ? half
                    ? `This replaces the ${half.replaces} in ${first}’s unpublished draft, v${draft.versionNumber}. The ${half.keeps} stay as they are.`
                    : `This replaces ${first}’s unpublished draft, v${draft.versionNumber}.`
                  : half && hasPlan
                    ? `Opens as a draft with new ${half.replaces}. The ${half.keeps} stay as they are.`
                    : "Opens as a draft. Publish when ready."}
              </Text>
            )}
            <Button
              label={draft ? `Replace ${half?.replaces ?? "draft"}` : `Use for ${first}`}
              loading={checking}
              onPress={() => void pickTemplate(template.id)}
            />
            <LinkButton
              label="All templates"
              onPress={() => {
                check.current += 1;
                setChecking(false);
                setError(null);
                setView({ kind: "list" });
              }}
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
