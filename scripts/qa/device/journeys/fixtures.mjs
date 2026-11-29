// Per-run fixtures for the device journeys (journey.mjs setup). Each journey run gets a
// brand-new trainee, built through the same API calls the product makes (AGENTS.md
// "Tests": no test-only domain shortcuts): the demo trainer Rahul invites a fresh email,
// the client accepts with a password and the invite OTP proof from the local dev mail
// sink, and, where the journey needs a coaching-ready client, submits the intake, which
// Rahul reviews, configures, activates and gives a published plan. Nothing a previous
// run (or the shared demo seed) left behind can satisfy a journey's checks: every value
// the verifier looks for belongs to a relationship that did not exist before this run.
//
// Local API only: the dev mail sink answers on ENVIRONMENT=local and nowhere else.
import { createHmac, randomBytes, randomUUID } from "node:crypto";

export const TRAINER_EMAIL = "rahul.coach@demo.fitbud.test";
export const TIMEZONE = "Asia/Kolkata";
/** The trainer's short intake (seed: "Quick intake — returning client", 5 questions, 2 steps). */
export const INTAKE_TEMPLATE_NAME = "Quick intake — returning client";
/** The trainer's own weekly check-in form (seed: cf1, latest version). */
export const CHECKIN_TEMPLATE_NAME = "Weekly coaching check-in";

const FIRST_NAMES = ["Asha", "Neel", "Ira", "Kabir", "Tara", "Veer", "Mira", "Dev"];

/**
 * The fresh client's password: derived from the client's email and a key that exists only
 * in the environment of one device job (run-gate.sh makes it, JOURNEY_KEY), so setup and
 * verify agree on it without writing it anywhere. A throwaway local account on a runner
 * that is destroyed after the job; still never written to a file.
 */
export function clientPassword(email, key) {
  if (!key) throw new Error("JOURNEY_KEY is not set");
  return `Jr-${createHmac("sha256", key).update(email).digest("hex").slice(0, 20)}`;
}

/** Six upper-case letters/digits without look-alikes: the run's marker. */
export function runCode(bytes = randomBytes(6)) {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join("");
}

/**
 * A measurement value with exactly one decimal that is not zero, so the app shows and
 * stores it exactly as typed ("73.4", never "73" for 73.0): low..high-1, .1 to .9.
 */
export function oneDecimal(low, high, bytes = randomBytes(2)) {
  const whole = low + (bytes[0] % (high - low));
  const tenth = 1 + (bytes[1] % 9);
  return Number(`${whole}.${tenth}`);
}

/** "Sun 29 Nov": the app's civil-date label (formatCivilDate) for a YYYY-MM-DD date. */
export function civilLabel(localDate) {
  const [y, m, d] = localDate.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][date.getUTCDay()];
  const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1];
  return `${day} ${d} ${month}`;
}

/** YYYY-MM-DD in the client's timezone for a server timestamp (honours a pinned API clock). */
export function localDateOf(serverIso, timeZone = TIMEZONE) {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(serverIso));
}

