// What each device journey must have left on the server, checked from the API's side,
// never from the app's screens (journey.mjs verify). The checks are pure functions of
// what the API answered, so the unit tests feed them a missing, a duplicated and a
// misfiled record and see them fail (journeys.test.mjs).
//
// Each verifier returns a list of checks: { name, ok, detail }. A journey passes only
// when every check is ok.

function check(name, ok, detail = "") {
  return { name, ok: Boolean(ok), detail };
}

const near = (a, b) => typeof a === "number" && typeof b === "number" && Math.abs(a - b) < 1e-9;

/**
 * F10, offline logging. `measurements` are the API's answers for the fixture's
 * relationship: `asTrainer` (Rahul, GET /progress/relationships/:id/measurements) and
 * `asTrainee` (the client, same route). `offline` is what the harness recorded around the
 * device-offline flow (network.sh probe): phases before / offline-start / offline-end /
 * after, and `onlineAt`, when the device came back.
 */
export function verifyOfflineLogging({ fixture, asTrainer, asTrainee, offline }) {
  const { relationshipId, traineeUserId } = fixture;
  const { weightKg, waistCm } = fixture.expected;
  const checks = [];
  const mine = (m) => m.coachingRelationshipId === relationshipId && m.traineeUserId === traineeUserId;
  const sets = [
    ["weight", "body_weight_kg", weightKg, "kg"],
    ["waist", "waist_cm", waistCm, "cm"],
  ];
  const items = asTrainer ?? [];
  for (const [label, type, value, unit] of sets) {
    const sameValue = items.filter((m) => m.type === type && near(m.value, value));
    const ours = sameValue.filter(mine);
    const misfiled = sameValue.filter((m) => !mine(m));
    checks.push(
      check(
        `${label} ${value} ${unit} saved exactly once on ${fixture.displayName}`,
        ours.length === 1 && misfiled.length === 0,
        ours.length === 0
          ? misfiled.length
            ? `found ${misfiled.length} on another trainee or relationship, none on this one`
            : "not on the server"
          : ours.length > 1
            ? `saved ${ours.length} times`
            : misfiled.length
              ? `also on another trainee or relationship (${misfiled.length})`
              : `id ${ours[0].id}`,
      ),
    );
    if (ours.length === 1) {
      checks.push(check(`${label} was logged by the client`, ours[0].source === "trainee_entry", `source ${ours[0].source}`));
    }
    const theirs = (asTrainee ?? []).filter((m) => m.type === type && near(m.value, value) && mine(m));
    checks.push(
      check(
        `the client's own read shows the same ${label} once`,
        ours.length === 1 && theirs.length === 1 && theirs[0].id === ours[0].id,
        `${theirs.length} on the client's read`,
      ),
    );
  }
  const others = items.filter(mine).filter(
    (m) => !sets.some(([, type, value]) => m.type === type && near(m.value, value)),
  );
  checks.push(
    check(
      "nothing else was saved on this fresh relationship",
      others.length === 0,
      others.length ? `${others.length} other measurement(s): ${others.map((m) => `${m.type} ${m.value}`).join(", ")}` : "",
    ),
  );

  // The device was really offline while the client logged, and the logs reached the
  // server only after it came back.
  const p = offline?.probes ?? {};
  const probe = (phase, want) => {
    const got = p[phase];
    const ok = got ? got.reachable === want : false;
    const what = got ? `${got.reachable ? "reachable" : "unreachable"} (${got.method}${got.detail ? `: ${got.detail}` : ""})` : "no probe recorded";
    return check(`API ${want ? "reachable" : "unreachable"} from the device ${phase.replace("-", " ")}`, ok, what);
  };
  checks.push(probe("before", true), probe("offline-start", false), probe("offline-end", false), probe("after", true));
  if (fixture.platform === "android") {
    const airplane = p["offline-start"]?.airplaneMode;
    checks.push(check("Android airplane mode was on while offline", airplane === "1", `airplane_mode_on=${airplane ?? "unknown"}`));
  }
  const onlineAt = offline?.onlineAt ? Date.parse(offline.onlineAt) : NaN;
  for (const [label, type, value] of sets) {
    const ours = items.filter((m) => m.type === type && near(m.value, value) && mine(m));
    if (ours.length !== 1) continue;
    const created = Date.parse(ours[0].createdAt);
    // Server clock and harness clock are the same machine; 5 s covers the probe's own timing.
    checks.push(
      check(
        `${label} reached the server only after the device was back online`,
        Number.isFinite(onlineAt) && Number.isFinite(created) && created >= onlineAt - 5000,
        `server createdAt ${ours[0].createdAt}, online at ${offline?.onlineAt ?? "unknown"}`,
      ),
    );
  }
  return checks;
}

/**
 * F01, intake. `response` is Rahul's read of the client's intake
 * (GET /onboarding/relationships/:id as the trainer), `relationships` his client list
 * (GET /relationships), `ownResponse` the client's own read of the same intake.
 */
