import { useRef, useState } from "react";
import { View } from "react-native";
import { ApiClientError } from "@fitbud/api-client";
import type {
  ExerciseLibraryItem,
  FoodLibraryItem,
  PlanTemplateListItem,
} from "@fitbud/contracts";
import { useAuth } from "../../auth/AuthProvider";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { ErrorBanner } from "../../components/ErrorBanner";
import { FilterRow } from "../../components/FilterRow";
import { Glyph } from "../../components/Glyph";
import { LinkButton } from "../../components/LinkButton";
import { ListScreen, PagedListFooter } from "../../components/ListScreen";
import { TilePart } from "../../components/TilePart";
import { Mast } from "../../components/Mast";
import { SearchField } from "../../components/SearchField";
import { SegmentedControl } from "../../components/SegmentedControl";
import { StateHero } from "../../components/StateHero";
import { Text } from "../../components/Text";
import { reportError } from "../../lib/reportError";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { cleanFoodLabel } from "../../trainee/mealHelpers";
import { SectionLoading } from "../clientStatus/SectionState";
import { UpdatingLine, useRefreshWhenActive } from "../keptTab";
import {
  exerciseLine,
  foodLine,
  LibraryRow,
  MUSCLE_OPTIONS,
  useExerciseLibrary,
  useFoodLibrary,
  type MuscleFilter,
} from "../plan/library";
import type { PlanEditorTarget } from "../plan/openPlan";
import { usePagedList, type PagedList } from "../usePagedList";
import { ExerciseInfoSheet, FoodInfoSheet } from "./LibraryItemSheets";
import { NewPlanForm, type NewPlan } from "./NewPlanForm";
import { templateOwnerLine, templateParts } from "./templateModel";
import { TemplateSheet, type SheetTemplate, type TemplateSheetView } from "./TemplateSheet";
import { layout } from "../../components/pagePadding";

export type TemplatesSegment = "plans" | "exercises" | "foods";
type Scope = "all" | "mine" | "bases";

const SEGMENTS: Array<{ id: TemplatesSegment; label: string }> = [
  { id: "plans", label: "Plans" },
  { id: "exercises", label: "Exercises" },
  { id: "foods", label: "Foods" },
];
const SCOPES: Array<{ id: Scope; label: string }> = [
  { id: "all", label: "All" },
  { id: "mine", label: "Yours" },
  { id: "bases", label: "From FitBud" },
];

function isOffline(err: unknown): boolean {
  if (err instanceof TypeError) return true;
  return err instanceof ApiClientError && err.status === 0;
}

