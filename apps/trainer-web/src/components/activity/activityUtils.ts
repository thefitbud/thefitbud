import {
  NUTRIENT_SCALE,
  type MealAssignment,
  type MealFoodItem,
  type WorkspaceActivityItem,
  type WorkspaceActivityType,
} from "@fitbud/contracts";
import {
  mealEditedByLine,
  mealWasLine,
  addDaysToLocalDate,
  dayMacrosFromScaledItems,
  formatCivilDate,
  formatClockTime,
  formatInstant,
  formatLocalDate,
  weekdayFromLocalDate,
} from "@fitbud/core";

export type ActivityTypeFilter = WorkspaceActivityType;
export type DateRangeMode = "this_week" | "last_week" | "custom";

export type MealStateFilter =
  | ""
  | "pending"
  | "confirmed"
  | "modified"
  | "skipped"
  | "logged_later"
  | "overdue";

export type WorkoutStateFilter =
  | ""
  | "assigned"
  | "completed"
  | "modified"
  | "skipped"
  | "missed";

export function todayInTimezone(timeZone: string): string {
  return formatLocalDate(new Date(), timeZone);
}

export function calendarWeekContaining(
  today: string,
): { from: string; to: string } {
  const weekday = weekdayFromLocalDate(today);
  const daysFromMonday = weekday === 0 ? 6 : weekday - 1;
  const from = addDaysToLocalDate(today, -daysFromMonday);
  return { from, to: addDaysToLocalDate(from, 6) };
}

export function lastCalendarWeek(today: string): { from: string; to: string } {
  const current = calendarWeekContaining(today);
  const from = addDaysToLocalDate(current.from, -7);
  return { from, to: addDaysToLocalDate(current.from, -1) };
}

export function resolveDateRange(
  mode: DateRangeMode,
  today: string,
  customFrom: string,
  customTo: string,
): { from: string; to: string } {
  if (mode === "this_week") return calendarWeekContaining(today);
  if (mode === "last_week") return lastCalendarWeek(today);
  return {
    from: customFrom || calendarWeekContaining(today).from,
    to: customTo || today,
  };
}

export function mealStateForApi(filter: MealStateFilter): string | undefined {
  return filter || undefined;
}

export function workoutStateForApi(
  filter: WorkoutStateFilter,
): string | undefined {
  return filter || undefined;
}

export function chipValueForActivity(item: WorkspaceActivityItem): string {
  if (item.type === "workout" && item.state === "assigned") {
    return "assigned";
  }
  return item.state;
}

/** Shared meal chip overrides (Overview + filters). */
export function mealChipLabel(state: string): string | undefined {
  if (state === "confirmed") return "Logged";
  if (state === "modified") return "Changed";
  if (state === "logged_later") return "Logged late";
  return undefined;
}

/** Frame 158 activity feed chips: As planned / Changed / Not logged / Not logged yet. */
export function activityMealChipLabel(state: string): string | undefined {
  if (state === "confirmed") return "As planned";
  if (state === "modified") return "Changed";
  if (state === "logged_later") return "Logged late";
  if (state === "pending") return "Not logged yet";
  if (state === "overdue") return "Not logged";
  return undefined;
}

export function workoutChipLabel(state: string): string | undefined {
  if (state === "assigned") return "Pending";
  // The same word meals use.
  if (state === "modified") return "Changed";
  return undefined;
}

/**
 * W13-14: a meal or workout still waiting for its window to start. An item's
 * `occurredAt` is its window start, so "not yet due" means that moment has not
 * arrived. Such an item reads Planned and is never nudged.
 */
export function isNotYetDue(
  item: Pick<WorkspaceActivityItem, "type" | "state" | "occurredAt">,
  now: Date,
): boolean {
  const waiting =
    (item.type === "meal" && item.state === "pending") ||
    (item.type === "workout" && item.state === "assigned");
  return waiting && Date.parse(item.occurredAt) > now.getTime();
}

export type ActivityChipTone =
  | "positive"
  | "info"
  | "attention"
  | "neutral"
  | "critical";

