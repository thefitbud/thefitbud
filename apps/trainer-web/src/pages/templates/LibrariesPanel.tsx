import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { ChevronRight, Plus } from "lucide-react";
import type { ExerciseLibraryItem, FoodLibraryItem } from "@fitbud/contracts";
import { NUTRIENT_SCALE } from "@fitbud/contracts";
import { labelFor } from "@fitbud/core";
import { ExerciseDialog } from "../../components/library/ExerciseDialog";
import { FoodDialog } from "../../components/library/FoodDialog";
import { FoodPanel } from "../../components/library/FoodPanel";
import {
  EQUIPMENT,
  MUSCLES,
  equipmentLabel,
  muscleLabel,
} from "../../components/library/exerciseOptions";
import { foodFacts, foodServingKcal, macrosText } from "../../components/library/foodFacts";
import { Button, ConfirmDialog, Tabs, Toast } from "../../components/ui";
import { LibraryThumb, rememberExerciseThumbnails } from "../../components/ui/LibraryThumb";
import {
  EmptyState,
  ErrorState,
  LoadingBlock,
} from "../../components/StatePanels";
import { useOnline } from "../../hooks/useOnline";
import { apiClient } from "../../lib/api";
import { LibrarySearch } from "./LibrarySearch";
import { FilterChipSelect } from "./TemplateScopeToolbar";
import { errorText } from "./shared";
import { useCursorPage, useDebounced } from "./useCursorPage";
import "./LibrariesPanel.css";

const PAGE_SIZE = 25;

type SourceFilter = "all" | "global" | "mine";

const SOURCE_OPTIONS: Array<{ value: SourceFilter; label: string }> = [
  { value: "all", label: "Any" },
  { value: "global", label: "FitBud" },
  { value: "mine", label: "You" },
];

function foodCategory(item: FoodLibraryItem): string {
  if (item.classification) {
    return labelFor("food_classification", item.classification);
  }
  return "Uncategorised";
}

function exerciseMuscle(item: ExerciseLibraryItem): string {
  if (item.primaryMuscles.length === 0) return "—";
  return item.primaryMuscles.map(muscleLabel).join(", ");
}

function exerciseEquipment(item: ExerciseLibraryItem): string {
  if (item.equipment.length === 0) return "—";
  return item.equipment.map(equipmentLabel).join(", ");
}

function matchesSource(
  ownership: "global" | "trainer",
  source: SourceFilter,
): boolean {
  if (source === "all") return true;
  if (source === "global") return ownership === "global";
  return ownership === "trainer";
}

function SourceFilterControl({
  value,
  onChange,
}: {
  value: SourceFilter;
  onChange: (value: SourceFilter) => void;
}) {
  return (
    <FilterChipSelect
      label="Source"
      value={value}
      defaultValue="all"
      options={SOURCE_OPTIONS}
      onChange={(next) => onChange(next as SourceFilter)}
    />
  );
}

function SourceChip({ ownership }: { ownership: "global" | "trainer" }) {
  return (
    <span
      className={
        ownership === "trainer"
          ? "ui-pill ui-p-coach libraries-source-chip is-mine"
          : "ui-pill ui-p-neutral libraries-source-chip"
      }
    >
      {ownership === "trainer" ? "You" : "FitBud"}
    </span>
  );
}

/**
 * What was just added stays on top of the list, marked, until the list is searched or filtered:
 * the list is alphabetical and long, so it would not be on the page otherwise.
 */
function useAdded<T extends { id: string }>(page: { items: T[] }, listKey: string) {
  const [added, setAdded] = useState<T | null>(null);
  useEffect(() => setAdded(null), [listKey]);
  const items = useMemo(
    () => (added ? [added, ...page.items.filter((item) => item.id !== added.id)] : page.items),
    [added, page.items],
  );
  return { items, addedId: added?.id ?? null, setAdded };
}

