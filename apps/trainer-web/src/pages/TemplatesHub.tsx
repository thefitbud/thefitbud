import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import {
  ChevronDown,
  FilePlus2,
  Plus,
} from "lucide-react";
import {
  Link,
  Navigate,
  Route,
  Routes,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import type {
  CheckinFormTemplateSummary,
  OnboardingFormTemplateSummary,
  PlanTemplateListItem,
  PlanTemplateSummary,
  PlanTemplateType,
  TemplateUsedBy,
} from "@fitbud/contracts";
import { labelFor } from "@fitbud/core";
import { blankContentForTemplateType } from "../components/plan-composition";
import { Button } from "../components/ui";
import { OverflowMenu } from "../components/OverflowMenu";
import {
  ErrorState,
  LoadingBlock,
} from "../components/StatePanels";
import { useOnline } from "../hooks/useOnline";
import { apiClient } from "../lib/api";
import { createIdempotencyKey } from "../lib/idempotency";
import { listPlanTemplatesExtended } from "../lib/http-api";
import { FormViewPage } from "./templates/FormViewPage";
import { TemplateViewPage } from "./templates/TemplateViewPage";
import { useApplyClients } from "./templates/useApplyClients";
import { CheckinTemplateBuilderPage } from "./templates/CheckinTemplateBuilderPage";
import { ForkTemplateModal } from "./templates/ForkTemplateModal";
import { LibrariesPanel } from "./templates/LibrariesPanel";
import { OnboardingTemplateBuilderPage } from "./templates/OnboardingTemplateBuilderPage";
import { PlanTemplateEditorPage } from "./templates/PlanTemplateEditorPage";
import { UseCheckinFormModal } from "./templates/UseCheckinFormModal";
import { UseTemplateModal } from "./templates/UseTemplateModal";
import {
  emptyMineBody,
  emptyMineTitle,
  errorText,
  hubTypeLabel,
  matchesName,
  type ApplyClient,
} from "./templates/shared";
import {
  filterByScope,
  readTemplateScope,
  readTemplateSort,
  readTemplateStatus,
  TemplateScopeToolbar,
  typeFilterFromRoute,
  type TemplateTypeFilter,
} from "./templates/TemplateScopeToolbar";
import { TypeTile } from "./templates/TypeTile";
import { ScheduleCell, TotalCell } from "./templates/ScheduleCells";
import { UsedByCell } from "./templates/UsedByCell";
import { isEmptyTemplate } from "../components/plan/replacement";
import { useCursorPage, useDebounced } from "./templates/useCursorPage";
import "./TemplatesHub.css";

/** Rows shown before "Show all" (W-168 footer). */
const PAGE_ROWS = 10;

const LEGACY_FAMILY: Record<string, string> = {
  workout: "workouts",
  nutrition: "diets",
  combined: "full-plans",
};

type HubKind = "workout" | "nutrition" | "combined" | "onboarding" | "checkin";

type HubRow = {
  id: string;
  kind: HubKind;
  title: string;
  ownership: "global" | "trainer";
  subtitle: string;
  hubSlug: string;
  updatedAt: string;
  usedBy?: TemplateUsedBy;
  plan?: PlanTemplateSummary;
  onboarding?: OnboardingFormTemplateSummary;
  checkin?: CheckinFormTemplateSummary;
};

export function TemplatesHub() {
  return (
    <Routes>
      <Route index element={<TemplatesHubChrome />} />
      <Route path="onboarding/:templateId" element={<FormViewPage kind="onboarding" />} />
      <Route path="onboarding/:templateId/edit" element={<OnboardingTemplateBuilderPage />} />
      <Route path="checkins/:templateId" element={<FormViewPage kind="checkin" />} />
      <Route path="checkins/:templateId/edit" element={<CheckinTemplateBuilderPage />} />
      {["workouts", "diets", "full-plans"].map((slug) => (
        <Fragment key={slug}>
          <Route path={`${slug}/:templateId`} element={<TemplateViewPage />} />
          <Route path={`${slug}/:templateId/edit`} element={<PlanTemplateEditorPage />} />
        </Fragment>
      ))}
      <Route path="libraries/:segment" element={<TemplatesHubChrome />} />
      <Route path=":type" element={<TemplatesHubChrome />} />
    </Routes>
  );
}

function TemplatesHubChrome() {
  const { type, segment } = useParams();
  const resolvedType = type === "libraries" || segment ? "libraries" : type;
  if (
    resolvedType &&
    LEGACY_FAMILY[resolvedType] &&
    LEGACY_FAMILY[resolvedType] !== resolvedType
  ) {
    return (
      <Navigate to={`/templates/${LEGACY_FAMILY[resolvedType]}`} replace />
    );
  }

  if (resolvedType === "libraries") {
    return (
      <section
        className="page templates-hub templates-hub-v3"
        data-testid="screen-TW-23-hub"
      >
        <LibrariesPanel />
      </section>
    );
  }

  return <TemplatesHubList routeType={resolvedType} />;
}

function TemplatesHubList({ routeType }: { routeType: string | undefined }) {
  const navigate = useNavigate();
  const online = useOnline();
  const [params, setParams] = useSearchParams();
  const typeFilter = typeFilterFromRoute(routeType);
  const scope = readTemplateScope(params);
  const status = readTemplateStatus(params);
  const sort = readTemplateSort(params);
  const [showAll, setShowAll] = useState(false);
  const q = params.get("q") ?? "";
  const debouncedQ = useDebounced(q, 300);
  // Base and Mine filter on the server: lists are newest-first and paged, so
  // filtering only the loaded page hides the oldest (FitBud base) rows once a
  // trainer has more than a page of their own templates.

  const workouts = useCursorPage(`hub-workouts-${debouncedQ}-${scope}`, (cursor) =>
    listPlanTemplatesExtended({
      cursor,
      limit: 50,
      templateType: "workout",
      scope,
      q: debouncedQ || undefined,
    }),
  );
  const diets = useCursorPage(`hub-diets-${debouncedQ}-${scope}`, (cursor) =>
    listPlanTemplatesExtended({
      cursor,
      limit: 50,
      templateType: "nutrition",
      scope,
      q: debouncedQ || undefined,
    }),
  );
  const fullPlans = useCursorPage(`hub-full-${debouncedQ}-${scope}`, (cursor) =>
    listPlanTemplatesExtended({
      cursor,
      limit: 50,
      templateType: "combined",
      scope,
      q: debouncedQ || undefined,
    }),
  );
  const onboarding = useCursorPage(`hub-onboarding-${debouncedQ}`, (cursor) =>
    apiClient.listOnboardingFormTemplates({ cursor, limit: 50 }),
  );
  const checkins = useCursorPage(`hub-checkins-${debouncedQ}`, (cursor) =>
    apiClient.listCheckinFormTemplates({ cursor, limit: 50 }),
  );

  const { clients, loadClientsThen } = useApplyClients();
  const [usePlan, setUsePlan] = useState<PlanTemplateListItem | PlanTemplateSummary | null>(null);
  const [useCheckin, setUseCheckin] =
    useState<CheckinFormTemplateSummary | null>(null);
  const [forkTarget, setForkTarget] = useState<{
    id: string;
    title: string;
    hubSlug: string;
    kind: "plan" | "onboarding" | "checkin";
  } | null>(null);
  const [acting, setActing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const newMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!newOpen) return;
    function onPointerDown(event: PointerEvent) {
      if (!newMenuRef.current?.contains(event.target as Node)) {
        setNewOpen(false);
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [newOpen]);

  const loading =
    workouts.loading ||
    diets.loading ||
    fullPlans.loading ||
    onboarding.loading ||
    checkins.loading;
  const listError =
    workouts.error ||
    diets.error ||
    fullPlans.error ||
    onboarding.error ||
    checkins.error;

  const rows = useMemo(() => {
    const next: HubRow[] = [];

    const pushPlan = (item: PlanTemplateListItem) => {
      const kind = item.templateType as HubKind;
      const hubSlug =
        kind === "nutrition"
          ? "diets"
          : kind === "combined"
            ? "full-plans"
            : "workouts";
      next.push({
        id: item.id,
        kind,
        title: item.title,
        ownership: item.ownership,
        subtitle: hubTypeLabel(kind),
        hubSlug,
        updatedAt: item.updatedAt,
        usedBy: item.usedBy,
        plan: item,
      });
    };

    for (const item of workouts.items) {
      if (item.templateType === "workout") pushPlan(item);
    }
    for (const item of diets.items) {
      if (item.templateType === "nutrition") pushPlan(item);
    }
    for (const item of fullPlans.items) {
      if (item.templateType === "combined") pushPlan(item);
    }
    for (const item of onboarding.items) {
      next.push({
        id: item.id,
        kind: "onboarding",
        title: item.name,
        ownership: item.ownership,
        subtitle: hubTypeLabel("onboarding"),
        hubSlug: "onboarding",
        updatedAt: item.updatedAt,
        onboarding: item,
      });
    }
    for (const item of checkins.items) {
      next.push({
        id: item.id,
        kind: "checkin",
        title: item.name,
        ownership: item.ownership,
        subtitle: hubTypeLabel("checkin"),
        hubSlug: "checkins",
        updatedAt: item.updatedAt,
        checkin: item,
      });
    }

    return next;
  }, [
    workouts.items,
    diets.items,
    fullPlans.items,
    onboarding.items,
    checkins.items,
  ]);

  const typedRows = useMemo(() => {
    if (typeFilter === "all") return rows;
    if (typeFilter === "combined") {
      return rows.filter((row) => row.kind === "combined");
    }
    return rows.filter((row) => row.kind === typeFilter);
  }, [rows, typeFilter]);

  const scoped = useMemo(() => {
    let list = filterByScope(typedRows, scope).filter((row) =>
      matchesName(row.title, q),
    );
    // API has no draft/archived template status (D-W12b-1 follow-up).
    // Every listed template is treated as published for filter/display.
    if (status === "draft" || status === "archived") list = [];
    return [...list].sort((a, b) =>
      sort === "name"
        ? a.title.localeCompare(b.title)
        : b.updatedAt.localeCompare(a.updatedAt),
    );
  }, [typedRows, scope, q, status, sort]);

  const counts = useMemo(
    () => ({
      all: rows.length,
      workout: rows.filter((row) => row.kind === "workout").length,
      nutrition: rows.filter((row) => row.kind === "nutrition").length,
      checkin: rows.filter((row) => row.kind === "checkin").length,
      onboarding: rows.filter((row) => row.kind === "onboarding").length,
    }),
    [rows],
  );
  const shownRows = showAll ? scoped : scoped.slice(0, PAGE_ROWS);

  const rowsById = useMemo(
    () => new Map(rows.map((row) => [row.id, row])),
    [rows],
  );

  const emptyMine =
    scope === "mine" &&
    scoped.length === 0 &&
    !debouncedQ.trim() &&
    (status === "all" || status === "published") &&
    !loading;
  const emptySearch =
    Boolean(debouncedQ.trim()) && scoped.length === 0 && !loading;
  const emptyStatus =
    (status === "draft" || status === "archived") &&
    scoped.length === 0 &&
    !loading;
  const emptyOther =
    !loading &&
    !emptyMine &&
    !emptySearch &&
    !emptyStatus &&
    scoped.length === 0;

  async function createPlan(templateType: PlanTemplateType) {
    setActing(true);
    setActionError(null);
    setNewOpen(false);
    try {
      const created = await apiClient.createPlanTemplate(
        {
          title: `Untitled ${labelFor("plan_template_type", templateType).toLowerCase()}`,
          templateType,
          content: blankContentForTemplateType(templateType),
        },
        createIdempotencyKey(),
      );
      const slug =
        templateType === "nutrition"
          ? "diets"
          : templateType === "combined"
            ? "full-plans"
            : "workouts";
      navigate(`/templates/${slug}/${created.id}/edit`);
    } catch (err) {
      setActionError(errorText(err, "Could not create a template."));
    } finally {
      setActing(false);
    }
  }

  async function createOnboarding() {
    setActing(true);
    setActionError(null);
    setNewOpen(false);
    try {
      const created = await apiClient.createOnboardingFormTemplate(
        {
          name: "Untitled onboarding form",
          fields: [
            {
              id: crypto.randomUUID(),
              type: "short_text",
              label: "What is your main goal?",
              required: true,
            },
          ],
        },
        createIdempotencyKey(),
      );
      navigate(`/templates/onboarding/${created.id}/edit`);
    } catch (err) {
      setActionError(errorText(err, "Could not create an onboarding form."));
    } finally {
      setActing(false);
    }
  }

  async function createCheckin() {
    setActing(true);
    setActionError(null);
    setNewOpen(false);
    try {
      const created = await apiClient.createCheckinFormTemplate(
        {
          name: "Untitled check-in form",
          fields: [
            {
              id: crypto.randomUUID(),
              type: "measurement",
              label: "Body weight",
              required: true,
              measurementType: "body_weight_kg",
            },
            {
              id: crypto.randomUUID(),
              type: "scale_1_5",
              label: "Energy",
              required: true,
              lowLabel: "Very low",
              highLabel: "Very high",
            },
          ],
        },
        createIdempotencyKey(),
      );
      navigate(`/templates/checkins/${created.id}/edit`);
    } catch (err) {
      setActionError(errorText(err, "Could not create a check-in form."));
    } finally {
      setActing(false);
    }
  }

  function onNewPrimary() {
    if (typeFilter === "workout") void createPlan("workout");
    else if (typeFilter === "nutrition") void createPlan("nutrition");
    else if (typeFilter === "combined") void createPlan("combined");
    else if (typeFilter === "onboarding") void createOnboarding();
    else if (typeFilter === "checkin") void createCheckin();
    else setNewOpen((open) => !open);
  }

  function showFitBudBase() {
    const copy = new URLSearchParams(params);
    copy.set("scope", "bases");
    copy.delete("status");
    setParams(copy, { replace: true });
  }

  function clearFilters() {
    const copy = new URLSearchParams(params);
    copy.delete("scope");
    copy.delete("status");
    copy.delete("q");
    setParams(copy, { replace: true });
  }

  function onUse(row: HubRow) {
    if (row.plan) {
      const plan = row.plan;
      void loadClientsThen(() => setUsePlan(plan));
      return;
    }
    if (row.checkin) {
      const checkin = row.checkin;
      void loadClientsThen(() => setUseCheckin(checkin));
    }
  }

  function onFork(row: HubRow) {
    const kind =
      row.kind === "onboarding"
        ? "onboarding"
        : row.kind === "checkin"
          ? "checkin"
          : "plan";
    setForkTarget({
      id: row.id,
      title: row.title,
      hubSlug: row.hubSlug,
      kind,
    });
  }

  return (
    <section
      className="page templates-hub templates-hub-v3"
      data-testid="screen-TW-23-hub"
    >
      <header className="templates-hub-header">
        <div className="page-header">
          <h1>Templates</h1>
          <p className="lede">Plans and forms you can reuse for any client</p>
        </div>
        <div className="templates-hub-new" ref={newMenuRef}>
          <Button
            variant="primary"
            className="templates-hub-new-btn"
            disabled={acting}
            onClick={onNewPrimary}
            aria-haspopup={typeFilter === "all" ? "menu" : undefined}
            aria-expanded={typeFilter === "all" ? newOpen : undefined}
          >
            <Plus className="ui-i" strokeWidth={2} aria-hidden="true" />
            New template
            {typeFilter === "all" ? (
              <ChevronDown className="ui-i" strokeWidth={2} aria-hidden="true" />
            ) : null}
          </Button>
          {newOpen && typeFilter === "all" ? (
            <ul className="templates-hub-new-menu" role="menu">
              <li role="none">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void createPlan("workout")}
                >
                  Workout
                </button>
              </li>
              <li role="none">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void createPlan("nutrition")}
                >
                  Nutrition
                </button>
              </li>
              <li role="none">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void createOnboarding()}
                >
                  Intake form
                </button>
              </li>
              <li role="none">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void createCheckin()}
                >
                  Check-in form
                </button>
              </li>
            </ul>
          ) : null}
        </div>
      </header>

      {!online ? (
        <ErrorState
          kind="network"
          screenId="TW-23"
          title="You're offline"
          message="Reconnect to browse templates."
        />
      ) : null}

      <TemplateScopeToolbar
        typeFilter={typeFilter}
        counts={listError ? undefined : counts}
      />

      {actionError ? (
        <p className="form-error" role="alert">
          {actionError}
        </p>
      ) : null}

      {listError ? (
        <ErrorState
          message={listError}
          onRetry={() => {
            workouts.reload();
            diets.reload();
            fullPlans.reload();
            onboarding.reload();
            checkins.reload();
          }}
          screenId="TW-23"
        />
      ) : null}

      <div data-testid="screen-TW-23">
        {loading && scoped.length === 0 ? (
          <LoadingBlock label="Loading templates…" />
        ) : null}

        {emptyMine ? (
          <div
            className="templates-hub-empty"
            data-testid="templates-mine-empty"
          >
            <div className="templates-hub-empty-icon" aria-hidden="true">
              <FilePlus2 size={22} strokeWidth={1.75} />
            </div>
            <h2>{emptyMineTitle(typeFilter)}</h2>
            <p>{emptyMineBody(typeFilter)}</p>
            <div className="templates-hub-empty-actions">
              <Button variant="primary" onClick={showFitBudBase}>
                Show FitBud base
              </Button>
              <Button variant="secondary" onClick={clearFilters}>
                Clear filters
              </Button>
            </div>
          </div>
        ) : null}

        {emptySearch ? (
          <div className="templates-hub-empty">
            <h2>No templates match &lsquo;{debouncedQ.trim()}&rsquo;</h2>
            <p>Try another search, or clear filters.</p>
            <div className="templates-hub-empty-actions">
              <Button variant="secondary" onClick={clearFilters}>
                Clear filters
              </Button>
            </div>
          </div>
        ) : null}

        {emptyStatus ? (
          <div className="templates-hub-empty">
            <h2>
              No {status === "draft" ? "draft" : "archived"} templates
            </h2>
            <p>Clear the status filter to see your templates.</p>
            <div className="templates-hub-empty-actions">
              <Button variant="secondary" onClick={clearFilters}>
                Clear filters
              </Button>
            </div>
          </div>
        ) : null}

        {emptyOther ? (
          <div className="templates-hub-empty">
            <h2>No templates yet</h2>
            <p>Fork a FitBud base or start blank.</p>
            <div className="templates-hub-empty-actions">
              <Button variant="primary" onClick={onNewPrimary}>
                New template
              </Button>
            </div>
          </div>
        ) : null}

        {scoped.length > 0 ? (
          <div className="templates-hub-table-wrap">
            <table
              className={`ui-table templates-hub-table${
                // A form has no week and no totals: those columns would sit empty.
                scoped.every((row) => !row.plan) ? " is-forms" : ""
              }`}
            >
              <thead>
                <tr>
                  <th scope="col">Template</th>
                  <th scope="col" className="col-schedule">
                    Schedule
                  </th>
                  <th scope="col" className="col-total">
                    Total
                  </th>
                  <th scope="col" className="col-used">
                    Used by
                  </th>
                  <th scope="col" className="col-use">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shownRows.map((row) => (
                  <HubTableRow
                    key={`${row.kind}-${row.id}`}
                    row={row}
                    clients={clients}
                    onUse={() => onUse(row)}
                    onFork={() => onFork(row)}
                  />
                ))}
              </tbody>
            </table>
            <footer className="templates-hub-foot">
              <span>
                Showing {shownRows.length} of {scoped.length}
              </span>
              {scoped.length > PAGE_ROWS ? (
                <button
                  type="button"
                  className="templates-hub-showall"
                  onClick={() => setShowAll((current) => !current)}
                >
                  {showAll ? "Show fewer" : "Show all"}
                </button>
              ) : null}
            </footer>
          </div>
        ) : null}
      </div>

      {usePlan ? (
        <UseTemplateModal
          templateId={usePlan.id}
          templateTitle={usePlan.title}
          template={usePlan}
          templateMeta={rowsById.get(usePlan.id)?.subtitle}
          clients={clients}
          onClose={() => setUsePlan(null)}
        />
      ) : null}

      {useCheckin ? (
        <UseCheckinFormModal
          formVersionId={useCheckin.latestVersionId}
          formTitle={useCheckin.name}
          clients={clients}
          onClose={() => setUseCheckin(null)}
        />
      ) : null}

      {forkTarget ? (
        <ForkTemplateModal
          templateId={forkTarget.id}
          templateTitle={forkTarget.title}
          hubSlug={forkTarget.hubSlug}
          kind={forkTarget.kind}
          onClose={() => setForkTarget(null)}
        />
      ) : null}
    </section>
  );
}