/** Plans to reuse, and the exercise and food library they are built from. */
export function TemplatesTab({
  active = true,
  returnNonce = 0,
  segment,
  onSegment,
  onOpenEditor,
}: {
  active?: boolean;
  returnNonce?: number;
  segment: TemplatesSegment;
  onSegment: (next: TemplatesSegment) => void;
  onOpenEditor: (target: PlanEditorTarget) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [creating, setCreating] = useState(false);
  const header = (
    <>
      <Mast
        plain
        title="Templates"
        subtitle="Plans and saved items"
        actions={
          <Button
            label="New plan"
            size="sm"
            icon={<Glyph name="plus" size={17} color={colors.onSolid} />}
            onPress={() => setCreating(true)}
          />
        }
      />
      <View style={styles.segment}>
        <SegmentedControl options={SEGMENTS} value={segment} onChange={onSegment} />
      </View>
    </>
  );
  return (
    <>
      {segment === "plans" ? (
        <Plans
          header={header}
          active={active}
          returnNonce={returnNonce}
          onOpenEditor={onOpenEditor}
        />
      ) : segment === "exercises" ? (
        <Exercises header={header} />
      ) : (
        <Foods header={header} />
      )}
      <NewPlanSheet
        visible={creating}
        onDismiss={() => setCreating(false)}
        onCreate={(plan) => {
          setCreating(false);
          onSegment("plans");
          onOpenEditor({ owner: "template", start: { kind: "blank", ...plan } });
        }}
      />
    </>
  );
}

function NewPlanSheet({
  visible,
  onDismiss,
  onCreate,
}: {
  visible: boolean;
  onDismiss: () => void;
  onCreate: (plan: NewPlan) => void;
}) {
  const empty: NewPlan = { title: "", templateType: "combined" };
  const [form, setForm] = useState(empty);
  const [open, setOpen] = useState(visible);
  if (open !== visible) {
    setOpen(visible);
    if (visible) setForm(empty);
  }
  const title = form.title.trim();
  return (
    <BottomSheet
      visible={visible}
      title="New plan"
      subtitle="Saved as a template you can use for any client."
      onDismiss={onDismiss}
      footer={
        <Button
          label="Start plan"
          disabled={!title}
          onPress={() => onCreate({ ...form, title })}
        />
      }
    >
      <NewPlanForm value={form} onChange={setForm} />
    </BottomSheet>
  );
}

function Plans({
  header,
  active,
  returnNonce,
  onOpenEditor,
}: {
  header: React.ReactNode;
  active: boolean;
  returnNonce: number;
  onOpenEditor: (target: PlanEditorTarget) => void;
}) {
  const { api } = useAuth();
  const [scope, setScope] = useState<Scope>("all");
  const [sheet, setSheet] = useState<{
    template: SheetTemplate;
    view: TemplateSheetView;
  } | null>(null);
  const lastLoadedAt = useRef(0);
  const list = usePagedList<PlanTemplateListItem>({
    queryKey: scope,
    getKey: (item) => item.id,
    isOffline,
    onError: (err) => {
      if (!isOffline(err)) reportError("templates.load", err);
    },
    fetchPage: async (cursor) => {
      const page = await api.listPlanTemplates({
        limit: 30,
        scope,
        ...(cursor ? { cursor } : {}),
      });
      if (!cursor) lastLoadedAt.current = Date.now();
      return page;
    },
  });
  useRefreshWhenActive(active, lastLoadedAt, () => list.refreshQuietly(), returnNonce);

  return (
    <>
      <ListScreen
        v3
        title="Templates"
        testID="templates-screen"
        data={list.items}
        keyExtractor={(item) => item.id}
        header={
          <>
            {header}
            <FilterRow options={SCOPES} value={scope} onChange={setScope} />
            <ListNotes list={list} />
          </>
        }
        empty={
          <ListEmpty
            list={list}
            title={scope === "mine" ? "No templates of your own yet" : "No templates"}
            body={
              scope === "mine"
                ? "Start a new plan, or save a client’s plan as a template."
                : undefined
            }
          />
        }
        listFooter={<Footer list={list} />}
        refreshing={list.refreshing}
        onRefresh={list.refresh}
        onEndReached={list.loadMore}
        renderItem={({ item }) => (
          <TemplateCard
            item={item}
            onPreview={() => setSheet({ template: item, view: "preview" })}
            onUse={() => setSheet({ template: item, view: "clients" })}
            onEdit={() =>
              onOpenEditor({
                owner: "template",
                start: {
                  kind: item.ownership === "global" ? "copy" : "edit",
                  templateId: item.id,
                },
              })
            }
          />
        )}
      />
      <TemplateSheet
        open={sheet}
        onDismiss={() => setSheet(null)}
        onOpenEditor={onOpenEditor}
      />
    </>
  );
}

function TemplateCard({
  item,
  onPreview,
  onUse,
  onEdit,
}: {
  item: PlanTemplateListItem;
  onPreview: () => void;
  onUse: () => void;
  onEdit: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  // FitBud's own templates can't be changed: a copy can.
  const edit = item.ownership === "global" ? "Copy" : "Edit";
  return (
    <Card style={styles.card}>
      <View style={styles.cardTop}>
        <Text variant="headline" style={styles.cardTitle}>
          {item.title}
        </Text>
        <LinkButton
          label={edit}
          accessibilityLabel={`${edit} ${item.title}`}
          onPress={onEdit}
        />
      </View>
      <Text variant="caption">{templateOwnerLine(item)}</Text>
      <View style={styles.parts}>
        {templateParts(item).map((part) => (
          <View key={part.icon} style={styles.part}>
            <Glyph name={part.icon} size={17} color={colors.brandInk} />
            <Text variant="subhead" style={styles.partText}>
              {part.text}
            </Text>
          </View>
        ))}
      </View>
      <View style={styles.actions}>
        <Button
          label="Preview"
          accessibilityLabel={`Preview ${item.title}`}
          variant="tint"
          size="sm"
          onPress={onPreview}
          style={styles.action}
        />
        <Button
          label="Use for client"
          accessibilityLabel={`Use ${item.title} for a client`}
          size="sm"
          onPress={onUse}
          style={styles.action}
        />
      </View>
    </Card>
  );
}

function Exercises({ header }: { header: React.ReactNode }) {
  const styles = useStyles();
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState<MuscleFilter>("all");
  const [picked, setPicked] = useState<ExerciseLibraryItem | null>(null);
  const list = useExerciseLibrary(query, muscle);
  return (
    <>
      <ListScreen
        v3
        title="Exercises"
        data={list.items}
        keyExtractor={(item) => item.id}
        header={
          <>
            {header}
            <SearchField value={query} onChangeText={setQuery} placeholder="Search exercises" />
            <View style={styles.filters}>
              <FilterRow options={MUSCLE_OPTIONS} value={muscle} onChange={setMuscle} />
            </View>
            <ListNotes list={list} />
          </>
        }
        empty={<ListEmpty list={list} title="No exercises match" />}
        listFooter={<Footer list={list} />}
        refreshing={list.refreshing}
        onRefresh={list.refresh}
        onEndReached={list.loadMore}
        renderItem={({ item, index }) => (
          <TilePart first={index === 0} last={index === list.items.length - 1} style={styles.row}>
            <LibraryRow
              icon="lift"
              title={item.name}
              line={exerciseLine(item)}
              divider={index > 0}
              onPress={() => setPicked(item)}
            />
          </TilePart>
        )}
      />
      <ExerciseInfoSheet item={picked} onDismiss={() => setPicked(null)} />
    </>
  );
}

function Foods({ header }: { header: React.ReactNode }) {
  const styles = useStyles();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<FoodLibraryItem | null>(null);
  const list = useFoodLibrary(query);
  return (
    <>
      <ListScreen
        v3
        title="Foods"
        data={list.items}
        keyExtractor={(item) => item.id}
        header={
          <>
            {header}
            <SearchField
              value={query}
              onChangeText={setQuery}
              placeholder="Search foods"
              style={styles.search}
            />
            <ListNotes list={list} />
          </>
        }
        empty={<ListEmpty list={list} title="No foods match" />}
        listFooter={<Footer list={list} />}
        refreshing={list.refreshing}
        onRefresh={list.refresh}
        onEndReached={list.loadMore}
        renderItem={({ item, index }) => (
          <TilePart first={index === 0} last={index === list.items.length - 1} style={styles.row}>
            <LibraryRow
              icon="meal"
              title={cleanFoodLabel(item.name)}
              line={foodLine(item) ?? "No serving size yet"}
              divider={index > 0}
              onPress={() => setPicked(item)}
            />
          </TilePart>
        )}
      />
      <FoodInfoSheet item={picked} onDismiss={() => setPicked(null)} />
    </>
  );
}

function ListNotes<T>({ list }: { list: PagedList<T> }) {
  return (
    <>
      {list.error && list.items.length > 0 ? (
        <ErrorBanner
          message={
            list.error === "offline"
              ? "You're offline. Showing what's loaded."
              : "Couldn't refresh. Pull to try again."
          }
        />
      ) : null}
      <UpdatingLine visible={list.updating && !list.refreshing} />
    </>
  );
}

function ListEmpty<T>({
  list,
  title,
  body,
}: {
  list: PagedList<T>;
  title: string;
  body?: string | undefined;
}) {
  const styles = useStyles();
  if (list.items.length > 0) return null;
  if (list.loading) return <SectionLoading label="List" lines={6} />;
  if (list.error) {
    return (
      <StateHero
        icon="cloudAlert"
        title={list.error === "offline" ? "You’re offline" : "Couldn’t load the list"}
        body={
          list.error === "offline"
            ? "Check your connection and try again."
            : "Something went wrong on our side."
        }
        style={styles.state}
      >
        <Button label="Try again" variant="tint" onPress={list.refresh} style={styles.retry} />
      </StateHero>
    );
  }
  return <StateHero icon="search" title={title} body={body} style={styles.state} />;
}

function Footer<T>({ list }: { list: PagedList<T> }) {
  return (
    <PagedListFooter
      loadingMore={list.loadingMore}
      failure={list.moreError}
      onRetry={list.retryMore}
    />
  );
}

const useStyles = createThemedStyles(() => ({
  segment: { marginBottom: 12 },
  search: { marginBottom: 12 },
  filters: { marginTop: 0 },
  row: { paddingHorizontal: layout.tileInset },
  card: { gap: 3, marginBottom: layout.list },
  cardTop: { alignItems: "center", flexDirection: "row", gap: 10 },
  cardTitle: { flex: 1 },
  parts: { gap: 7, marginTop: 9 },
  part: { alignItems: "center", flexDirection: "row", gap: 9 },
  partText: { flex: 1 },
  actions: { flexDirection: "row", gap: layout.pair, marginTop: 13 },
  action: { flex: 1 },
  state: { marginTop: 44 },
  retry: { marginTop: 16, minWidth: 180 },
}));