/** Brings the row that was just added into view. */
function showRow(row: HTMLTableRowElement | null) {
  if (!row) return;
  const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  row.scrollIntoView?.({ block: "center", behavior: still ? "auto" : "smooth" });
}

export function LibrariesPanel() {
  const { segment } = useParams();
  const initial =
    segment === "foods" ? "foods" : ("exercises" as "exercises" | "foods");
  const [tab, setTab] = useState<"exercises" | "foods">(initial);

  useEffect(() => {
    setTab(segment === "foods" ? "foods" : "exercises");
  }, [segment]);

  return (
    <div className="templates-tab-panel libraries-v3" data-testid="screen-TW-26">
      {tab === "exercises" ? (
        <ExerciseLibrary onTab={setTab} />
      ) : (
        <FoodLibrary onTab={setTab} />
      )}
    </div>
  );
}

function LibrariesChrome({
  tab,
  onTab,
  addLabel,
  onAdd,
  children,
}: {
  tab: "exercises" | "foods";
  onTab: (tab: "exercises" | "foods") => void;
  addLabel: string;
  onAdd: () => void;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <>
      <header className="libraries-header">
        <div className="page-header">
          <h1>Library</h1>
          <p className="lede">Foods and exercises you can add to any plan</p>
        </div>
        <Button onClick={onAdd}>
          <Plus className="ui-i" strokeWidth={2} aria-hidden="true" />
          {addLabel}
        </Button>
      </header>
      <Tabs
        aria-label="Library type"
        value={tab}
        items={[
          { id: "foods", label: "Foods" },
          { id: "exercises", label: "Exercises" },
        ]}
        onChange={(id) => {
          const next = id === "foods" ? "foods" : "exercises";
          onTab(next);
          navigate(`/templates/libraries/${next}`);
        }}
      />
      {children}
    </>
  );
}