export function activityChipTone(
  item: WorkspaceActivityItem,
  now: Date = new Date(),
): ActivityChipTone {
  if (isNotYetDue(item, now)) return "neutral";
  if (item.type === "meal") {
    if (item.state === "confirmed" || item.state === "logged_later") {
      return "positive";
    }
    if (item.state === "modified") return "info";
    if (item.state === "overdue" || item.state === "pending") return "attention";
    if (item.state === "skipped") return "neutral";
    return "neutral";
  }
  if (item.type === "workout") {
    if (item.state === "completed") return "positive";
    if (item.state === "missed") return "attention";
    if (item.state === "modified") return "info";
    return "neutral";
  }
  if (item.state === "reviewed") return "positive";
  if (item.state === "submitted") return "info";
  if (item.state === "overdue" || item.state === "due") return "attention";
  return "neutral";
}

export function feedCardTitle(
  type: ActivityTypeFilter,
  rangeMode: DateRangeMode,
): string {
  const kind =
    type === "meal" ? "Meals" : type === "workout" ? "Workouts" : "Check-ins";
  const range =
    rangeMode === "this_week"
      ? "this week"
      : rangeMode === "last_week"
        ? "last week"
        : "custom range";
  return `${kind} · ${range}`;
}

/** Average planned daily kcal from loaded meal assignments, when derivable. */
export function plannedDailyKcalMeta(
  assignments: Map<string, MealAssignment>,
): string | null {
  if (assignments.size === 0) return null;
  const byDay = new Map<string, number>();
  for (const assignment of assignments.values()) {
    const kcal = planEnergyKcal(assignment.prescription.items);
    if (kcal <= 0) continue;
    byDay.set(
      assignment.localDate,
      (byDay.get(assignment.localDate) ?? 0) + kcal,
    );
  }
  if (byDay.size === 0) return null;
  const totals = [...byDay.values()];
  const avg = Math.round(
    totals.reduce((sum, value) => sum + value, 0) / totals.length,
  );
  if (avg <= 0) return null;
  return `Planned ${avg.toLocaleString("en-IN")} kcal a day`;
}

export function canNudgeItem(
  item: WorkspaceActivityItem,
  now: Date = new Date(),
): boolean {
  if (isNotYetDue(item, now)) return false;
  if (item.type === "meal") {
    return item.state === "pending" || item.state === "overdue";
  }
  if (item.type === "workout") {
    return item.state === "assigned" || item.state === "missed";
  }
  return (
    item.state === "scheduled" ||
    item.state === "due" ||
    item.state === "overdue"
  );
}

export function sortActivityItems(
  items: WorkspaceActivityItem[],
): WorkspaceActivityItem[] {
  return [...items].sort((left, right) => {
    const dateCmp = right.localDate.localeCompare(left.localDate);
    if (dateCmp !== 0) return dateCmp;
    return right.occurredAt.localeCompare(left.occurredAt);
  });
}

export function groupByDay(
  items: WorkspaceActivityItem[],
  type: ActivityTypeFilter,
  today?: string,
): Array<{ date: string; items: WorkspaceActivityItem[] }> {
  // W13-14: days that have not come are not day cards.
  const sorted = sortActivityItems(
    today ? items.filter((item) => item.localDate <= today) : items,
  );
  const groups: Array<{ date: string; items: WorkspaceActivityItem[] }> = [];
  for (const item of sorted) {
    const last = groups[groups.length - 1];
    if (!last || last.date !== item.localDate) {
      groups.push({ date: item.localDate, items: [item] });
    } else {
      last.items.push(item);
    }
  }
  if (type === "meal") {
    for (const group of groups) {
      group.items.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
    }
  }
  return groups;
}

export function mealDayHeaderSummary(
  items: WorkspaceActivityItem[],
): string | null {
  const meals = items.filter((item) => item.type === "meal");
  if (meals.length === 0) return null;
  const total = meals.length;
  const logged = meals.filter((item) => {
    const state = item.state;
    return (
      state === "confirmed" ||
      state === "modified" ||
      state === "skipped" ||
      state === "logged_later"
    );
  }).length;
  return `${logged} of ${total} meals logged`;
}

/** Planned meal energy in kcal. Sum scaled nutrients, then unscale once. */
export function planEnergyKcal(
  items: readonly MealFoodItem[] | undefined,
): number {
  const totals = dayMacrosFromScaledItems(
    (items ?? []).map((row) => {
      if ("calculated" in row && row.calculated) return row.calculated;
      if ("calories" in row && typeof row.calories === "number") {
        return { energyKcalScaled: row.calories * NUTRIENT_SCALE };
      }
      return null;
    }),
  );
  return totals.kcal;
}

