/**
 * The workout and diet builders as one calm page (D-WEB-20, D-WEB-23): the week
 * as cards, the chosen day or meal as a table to type into, and the library
 * beside it (a drawer below 1280). Captures 1440x900, 1180x820 and 1024x1366,
 * runs the check-web.mjs checks, and proves the scroll rule: only `.main`
 * scrolls, and everything on the page can be reached by scrolling it.
 */
import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { API, apiToken, signIn } from "./support/session";
import { brokenImageCount } from "./helpers/images-settled";

const OUT = path.resolve("qa-captures/w13-20");

type Template = {
  id: string;
  title: string;
  ownership: string;
  recordVersion: number;
  content: {
    workoutDays: Array<{ exercises: unknown[] } & Record<string, unknown>>;
    mealPrescriptions: unknown[];
  };
};

function unwrap<T>(json: { data?: T } & T): T {
  return (json.data ?? json) as T;
}

async function api<T>(method: string, url: string, body?: unknown): Promise<T> {
  const token = await apiToken();
  const res = await fetch(`${API}${url}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(method === "POST" ? { "Idempotency-Key": randomUUID() } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  expect(res.ok, `${method} ${url} ${res.status}`).toBeTruthy();
  return unwrap<T>(await res.json());
}

/** A trainer-owned (editable) template of the given type, preferring the demo one. */
async function ownTemplate(type: "workout" | "nutrition", prefer: string): Promise<Template> {
  const page = await api<{ items: Template[] }>(
    "GET",
    `/templates?limit=50&templateType=${type}`,
  );
  const own = page.items.filter((item) => item.ownership === "trainer");
  const pick = own.find((item) => item.title === prefer) ?? own[0];
  expect(pick, `a trainer-owned ${type} template`).toBeTruthy();
  return api<Template>("GET", `/templates/${pick!.id}`);
}

/** New trainer-owned template cut down to a short plan (2 exercises or 1 meal). */
async function shortCopy(source: Template, type: "workout" | "nutrition"): Promise<string> {
  const content =
    type === "workout"
      ? {
          workoutDays: [
            {
              ...source.content.workoutDays[0]!,
              exercises: source.content.workoutDays[0]!.exercises.slice(0, 2),
            },
          ],
          mealPrescriptions: [],
        }
      : { workoutDays: [], mealPrescriptions: source.content.mealPrescriptions.slice(0, 1) };
  const created = await api<Template>("POST", "/templates", {
    title: `${source.title} (short)`,
    templateType: type,
    content,
  });
  return created.id;
}

async function windowLocked(page: Page) {
  return page.evaluate(() => {
    const main = document.querySelector("main.main");
    const doc = document.documentElement;
    const mainStyle = main ? getComputedStyle(main) : null;
    return {
      windowScrolls: doc.scrollHeight > doc.clientHeight + 1,
      mainScrolls: main ? main.scrollHeight > main.clientHeight + 1 : true,
      mainOverflow: mainStyle?.overflowY ?? "missing",
    };
  });
}

// Copied from e2e/w13-2-shell.spec.ts (check-web.mjs checks).
async function textProblems(page: Page) {
  // Wait for images to settle first (Z14-55): a still-downloading thumbnail is not broken.
  const broken = await brokenImageCount(page);
  return page.evaluate((brokenImages) => {
    const small: string[] = [];
    const clip: string[] = [];
    const broken = brokenImages;
    document.querySelectorAll("body *").forEach((el) => {
      const text = [...el.childNodes]
        .filter((node) => node.nodeType === 3 && node.textContent?.trim())
        .map((node) => node.textContent?.trim() ?? "")
        .join(" ");
      if (!text) return;
      const cs = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) return;
      // The phone is a picture of the client's app at its own sizes (D-WEB-30).
      if (el.closest(".sr-only, .phn-screen")) return;
      const size = Number.parseFloat(cs.fontSize);
      if (size < 12 && !el.closest(".shell-kbd, .ui-kbd, kbd")) {
        small.push(`${size}:${text.slice(0, 24)}`);
      }
      if (el.matches("main.main, .shell-bell-popover, .shell-palette-results")) return;
      if (
        el.scrollWidth > el.clientWidth + 2 &&
        cs.overflow !== "visible" &&
        cs.overflowX !== "visible"
      ) {
        clip.push(text.slice(0, 40));
      }
    });
    return { small, clip, broken };
  }, broken);
}

/** One scroll: the page's own, with the library list as the only scroller inside it. */
async function expectOneScroll(page: Page, label: string) {
  const state = await page.evaluate(() => {
    const main = document.querySelector<HTMLElement>("main.main")!;
    const doc = document.documentElement;
    const scrollers = [...main.querySelectorAll<HTMLElement>("*")]
      .filter((el) => {
        // The phone's own screen scrolls, as on a phone (D-WEB-30).
        if (el.closest(".phn-screen")) return false;
        const { overflowY } = getComputedStyle(el);
        return (
          (overflowY === "auto" || overflowY === "scroll") && el.scrollHeight > el.clientHeight + 1
        );
      })
      .map((el) => el.className);
    main.scrollTop = main.scrollHeight;
    const page = main.querySelector<HTMLElement>(".page")!.getBoundingClientRect();
    const reached = page.bottom <= main.getBoundingClientRect().bottom + 1;
    main.scrollTop = 0;
    return {
      windowScrolls: doc.scrollHeight > doc.clientHeight + 1,
      sideways: main.scrollWidth > main.clientWidth + 1,
      mainOverflow: getComputedStyle(main).overflowY,
      scrollers,
      reached,
    };
  });
  expect(state.windowScrolls, `${label} window`).toBe(false);
  expect(state.sideways, `${label} sideways`).toBe(false);
  expect(state.mainOverflow, label).toBe("auto");
  expect(state.reached, `${label} scrolls to its end`).toBe(true);
  expect(
    state.scrollers.filter((name) => name !== "builder-library-list"),
    `${label} scrollers inside the page`,
  ).toEqual([]);
}

/** Every weekday card is on screen in full, and one of them is open. */
async function expectWeekFits(page: Page, label: string) {
  const strip = page.getByRole("tablist", { name: "Day of the week" });
  const result = await strip.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const cards = [...el.querySelectorAll<HTMLElement>("[role='tab']")];
    return {
      count: cards.length,
      stripScrolls: el.scrollWidth > el.clientWidth + 1,
      cut: cards
        .filter((card) => {
          const c = card.getBoundingClientRect();
          return c.left < box.left - 1 || c.right > box.right + 1;
        })
        .map((card) => card.textContent ?? ""),
      open: cards.filter((card) => card.getAttribute("aria-selected") === "true").length,
    };
  });
  expect(result.count, `${label} every weekday`).toBeGreaterThanOrEqual(7);
  expect(result.stripScrolls, `${label} week scrolls`).toBe(false);
  expect(result.cut, `${label} cut cards`).toEqual([]);
  expect(result.open, `${label} open day`).toBe(1);
}

async function shot(page: Page, name: string) {
  await mkdir(OUT, { recursive: true });
  await page.screenshot({ path: path.join(OUT, name), fullPage: false });
  const locked = await windowLocked(page);
  expect(locked.windowScrolls, name).toBe(false);
  expect(locked.mainOverflow, name).toBe("auto");
  const problems = await textProblems(page);
  expect(problems.broken, name).toBe(0);
  expect(problems.small, name).toEqual([]);
  expect(problems.clip, name).toEqual([]);
}

/** Where a template is edited. */
const builderPath = (hub: "workouts" | "diets", id: string) => `/templates/${hub}/${id}/edit`;

async function openTemplate(page: Page, hub: "workouts" | "diets", id: string) {
  await page.goto(builderPath(hub, id));
  const screen = hub === "workouts" ? "screen-TW-13" : "screen-TW-14";
  await expect(page.getByTestId(screen)).toBeVisible({ timeout: 30_000 });
  if (hub === "workouts") {
    await expect(page.getByTestId("session-board").first()).toBeVisible();
  } else {
    await expect(page.getByTestId("meals-board")).toBeVisible();
  }
}

async function libraryLoaded(page: Page) {
  await expect(page.locator(".builder-library-card").first()).toBeVisible({ timeout: 20_000 });
}

/** Open the client's plan tab and discard a leftover draft, as tw-d-flows does. */
async function discardDraftIfAny(page: Page, relationshipId: string) {
  await page.goto(`/clients/${relationshipId}/plan`);
  await page.getByTestId("screen-TW-12").waitFor();
  await expect(page.locator("#current-plan-heading")).toBeVisible({ timeout: 20_000 });
  // The draft banner loads after the plan; give it a moment before deciding.
  await page.waitForLoadState("networkidle");
  const banner = page.getByTestId("draft-banner");
  await banner.waitFor({ timeout: 5_000 }).catch(() => undefined);
  const discard = page.getByRole("button", { name: /^discard$/i });
  if (await discard.isVisible()) {
    await discard.click();
    await page.getByRole("button", { name: /^discard draft$/i }).click();
    await expect(banner).toBeHidden();
  }
}

/** A cell in the open workout or meal, by its label. */
const cell = (page: Page, name: string | RegExp) => page.getByRole("textbox", { name });

test.describe("W13-3 workout and diet builders", () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test("captures both builders at 1440, 1180 and 1024 on one scrolling page", async ({ page }) => {
    test.setTimeout(240_000);
    const workout = await ownTemplate("workout", "Demo strength block");
    const diet = await ownTemplate("nutrition", "Demo Indian meals");
    const sizes: Array<[number, number]> = [
      [1440, 900],
      [1180, 820],
      [1024, 1366],
    ];
    for (const [hub, id] of [
      ["workouts", workout.id],
      ["diets", diet.id],
    ] as const) {
      const training = hub === "workouts";
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await openTemplate(page, hub, id);
        const wide = width >= 1280;
        const label = `${training ? "workout" : "diet"}-${width}x${height}`;
        const drawer = page.getByTestId("library-drawer");
        if (wide) {
          await libraryLoaded(page);
          const box = await drawer.boundingBox();
          expect(box!.width, `${label} library`).toBeGreaterThanOrEqual(280);
          expect(box!.width, `${label} library`).toBeLessThanOrEqual(300);
        } else {
          await expect(drawer).toHaveCount(0);
        }
        await expectOneScroll(page, label);
        // A template has no draft state, so no status pill (D-WEB-14).
        await expect(page.getByTestId("builder-version-pill")).toHaveCount(0);
        await expect(page.getByTestId("autosave-status")).toHaveText("Saved");
        if (training) {
          await expect(page.getByRole("heading", { name: "Weekly schedule" })).toBeVisible();
          await expect(page.locator(".pb-facts")).toContainText(/\d+ training days?/);
          await expect(page.locator(".pb-facts")).toContainText(/\d+ sets per week/);
          await expectWeekFits(page, label);
          await expect(page.getByRole("button", { name: "Copy day" })).toBeVisible();
          await expect(cell(page, /^Sets for /).first()).toBeVisible();
          if (wide) {
            await expect(page.getByRole("group", { name: "Muscle group" })).toBeVisible();
          }
        } else {
          await expect(page.getByRole("heading", { name: "Daily nutrition" })).toBeVisible();
          await expect(page.locator(".pb-facts")).toContainText(/kcal per day/);
          await expect(cell(page, /^Quantity of /).first()).toBeVisible();
          await expect(page.getByTestId("day-total-bar")).toHaveText(/^[\d,]+ kcal a day$/);
          await expect(page.getByRole("region", { name: "Calories by meal" })).not.toContainText(
            "%",
          );
        }
        await shot(page, `${label}.png`);

        // The whole week or day side by side, on the same page.
        await page.getByRole("radio", { name: training ? "Full week" : "Full day" }).click();
        await expect(page.getByTestId(training ? "day-editor" : "meals-board")).toHaveCount(0);
        await shot(page, `${label}-full.png`);
        await page.getByRole("radio", { name: training ? "Day editor" : "Meal editor" }).click();

        if (wide) {
          // Preview: opens over the page with the client's phone, closes.
          await page.getByRole("button", { name: "Preview", exact: true }).click();
          const preview = page.getByRole("dialog", { name: /^Preview as / });
          await expect(preview).toBeVisible({ timeout: 15_000 });
          await expect(preview.getByRole("group", { name: "Phone screen" })).toBeVisible();
          await shot(page, `${label}-preview.png`);
          await preview.getByRole("button", { name: "Close" }).click();
          await expect(preview).toHaveCount(0);
        }
      }
    }
  });

  test("typing in the table edits the plan; sets that differ stay different", async ({ page }) => {
    test.setTimeout(120_000);
    const copyId = await shortCopy(await ownTemplate("workout", "Demo strength block"), "workout");
    await page.setViewportSize({ width: 1440, height: 900 });
    await openTemplate(page, "workouts", copyId);
    const rows = page.getByTestId("exercise-row");
    await expect(rows).toHaveCount(2);

    // Sets, then along the row by Tab, then down the column by arrow.
    const sets = cell(page, /^Sets for /).first();
    await sets.fill("4");
    await sets.press("Tab");
    await expect(cell(page, /^Reps for /).first()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(cell(page, /^Reps for /).nth(1)).toBeFocused();
    await page.keyboard.press("ArrowUp");

    // What can't be used stays in the cell with the reason, and Save goes to it.
    const reps = cell(page, /^Reps for /).first();
    await reps.fill("0");
    await reps.press("Enter");
    await expect(rows.first()).toContainText("1 to 100");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(reps).toBeFocused();
    await reps.fill("10");
    await reps.press("Enter");
    await expect(rows.first()).not.toContainText("1 to 100");

    // One set of its own: the row shows every set, and the others keep theirs.
    await page.getByRole("button", { name: /^Actions for / }).nth(1).click();
    await page.getByRole("menuitem", { name: "Edit each set" }).click();
    await cell(page, "Set 1 reps").fill("12");
    await cell(page, "Set 1 reps").press("Enter");
    await expect(rows.first()).toContainText("12, 10, 10, 10");
    await shot(page, "workout-each-set-1440x900.png");
    await expect(page.getByTestId("autosave-status")).toHaveText(/^Saved \d/, { timeout: 15_000 });

    const saved = await api<Template>("GET", `/templates/${copyId}`);
    const first = saved.content.workoutDays[0]!.exercises[0] as {
      setTargets: Array<{ reps: number }>;
    };
    expect(first.setTargets.map((set) => set.reps)).toEqual([12, 10, 10, 10]);
  });

  test("a FitBud template reads as a plan, with Make a copy and nothing to edit", async ({
    page,
  }) => {
    const { items } = await api<{ items: Template[] }>(
      "GET",
      "/templates?limit=50&templateType=workout",
    );
    const global = items.find((item) => item.ownership !== "trainer");
    test.skip(!global, "no FitBud workout template in this seed");
    await page.setViewportSize({ width: 1440, height: 900 });
    // Even the editor's own address only shows it (D-WEB-24).
    await page.goto(builderPath("workouts", global!.id));
    await expect(page.getByTestId("screen-template-view")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Make a copy" })).toBeVisible();
    await expect(page.getByTestId("library-drawer")).toHaveCount(0);
    await expect(page.locator("main.main").getByRole("textbox")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Copy day" })).toHaveCount(0);
    await expect(page.getByTestId("builder-version-pill")).toHaveCount(0);
    await expectOneScroll(page, "read-only template");
    await shot(page, "workout-read-only-1440x900.png");
  });

  test("at 1180 Add exercise opens the library drawer and adds to the open day", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const workout = await ownTemplate("workout", "Demo strength block");
    const copyId = await shortCopy(workout, "workout");
    await page.setViewportSize({ width: 1180, height: 820 });
    await openTemplate(page, "workouts", copyId);
    await expect(page.getByTestId("library-drawer")).toHaveCount(0);

    const add = page.getByRole("button", { name: "Add exercise" });
    await add.click();
    const drawer = page.getByTestId("library-drawer");
    await expect(drawer).toBeVisible();
    await expect(page.getByRole("searchbox", { name: "Search exercises" })).toBeFocused();
    await libraryLoaded(page);
    // Muscle chips filter the drawer's list through the API.
    const chips = drawer.getByRole("group", { name: "Muscle group" });
    await expect(chips.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
    const filtered = page.waitForResponse(
      (res) => res.url().includes("/libraries/exercises") && res.url().includes("muscleGroup=quads"),
    );
    await chips.getByRole("button", { name: "Quads" }).click();
    await filtered;
    await expect(chips.getByRole("button", { name: "Quads" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await libraryLoaded(page);
    await shot(page, "workout-library-drawer-1180x820.png");

    // Everything on the page and in the drawer is at least 44 px to hit.
    const small = await page.evaluate(() =>
      [
        ...document.querySelectorAll<HTMLElement>(
          ".pb a, .pb button, .pb input:not([type='radio'], [type='checkbox']), .pb [role='tab']",
        ),
      ]
        .filter((el) => {
          const box = el.getBoundingClientRect();
          return box.width > 0 && box.height > 0 && Math.min(box.width, box.height) < 43.5;
        })
        .map((el) => el.getAttribute("aria-label") ?? el.textContent?.trim() ?? el.tagName),
    );
    expect(small).toEqual([]);

    await drawer.locator(".builder-library-card").first().click();
    await expect(page.getByTestId("exercise-row")).toHaveCount(3);
    await expect(drawer.getByRole("status")).toContainText(/ added to /);
    await expect(page.getByTestId("autosave-status")).toHaveText(/^Saved \d/, {
      timeout: 15_000,
    });

    await drawer.getByRole("button", { name: "Close" }).click();
    await expect(drawer).toHaveCount(0);
    await expect(add).toBeFocused();

    // Remove from the row's menu, then take it back.
    await page.getByRole("button", { name: /^Actions for / }).last().click();
    await page.getByRole("menuitem", { name: "Remove", exact: true }).click();
    await expect(page.getByTestId("exercise-row")).toHaveCount(2);
    await page.locator(".ui-toast").getByRole("button", { name: "Undo" }).click();
    await expect(page.getByTestId("exercise-row")).toHaveCount(3);
  });

  test("Every day counts only every-day meals, and every food row lays out the same", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const diet = await ownTemplate("nutrition", "Demo Indian meals");
    const everyDay = [0, 1, 2, 3, 4, 5, 6];
    const meals = (diet.content.mealPrescriptions as Array<Record<string, unknown>>).slice(0, 2);
    const mixed = await api<Template>("POST", "/templates", {
      title: `${diet.title} (calories scope)`,
      templateType: "nutrition",
      content: {
        workoutDays: [],
        mealPrescriptions: [
          { ...meals[0]!, applicableWeekdays: everyDay },
          { ...meals[1]!, applicableWeekdays: [1, 2, 3, 4, 5] },
        ],
      },
    });
    for (const [width, height] of [
      [1440, 900],
      [1180, 820],
      [1024, 1366],
    ] as const) {
      await page.setViewportSize({ width, height });
      const label = `${width}x${height}`;

      // The weekday-only meal is listed but left out of the day's total.
      await openTemplate(page, "diets", mixed.id);
      await expect(page.getByRole("tablist", { name: "Meals" }).getByRole("tab")).toHaveCount(2);
      await expect(page.getByTestId("tiles-every-day-note")).toHaveText(
        "Counts the meals that apply every day.",
      );

      // Every food row: quantity, serving, energy and the menu on one line.
      const rows = await page.getByTestId("food-row").evaluateAll((items) =>
        items.map((row) => {
          const middle = (selector: string) => {
            const box = row.querySelector(selector)?.getBoundingClientRect();
            return box ? box.top + box.height / 2 : null;
          };
          const at = [".pb-in", ".pb-serving, .pb-serving-one", ".overflow-menu-trigger"].map(middle);
          return at.every((y) => y !== null && Math.abs(y - at[0]!) <= 4);
        }),
      );
      expect(rows.length, `${label} food rows`).toBeGreaterThan(0);
      expect(rows, `${label} one line each`).not.toContain(false);

      await page.getByRole("button", { name: "Meal settings" }).click();
      await expect(page.getByRole("combobox", { name: "Time" })).toBeVisible();
      await expect(page.getByRole("checkbox", { name: "Sun" })).toBeVisible();
      await expect(cell(page, "Swaps allowed")).toBeVisible();
      await shot(page, `diet-every-day-${label}.png`);
    }
  });

  test("the browser's Back keeps a value typed a moment before", async ({ page }) => {
    const workout = await ownTemplate("workout", "Demo strength block");
    const copyId = await shortCopy(workout, "workout");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/templates/workouts/${copyId}`);
    await expect(page.getByTestId("screen-template-view")).toBeVisible({ timeout: 30_000 });
    // In the app, as a trainer gets there: Back is then a step, not a page load.
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await expect(page.getByTestId("screen-TW-13")).toBeVisible();
    const rest = page.getByRole("textbox", { name: /^Rest for / }).first();
    await rest.fill("105");
    const saved = page.waitForResponse(
      (res) => res.request().method() === "PUT" && res.url().includes(copyId),
      { timeout: 15_000 },
    );
    await page.goBack();
    expect((await saved).ok()).toBe(true);
    await openTemplate(page, "workouts", copyId);
    await expect(page.getByRole("textbox", { name: /^Rest for / }).first()).toHaveValue("105 s");
  });

  test("client plan builder: training and nutrition on one page", async ({ page }) => {
    test.setTimeout(120_000);
    const token = await apiToken();
    const clients = unwrap<{
      items: Array<{ relationshipId: string | null; traineeDisplayName: string }>;
    }>(
      await fetch(`${API}/clients?limit=50`, {
        headers: { Authorization: `Bearer ${token}` },
      }).then((r) => r.json()),
    );
    const rohan = clients.items.find((item) => /rohan/i.test(item.traineeDisplayName));
    expect(rohan?.relationshipId).toBeTruthy();
    await page.setViewportSize({ width: 1440, height: 900 });
    await discardDraftIfAny(page, rohan!.relationshipId!);
    await page.locator(".ui-btn", { hasText: /^Adjust plan$/ }).click();
    await expect(page.getByTestId("screen-TW-13")).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole("link", { name: `${rohan!.traineeDisplayName}'s plan` }),
    ).toBeVisible();
    await libraryLoaded(page);
    await expectOneScroll(page, "client workout");
    await expect(page.getByTestId("builder-version-pill")).toHaveText(/^Draft · v\d+$/);
    await expectWeekFits(page, "client workout");
    await shot(page, "client-plan-workout-1440x900.png");

    await page.getByRole("radio", { name: "Nutrition" }).click();
    await expect(page.getByTestId("screen-TW-14")).toBeVisible();
    await expect(page.getByTestId("day-total-bar")).toBeVisible();
    await libraryLoaded(page);
    await expectOneScroll(page, "client nutrition");
    await shot(page, "client-plan-nutrition-1440x900.png");

    // The same meals every day: nothing to tell apart. Take breakfast off the rest days and
    // training and rest days can each be looked at.
    await expect(page.getByTestId("meal-day-tabs")).toHaveCount(0);
    const meals = page.getByRole("tablist", { name: "Meals" }).getByRole("tab");
    const all = await meals.count();
    await page.getByRole("button", { name: "Meal settings" }).click();
    for (const day of ["Wed", "Fri", "Sun"]) {
      await page.getByRole("checkbox", { name: day }).uncheck();
    }
    const dayRow = page.getByTestId("meal-day-tabs");
    await expect(dayRow.getByRole("radio")).toHaveText(["Every day", "Training days", "Rest days"]);
    await dayRow.getByRole("radio", { name: "Rest days" }).click();
    await expect(meals).toHaveCount(all - 1);
    await dayRow.getByRole("radio", { name: "Training days" }).click();
    await expect(meals).toHaveCount(all);

    // Leave no draft behind for later specs.
    await discardDraftIfAny(page, rohan!.relationshipId!);
  });
});