function ExerciseLibrary({
  onTab,
}: {
  onTab: (tab: "exercises" | "foods") => void;
}) {
  const online = useOnline();
  const [q, setQ] = useState("");
  const [source, setSource] = useState<SourceFilter>("all");
  const [equipment, setEquipment] = useState("");
  const [muscle, setMuscle] = useState("");
  const nameQuery = useDebounced(q);
  const page = useCursorPage(
    JSON.stringify({
      q: nameQuery.trim(),
      muscle,
      equipment,
    }),
    (cursor) =>
      apiClient.listExerciseLibrary({
        cursor,
        limit: PAGE_SIZE,
        q: nameQuery.trim() || undefined,
        muscleGroup: muscle || undefined,
        equipment: equipment || undefined,
      }),
  );
  const navigate = useNavigate();
  const location = useLocation();
  /** The name to start a new exercise with; null while the dialog is closed. */
  const [newName, setNewName] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const { items: listed, addedId, setAdded } = useAdded(page, `${nameQuery}|${muscle}|${equipment}`);

  useEffect(() => {
    rememberExerciseThumbnails(page.items);
  }, [page.items]);

  // Archive on the exercise page returns here with its message.
  useEffect(() => {
    const notice = (location.state as { notice?: unknown } | null)?.notice;
    if (typeof notice === "string") {
      setToast(notice);
      navigate(location.pathname + location.search, { replace: true, state: null });
    }
  }, []);

  const items = useMemo(
    () => listed.filter((item) => matchesSource(item.ownership, source)),
    [listed, source],
  );
  const emptySearch =
    Boolean(nameQuery.trim() || muscle || equipment || source !== "all") &&
    items.length === 0 &&
    !page.loading;

  function added(item: ExerciseLibraryItem) {
    setNewName(null);
    if (source === "global") setSource("all");
    setAdded(item);
    setToast(`Added ${item.name}`);
    page.reload();
  }

  return (
    <div className="library-panel">
      <LibrariesChrome
        tab="exercises"
        onTab={onTab}
        addLabel="New exercise"
        onAdd={() => setNewName("")}
      >
        {!online ? (
          <ErrorState
            kind="network"
            screenId="TW-26"
            title="You're offline"
            message="Reconnect to browse the library."
          />
        ) : null}
        <div className="libraries-toolbar">
          <LibrarySearch
            value={q}
            onChange={setQ}
            label="Search exercises"
            placeholder="Search exercises"
          />
          <FilterChipSelect
            label="Muscle"
            value={muscle || "all"}
            defaultValue="all"
            options={[
              { value: "all", label: "Any" },
              ...MUSCLES.map((value) => ({ value, label: muscleLabel(value) })),
            ]}
            onChange={(next) => setMuscle(next === "all" ? "" : next)}
          />
          <FilterChipSelect
            label="Equipment"
            value={equipment || "all"}
            defaultValue="all"
            options={[
              { value: "all", label: "Any" },
              ...EQUIPMENT.map((value) => ({ value, label: equipmentLabel(value) })),
            ]}
            onChange={(next) => setEquipment(next === "all" ? "" : next)}
          />
          <SourceFilterControl value={source} onChange={setSource} />
        </div>

        {page.error ? (
          <ErrorState
            message={page.error}
            onRetry={page.reload}
            screenId="TW-26"
          />
        ) : null}
        {page.loading && page.items.length === 0 ? (
          <LoadingBlock label="Loading exercises…" />
        ) : null}

        {!page.loading && emptySearch ? (
          <EmptyState
            title={
              nameQuery.trim()
                ? `No exercises match '${nameQuery.trim()}'. Create it?`
                : "No exercises match these filters."
            }
            action={
              nameQuery.trim() ? (
                <Button onClick={() => setNewName(nameQuery.trim())}>
                  Create exercise
                </Button>
              ) : undefined
            }
          />
        ) : null}

        {items.length > 0 ? (
          <div className="libraries-table-wrap" tabIndex={0}>
            <table className="ui-table libraries-table">
              <thead>
                <tr>
                  <th scope="col">Exercise</th>
                  <th scope="col">Muscle</th>
                  <th scope="col">Equipment</th>
                  <th scope="col">Source</th>
                  <th scope="col" className="libraries-col-go">
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr
                    key={item.id}
                    ref={item.id === addedId ? showRow : undefined}
                    className={item.id === addedId ? "is-new" : undefined}
                    tabIndex={0}
                    onClick={() => navigate(`/library/exercises/${item.id}`)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        navigate(`/library/exercises/${item.id}`);
                      }
                    }}
                  >
                    <td data-label="Exercise">
                      <div className="ui-cell-main">
                        <LibraryThumb name={item.name} thumbnailUrl={item.thumbnailUrl ?? null} />
                        <div className="ui-t">
                          <b className="libraries-name">{item.name}</b>
                          <span className="libraries-sub">
                            {item.difficulty
                              ? labelFor("exercise_difficulty", item.difficulty)
                              : "Exercise"}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td data-label="Muscle">{exerciseMuscle(item)}</td>
                    <td data-label="Equipment">{exerciseEquipment(item)}</td>
                    <td data-label="Source">
                      <SourceChip ownership={item.ownership} />
                    </td>
                    <td aria-hidden="true" className="libraries-col-go">
                      <ChevronRight size={18} strokeWidth={1.75} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {page.nextCursor ? (
          <Button
            variant="secondary"
            className="libraries-more"
            disabled={page.loadingMore}
            onClick={page.loadMore}
          >
            {page.loadingMore ? "Loading…" : "Load more"}
          </Button>
        ) : null}

        <section className="libraries-logged-card" aria-label="Logged by clients">
          <div className="libraries-logged-head">
            <h2>Logged by clients, not in library</h2>
            <p>Free-text entries from client logs</p>
          </div>
          <p className="libraries-logged-empty">
            Client free-text exercises stay on their workout logs. There is no
            library feed for them yet — open a client workspace to review
            unusual entries.
          </p>
        </section>
      </LibrariesChrome>

      {newName !== null ? (
        <ExerciseDialog
          initialName={newName}
          onClose={() => setNewName(null)}
          onSaved={added}
        />
      ) : null}
      {toast ? <Toast message={toast} onDismiss={() => setToast(null)} /> : null}
    </div>
  );
}