export function mealDetailLine(
  assignment: MealAssignment | undefined,
): string {
  if (!assignment) return "";
  const compliance = assignment.compliance;
  if (!compliance) {
    if (assignment.status === "overdue") return "Not logged yet";
    if (assignment.status === "pending") return "Awaiting log";
    return "";
  }
  if (compliance.outcome === "skipped") {
    const note = compliance.notes?.trim();
    return note ? `Skipped · '${note}'` : "Skipped";
  }
  const loggedItems = compliance.loggedItems ?? [];
  if (loggedItems.length > 0) {
    const names = loggedItems
      .slice(0, 3)
      .map((row) => row.name)
      .join(", ");
    const loggedKcal = compliance.loggedTotals?.energyKcal;
    const planKcal = planEnergyKcal(assignment.prescription.items);
    const kcalPart =
      loggedKcal != null ? ` · ${loggedKcal} kcal (plan ${planKcal})` : "";
    return `Ate: ${names}${kcalPart}`;
  }
  if (compliance.notes?.trim()) {
    return compliance.notes.trim();
  }
  if (compliance.deviationKind) {
    return compliance.deviationKind.replaceAll("_", " ");
  }
  return "";
}

export function formatActivityTime(
  iso: string,
  clientTz: string,
  trainerTz: string,
): { label: string; title: string } {
  const label = formatClockTime(iso, clientTz);
  const trainer = formatClockTime(iso, trainerTz);
  const title =
    clientTz === trainerTz
      ? `${label} (${clientTz})`
      : `${label} client time · ${trainer} your time`;
  return { label, title };
}

/** "Window ends 9:00 pm" while it can still be logged, then when it closed. */
export function windowLine(endsAt: string, clientTz: string, now: Date = new Date()): string {
  return Date.parse(endsAt) > now.getTime()
    ? `Window ends ${formatClockTime(endsAt, clientTz)}`
    : `Window ended ${formatInstant(endsAt, clientTz)}`;
}

/** "Today · Wed 18 Nov" for the client’s today, else "Tue 17 Nov". */
export function dayHeading(date: string, today?: string): string {
  const base = formatCivilDate(date);
  return today && date === today ? `Today · ${base}` : base;
}

/** "16 – 22 Nov", "29 Nov – 5 Dec", or "18 Nov" for a single day. */
export function rangeLabel(from: string, to: string): string {
  const short = (value: string) => formatCivilDate(value, { includeWeekday: false });
  if (!from || !to) return "";
  if (from === to) return short(from);
  const [fromDay, ...fromRest] = short(from).split(" ");
  const toText = short(to);
  const toRest = toText.split(" ").slice(1).join(" ");
  return fromRest.join(" ") === toRest
    ? `${fromDay} – ${toText}`
    : `${short(from)} – ${toText}`;
}

export function parseItemParam(
  raw: string | null,
): { type: "meal" | "workout"; id: string } | null {
  if (!raw) return null;
  const match = /^(meal|workout):([0-9a-f-]{36})$/i.exec(raw.trim());
  if (!match) return null;
  return { type: match[1]!.toLowerCase() as "meal" | "workout", id: match[2]! };
}

type ClientEditFields = {
  lastEditedByRole?: "trainee" | "coach" | null;
  lastEditedAt?: string | null;
  updatedAt: string;
  previousValue?: {
    outcome: string;
    deviationKind: string | null;
    kcal: number | null;
  } | null;
};

/** Z14-16 (D-W14-23 a): the client changed this entry; a coach edit is not this. */
export function isClientEdited(
  compliance: Pick<ClientEditFields, "lastEditedByRole"> | null | undefined,
): boolean {
  return compliance?.lastEditedByRole === "trainee";
}

/**
 * The two quiet lines of the meal panel for a client's edit (TM-09f):
 * "Edited by Aarav · Sat 14 Nov, 2:05 pm" and "Was 610 kcal · as planned".
 * Null for an entry the client never edited, and for a coach edit.
 */
export function clientEditLines(
  compliance: ClientEditFields | null | undefined,
  clientName: string,
  clientTimezone: string,
): { by: string; was: string | null } | null {
  if (!compliance || !isClientEdited(compliance)) return null;
  return {
    by: mealEditedByLine({
      clientName,
      editedAt: compliance.lastEditedAt ?? compliance.updatedAt,
      zone: clientTimezone,
    }),
    was: compliance.previousValue ? mealWasLine(compliance.previousValue) : null,
  };
}