async function templateIdByName(api, trainerToken, kind, name) {
  const base = kind === "onboarding" ? "/onboarding/form-templates" : "/checkins/form-templates";
  let cursor = null;
  for (let page = 0; page < 10; page++) {
    const q = `?scope=mine&limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
    const list = await api.call("GET", `${base}${q}`, { token: trainerToken, role: "trainer" });
    const hit = (list?.items ?? []).find((t) => t.name === name);
    if (hit) return hit.id;
    cursor = list?.nextCursor;
    if (!cursor) break;
  }
  throw new Error(`the trainer has no ${kind} form named "${name}" (local demo seed)`);
}

/**
 * Rahul invites a fresh email with his short intake; the client accepts with a password
 * and the OTP proof. Returns the account with its intake still to do.
 */
export async function inviteAndAccept(api, { trainerToken, key, code, label }) {
  const first = FIRST_NAMES[code.charCodeAt(0) % FIRST_NAMES.length];
  // A surname no demo client has (letters only, from the run code), so a flow finds this
  // client's row by name alone and reruns never collide.
  const letters = [...code].map((c) => "abcdefghijklmnopqrstuvwxyz"[c.charCodeAt(0) % 26]).join("");
  const displayName = `${first} ${letters[0].toUpperCase()}${letters.slice(1)}`;
  const email = `j${label.toLowerCase()}.${code.toLowerCase()}.${Date.now().toString(36)}@demo.fitbud.test`;
  const password = clientPassword(email, key);
  const intakeTemplateId = await templateIdByName(api, trainerToken, "onboarding", INTAKE_TEMPLATE_NAME);
  const invite = await api.call("POST", "/invitations", {
    token: trainerToken,
    role: "trainer",
    body: {
      recipientEmail: email,
      recipientDisplayName: displayName,
      sendEmail: true,
      onboardingFormTemplateId: intakeTemplateId,
    },
  });
  await api.call("POST", "/auth/otp/start", { body: { identifier: email, purpose: "invite" } });
  const otp = await api.devMailCode(email);
  const proof = await api.call("POST", "/auth/otp/verify", {
    body: { identifier: email, purpose: "invite", code: otp },
  });
  const accepted = await api.call("POST", "/invitations/accept", {
    body: { token: invite.token, password, otpProof: proof.otpProof, displayName, timezone: TIMEZONE },
  });
  return {
    email,
    displayName,
    firstName: first,
    relationshipId: accepted.relationshipId,
    traineeUserId: accepted.userId,
    traineeToken: accepted.token,
    createdAt: invite.createdAt,
  };
}

/**
 * From an accepted invite to active coaching with a published plan and today's meals:
 * the client submits the short intake, Rahul marks it coaching-ready, configures weekly
 * check-ins, activates and publishes a plan whose meals open at midnight.
 */
export async function makeCoachingActive(api, client, { trainerToken }) {
  const rid = client.relationshipId;
  const t = { token: client.traineeToken, role: "trainee" };
  const r = { token: trainerToken, role: "trainer" };
  await api.call("PUT", `/onboarding/relationships/${rid}/draft`, {
    ...t,
    body: {
      expectedVersion: 0,
      answers: {
        what_changed: "New job, more desk time. Want to get back to training.",
        weight_kg: 76,
        days_per_week: 3,
        goal_now: "consistency",
      },
    },
  });
  await api.call("POST", `/onboarding/relationships/${rid}/submit`, { ...t, body: { expectedVersion: 1 } });
  await api.call("POST", `/onboarding/relationships/${rid}/review`, { ...r, body: { outcome: "coaching_ready" } });
  await api.call("PUT", `/configurations/relationships/${rid}/draft`, {
    ...r,
    body: {
      expectedVersion: 0,
      goalShort: "Build a routine",
      workout: { sessionsPerWeek: 3, completionWindowHours: 24 },
      nutrition: { mealsPerDay: 2, confirmationWindowHours: 24, photoRequirement: "none" },
      checkin: { cadence: "weekly", dueWindowHours: 48 },
      tracking: { requireBodyWeight: false, requireProgressPhotos: false, requireSessionRpe: false },
    },
  });
  await api.call("POST", `/configurations/relationships/${rid}/configure`, { ...r, body: { expectedVersion: 1 } });
  await api.call("POST", `/configurations/relationships/${rid}/activate`, { ...r, body: { expectedVersion: 1 } });

  const meal = (order, name, mealType) => ({
    id: randomUUID(),
    order,
    name,
    mealType,
    applicableWeekdays: [0, 1, 2, 3, 4, 5, 6],
    localTime: "00:00",
    scheduleHint: name,
    instructions: "Home-cooked, as usual",
    photoRequired: false,
  });
  const plan = await api.call("POST", `/plans/relationships/${rid}`, {
    ...r,
    body: {
      title: "Routine foundation",
      content: {
        workoutDays: [{ id: randomUUID(), order: 1, name: "Day A", exercises: [] }],
        mealPrescriptions: [meal(1, "Breakfast", "breakfast"), meal(2, "Lunch", "lunch")],
      },
    },
  });
  await api.call("POST", `/plans/${plan.plan.id}/versions/${plan.version.id}/publish`, {
    ...r,
    body: { expectedRecordVersion: plan.version.recordVersion, mode: "immediate" },
  });
  const today = localDateOf(client.createdAt);
  await api.call("POST", `/meals/relationships/${rid}/assignments/generate`, {
    ...r,
    body: { fromDate: today, toDate: today },
  });
  return { ...client, today };
}

/** Rahul schedules today's weekly check-in for the client with his own check-in form. */
export async function scheduleCheckinToday(api, client, { trainerToken }) {
  const r = { token: trainerToken, role: "trainer" };
  const templateId = await templateIdByName(api, trainerToken, "checkin", CHECKIN_TEMPLATE_NAME);
  const detail = await api.call("GET", `/checkins/form-templates/${templateId}`, r);
  const latest = [...(detail?.versions ?? [])].sort((a, b) => b.version - a.version)[0];
  if (!latest) throw new Error(`"${CHECKIN_TEMPLATE_NAME}" has no version`);
  const scheduled = await api.call("POST", `/checkins/relationships/${client.relationshipId}/schedule`, {
    ...r,
    body: { localDate: client.today, checkinFormVersionId: latest.id },
  });
  return { checkinId: scheduled.checkin.id, checkinFormVersionId: latest.id };
}

/**
 * The fixture for one journey run. Returns { fixture, env }: `fixture` is kept next to
 * the run's results (no token is written), `env` is passed to the journey's Maestro
 * flows as -e KEY=VALUE.
 */
export async function setupJourney(api, journey, { platform, theme, trainerPassword, key, code = runCode() }) {
  const trainerToken = await api.login(TRAINER_EMAIL, trainerPassword);
  const label = journey.toUpperCase();
  const client = await inviteAndAccept(api, { trainerToken, key, code, label });
  const base = {
    journey,
    platform,
    theme,
    code,
    email: client.email,
    displayName: client.displayName,
    firstName: client.firstName,
    relationshipId: client.relationshipId,
    traineeUserId: client.traineeUserId,
    createdAt: client.createdAt,
  };
  const env = {
    J_EMAIL: client.email,
    J_PASSWORD: clientPassword(client.email, key),
    J_NAME: client.displayName,
    J_FIRST: client.firstName,
    J_CODE: code,
  };

  if (journey === "F01") {
    // Intake answers the flow types, each unique to this run.
    const fixture = {
      ...base,
      expected: {
        whatChanged: `Back after a break ${code}`,
        weightKg: oneDecimal(55, 95),
        newInjuries: `Left knee twinge ${code}`,
        daysPerWeek: 4,
        goalNow: "strength",
        goalLabel: "Get stronger",
      },
    };
    Object.assign(env, {
      J_WHAT_CHANGED: fixture.expected.whatChanged,
      J_WEIGHT: String(fixture.expected.weightKg),
      J_INJURIES: fixture.expected.newInjuries,
      J_DAYS: String(fixture.expected.daysPerWeek),
      J_GOAL_LABEL: fixture.expected.goalLabel,
    });
    return { fixture, env };
  }

  const active = await makeCoachingActive(api, client, { trainerToken });
  base.today = active.today;
  if (journey === "F10") {
    const fixture = { ...base, expected: { weightKg: oneDecimal(55, 95), waistCm: oneDecimal(70, 100) } };
    Object.assign(env, { J_WEIGHT: String(fixture.expected.weightKg), J_WAIST: String(fixture.expected.waistCm) });
    return { fixture, env };
  }
  if (journey === "F11") {
    const scheduled = await scheduleCheckinToday(api, active, { trainerToken });
    const fixture = {
      ...base,
      checkinId: scheduled.checkinId,
      checkinFormVersionId: scheduled.checkinFormVersionId,
      expected: {
        wellbeing: `Steady week, walked daily ${code}`,
        reply: `Great work, keep the walks going ${code}`,
        dateLabel: civilLabel(active.today),
      },
    };
    Object.assign(env, {
      J_WELLBEING: fixture.expected.wellbeing,
      J_REPLY: fixture.expected.reply,
      J_DATE_LABEL: fixture.expected.dateLabel,
    });
    return { fixture, env };
  }
  throw new Error(`unknown journey ${journey}`);
}