function FoodLibrary({
  onTab,
}: {
  onTab: (tab: "exercises" | "foods") => void;
}) {
  const online = useOnline();
  const [q, setQ] = useState("");
  const [source, setSource] = useState<SourceFilter>("all");
  const nameQuery = useDebounced(q);
  const page = useCursorPage(`foods-${nameQuery}`, (cursor) =>
    apiClient.listFoodLibrary({
      cursor,
      limit: PAGE_SIZE,
      q: nameQuery.trim() || undefined,
    }),
  );
  const [detail, setDetail] = useState<FoodLibraryItem | null>(null);
  /** The food in the dialog: one of the trainer's own, or a new one. */
  const [form, setForm] = useState<FoodLibraryItem | "new" | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<FoodLibraryItem | null>(null);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [acting, setActing] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const { items: listed, addedId, setAdded } = useAdded(page, nameQuery);

  const items = useMemo(
    () => listed.filter((item) => matchesSource(item.ownership, source)),
    [listed, source],
  );
  const emptySearch =
    Boolean(nameQuery.trim() || source !== "all") &&
    items.length === 0 &&
    !page.loading;

  function added(item: FoodLibraryItem) {
    if (source === "global") setSource("all");
    setAdded(item);
    setToast(`Added ${item.name}`);
    page.reload();
  }

  function saved(item: FoodLibraryItem) {
    if (form === "new") {
      added(item);
    } else {
      setAdded((current) => (current?.id === item.id ? item : current));
      setToast(`Saved ${item.name}`);
      page.reload();
    }
    setForm(null);
  }

  function open(item: FoodLibraryItem) {
    setCopyError(null);
    setDetail(item);
  }

  async function duplicate(item: FoodLibraryItem) {
    if (!item.classification || !item.basis || item.servings.length === 0) {
      setCopyError("This food is missing classification or servings.");
      return;
    }
    setActing(true);
    setCopyError(null);
    try {
      const copy = await apiClient.createFoodLibraryItem({
        name: `${item.name} (mine)`,
        classification: item.classification,
        basis: item.basis,
        energyKcal:
          item.energyKcalScaled == null
            ? null
            : item.energyKcalScaled / NUTRIENT_SCALE,
        proteinGrams:
          item.proteinScaled == null
            ? null
            : item.proteinScaled / NUTRIENT_SCALE,
        carbsGrams:
          item.carbsScaled == null ? null : item.carbsScaled / NUTRIENT_SCALE,
        fatGrams:
          item.fatScaled == null ? null : item.fatScaled / NUTRIENT_SCALE,
        servings: item.servings.map((serving) => ({
          label: serving.label,
          unit: serving.unit,
          conversion:
            (serving.conversionScaled ?? NUTRIENT_SCALE) / NUTRIENT_SCALE,
        })),
        description: item.description,
        notes: item.notes,
      });
      setDetail(null);
      added(copy);
    } catch (err) {
      setCopyError(errorText(err, "Could not duplicate."));
    } finally {
      setActing(false);
    }
  }

  async function confirmArchive() {
    if (!archiveTarget) return;
    setActing(true);
    setArchiveError(null);
    try {
      await apiClient.deleteFoodLibraryItem(archiveTarget.id);
      setAdded((current) => (current?.id === archiveTarget.id ? null : current));
      setArchiveTarget(null);
      setDetail(null);
      setToast(`Archived ${archiveTarget.name}`);
      page.reload();
    } catch (err) {
      setArchiveError(errorText(err, "Could not archive. It may be referenced."));
    } finally {
      setActing(false);
    }
  }

  return (
    <div className="library-panel">
      <LibrariesChrome
        tab="foods"
        onTab={onTab}
        addLabel="New food"
        onAdd={() => setForm("new")}
      >
        {!online ? (
          <ErrorState
            kind="network"
            screenId="TW-26"
            title="You're offline"
            message="Reconnect to browse the library."
          />
        ) : null}
        <div className="libraries-toolbar">
          <LibrarySearch
            value={q}
            onChange={setQ}
            label="Search foods"
            placeholder="Search foods"
          />
          <SourceFilterControl value={source} onChange={setSource} />
        </div>

        {page.error ? (
          <ErrorState
            message={page.error}
            onRetry={page.reload}
            screenId="TW-26"
          />
        ) : null}
        {page.loading && page.items.length === 0 ? (
          <LoadingBlock label="Loading foods…" />
        ) : null}

        {!page.loading && emptySearch ? (
          <EmptyState title={`No foods match '${nameQuery.trim() || "filters"}'.`} />
        ) : null}

        {items.length > 0 ? (
          <div className="libraries-table-wrap" tabIndex={0}>
            <table className="ui-table libraries-table">
              <thead>
                <tr>
                  <th scope="col">Food</th>
                  <th scope="col">Serving · kcal</th>
                  <th scope="col">P · C · F (g)</th>
                  <th scope="col">Source</th>
                  <th scope="col" className="libraries-col-go">
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr
                    key={item.id}
                    ref={item.id === addedId ? showRow : undefined}
                    className={
                      detail?.id === item.id
                        ? "is-selected"
                        : item.id === addedId
                          ? "is-new"
                          : undefined
                    }
                    tabIndex={0}
                    onClick={() => open(item)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        open(item);
                      }
                    }}
                  >
                    <td data-label="Food">
                      <div className="ui-cell-main">
                        <div className="ui-t">
                          <b className="libraries-name">{item.name}</b>
                          <span className="libraries-sub">{foodCategory(item)}</span>
                        </div>
                      </div>
                    </td>
                    <td data-label="Serving · kcal">
                      <span className="libraries-serving">
                        {foodServingKcal(item)}
                      </span>
                    </td>
                    <td data-label="P · C · F (g)">{macrosText(foodFacts(item))}</td>
                    <td data-label="Source">
                      <SourceChip ownership={item.ownership} />
                    </td>
                    <td aria-hidden="true" className="libraries-col-go">
                      <ChevronRight size={18} strokeWidth={1.75} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {page.nextCursor ? (
          <Button
            variant="secondary"
            className="libraries-more"
            disabled={page.loadingMore}
            onClick={page.loadMore}
          >
            {page.loadingMore ? "Loading…" : "Load more"}
          </Button>
        ) : null}
      </LibrariesChrome>

      {detail ? (
        <FoodPanel
          item={detail}
          busy={acting}
          error={copyError}
          onClose={() => setDetail(null)}
          onCopy={() => void duplicate(detail)}
          onEdit={() => {
            setForm(detail);
            setDetail(null);
          }}
          onArchive={() => {
            setArchiveError(null);
            setArchiveTarget(detail);
          }}
        />
      ) : null}
      {form ? (
        <FoodDialog
          item={form === "new" ? null : form}
          onClose={() => setForm(null)}
          onSaved={saved}
        />
      ) : null}
      <ConfirmDialog
        open={archiveTarget !== null}
        onClose={() => setArchiveTarget(null)}
        title={`Archive ${archiveTarget?.name ?? "food"}?`}
        confirmLabel="Archive"
        busyLabel="Archiving…"
        busy={acting}
        error={archiveError}
        onConfirm={() => void confirmArchive()}
      >
        <p>It leaves your library. Plans and templates that already use it keep it.</p>
      </ConfirmDialog>
      {toast ? <Toast message={toast} onDismiss={() => setToast(null)} /> : null}
    </div>
  );
}