export function verifyIntake({ fixture, response, relationships, ownResponse }) {
  const e = fixture.expected;
  const checks = [];
  checks.push(check("the trainer sees the intake as submitted", response?.status === "submitted", `status ${response?.status ?? "none"}`));
  checks.push(check("it was submitted once, with a time", Boolean(response?.submittedAt), `submittedAt ${response?.submittedAt ?? "none"}`));
  const a = response?.answers ?? {};
  const answer = (name, key, want) =>
    check(`${name} is exactly what was typed`, typeof want === "number" ? near(a[key], want) : a[key] === want, `${JSON.stringify(a[key])}`);
  checks.push(
    answer("what changed", "what_changed", e.whatChanged),
    answer("current weight", "weight_kg", e.weightKg),
    answer("injuries", "new_injuries", e.newInjuries),
    answer("training days", "days_per_week", e.daysPerWeek),
    answer("main goal", "goal_now", e.goalNow),
  );
  checks.push(
    check(
      "the answers belong to this client's relationship",
      response?.coachingRelationshipId === fixture.relationshipId && response?.traineeUserId === fixture.traineeUserId,
      `relationship ${response?.coachingRelationshipId ?? "none"}`,
    ),
  );
  const row = (relationships ?? []).find((r) => r.id === fixture.relationshipId);
  checks.push(
    check(
      "the trainer's client list shows the client waiting for review",
      row?.onboardingStatus === "onboarding_submitted",
      row ? `onboardingStatus ${row.onboardingStatus}` : "client not in the trainer's list",
    ),
  );
  checks.push(
    check(
      "the client's own read agrees (submitted, same answers)",
      ownResponse?.status === "submitted" && ownResponse?.version === response?.version,
      `status ${ownResponse?.status ?? "none"}, version ${ownResponse?.version ?? "none"}`,
    ),
  );
  return checks;
}

/**
 * F01 checkpoint, between its two flows (after the client left the intake mid-way with
 * Android back or the ✕, before the app is reopened). Rahul's read of the intake must be
 * a draft that already holds step 2's answer: only the leave-the-step save can have sent
 * it (Continue saved step 1 before it was typed; nothing else has saved since), so this
 * proves that save itself. The goal, not yet answered, must be absent.
 */
export function verifyIntakeDraft({ fixture, response }) {
  const e = fixture.expected;
  const a = response?.answers ?? {};
  return [
    check("checkpoint: the intake is still a draft after leaving it mid-way", response?.status === "draft", `status ${response?.status ?? "none"}`),
    check(
      "checkpoint: step 2's training days, typed before back / ✕, were saved by leaving the step",
      near(a.days_per_week, e.daysPerWeek),
      `days_per_week ${JSON.stringify(a.days_per_week)}`,
    ),
    check(
      "checkpoint: step 1's answers are on the server as typed",
      a.what_changed === e.whatChanged && near(a.weight_kg, e.weightKg) && a.new_injuries === e.newInjuries,
      `${JSON.stringify(a.what_changed)}, ${JSON.stringify(a.weight_kg)}, ${JSON.stringify(a.new_injuries)}`,
    ),
    check("checkpoint: the unanswered goal is not there yet", a.goal_now === undefined, `goal_now ${JSON.stringify(a.goal_now)}`),
  ];
}

/**
 * F11, weekly check-in. `checkin` is Rahul's read of the scheduled check-in
 * (GET /checkins/:id), `list` the relationship's check-ins (GET
 * /checkins/relationships/:id), `own` the client's read of the same check-in.
 */
export function verifyCheckin({ fixture, checkin, list, own }) {
  const e = fixture.expected;
  const checks = [];
  checks.push(check("the check-in is the one scheduled for this run", checkin?.id === fixture.checkinId && checkin?.coachingRelationshipId === fixture.relationshipId, `id ${checkin?.id ?? "none"}`));
  checks.push(check("its status is reviewed", checkin?.status === "reviewed", `status ${checkin?.status ?? "none"}`));
  const answers = checkin?.answers ?? {};
  const hits = Object.entries(answers).filter(([, v]) => typeof v === "string" && v.includes(fixture.code));
  checks.push(
    check(
      "the client's answer carries this run's marker",
      hits.length === 1 && hits[0][1] === e.wellbeing,
      hits.length ? hits.map(([k, v]) => `${k}=${JSON.stringify(v)}`).join("; ") : "marker not in the answers",
    ),
  );
  checks.push(check("the coach's review holds the reply", checkin?.review?.notes === e.reply, `notes ${JSON.stringify(checkin?.review?.notes ?? null)}`));
  const withMarker = (list ?? []).filter((c) => Object.values(c.answers ?? {}).some((v) => typeof v === "string" && v.includes(fixture.code)));
  checks.push(check("exactly one check-in on the relationship carries the marker", withMarker.length === 1, `${withMarker.length} found`));
  checks.push(
    check(
      "the client's own read shows it reviewed, with the reply",
      own?.status === "reviewed" && own?.review?.notes === e.reply,
      `status ${own?.status ?? "none"}`,
    ),
  );
  return checks;
}

/**
 * The flows part of a journey: every one of its flows ran (none dropped by a filter or
 * skipped after an earlier failure) and passed.
 */
export function verifyFlows({ journeyFlows, ran }) {
  const byFlow = new Map((ran ?? []).map((r) => [r.flow, r]));
  return journeyFlows.map((flow) => {
    const r = byFlow.get(flow);
    const detail = !r
      ? "did not run: not in this run's selection (a roles filter, a glob or a missing file)"
      : r.exit === 0
        ? "passed"
        : r.skipped
          ? `skipped: ${r.skipped}`
          : `failed (exit ${r.exit})`;
    return check(`flow ${flow.replace(/^.*\//, "")}`, r && r.exit === 0, detail);
  });
}