function HubTableRow({
  row,
  clients,
  onUse,
  onFork,
}: {
  row: HubRow;
  clients: ApplyClient[];
  onUse: () => void;
  onFork: () => void;
}) {
  const navigate = useNavigate();
  const isBase = row.ownership === "global";
  const viewPath = `/templates/${row.hubSlug}/${row.id}`;
  const editPath = `${viewPath}/edit`;
  const summary = (row.plan as PlanTemplateListItem | undefined)?.structureSummary;
  // Nothing in it to give a client yet (the list only reports this for plans).
  const empty = isEmptyTemplate(summary);

  /** The whole row opens the template; its own links and buttons keep their click. */
  function onRowClick(event: MouseEvent<HTMLTableRowElement>) {
    const target = event.target as HTMLElement;
    if (target.closest("a, button, [role=menu]") || !event.currentTarget.contains(target)) return;
    if (window.getSelection()?.toString()) return;
    navigate(viewPath);
  }

  return (
    <tr onClick={onRowClick}>
      <td>
        <div className="templates-hub-row-main">
          <TypeTile kind={row.kind} />
          <div className="templates-hub-row-copy">
            <p className="templates-hub-row-title">
              <Link to={viewPath}>{row.title}</Link>
            </p>
            <p className="templates-hub-row-meta">
              {row.subtitle} · {isBase ? "FitBud" : "Yours"}
            </p>
          </div>
        </div>
      </td>
      <td className="col-schedule">
        {row.plan ? (
          <ScheduleCell templateType={row.plan.templateType} summary={summary} />
        ) : null}
      </td>
      <td className="col-total">
        {row.plan ? (
          <TotalCell templateType={row.plan.templateType} summary={summary} />
        ) : null}
      </td>
      <td className="col-used">
        <UsedByCell usedBy={row.usedBy} clients={clients} />
      </td>
      <td className="col-use">
        <div className="templates-hub-row-actions">
          {empty ? (
            isBase ? null : (
              <Button
                variant="secondary"
                size="sm"
                className="templates-hub-use-btn"
                aria-label={`Finish it: ${row.title}`}
                onClick={() => navigate(editPath)}
              >
                Finish it
              </Button>
            )
          ) : row.onboarding ? null : (
            <Button
              variant="quiet"
              size="sm"
              className="templates-hub-use-btn"
              onClick={onUse}
            >
              Use for client
            </Button>
          )}
          <OverflowMenu
            label={`More actions for ${row.title}`}
            items={
              isBase
                ? [{ id: "fork", label: "Make a copy", onSelect: onFork }]
                : [{ id: "edit", label: "Edit", onSelect: () => navigate(editPath) }]
            }
          />
        </div>
      </td>
    </tr>
  );
}

export type { TemplateTypeFilter };
