import { useEffect, useState, type FormEvent } from "react";
import { ChevronDown } from "lucide-react";
import type { CheckinCadence, MealPhotoRequirement } from "@fitbud/contracts";
import { COACHING_CONFIGURATION_DEFAULTS } from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/ui/Button";
import { Checkbox } from "../../components/ui/Field";
import { readHomeUpdates, writeHomeUpdates } from "../../lib/homePrefs";
import {
  GOAL_SHORT_MAX,
  readCoachingDefaults,
  writeCoachingDefaults,
  type CoachingDefaults,
} from "../../lib/coachingDefaults";
import { LeaveDialog } from "../../components/LeaveDialog";
import { useLeaveGuard } from "../../components/form-builder/useLeaveGuard";
import { SettingsCard, SettingsRow } from "./SettingsLayout";

const CADENCES: Array<{ value: CheckinCadence; label: string }> = [
  { value: "weekly", label: "Weekly" },
  { value: "biweekly", label: "Fortnightly" },
  { value: "monthly", label: "Monthly" },
];

const PHOTO_OPTIONS: Array<{ value: MealPhotoRequirement; label: string }> = [
  { value: "none", label: "Not required" },
  { value: "selected_meals", label: "Selected meals" },
  { value: "all_meals", label: "Every meal" },
];

const BASE: CoachingDefaults = {
  goalShort: "",
  cadence: COACHING_CONFIGURATION_DEFAULTS.checkin.cadence as CheckinCadence,
  requireSessionRpe: COACHING_CONFIGURATION_DEFAULTS.tracking.requireSessionRpe,
  photoRequirement: COACHING_CONFIGURATION_DEFAULTS.nutrition
    .photoRequirement as MealPhotoRequirement,
  requireBodyWeight: COACHING_CONFIGURATION_DEFAULTS.tracking.requireBodyWeight,
};

export function CoachingDefaultsPage() {
  const { me } = useAuth();
  const userId = me?.userId ?? "anonymous";
  const [values, setValues] = useState<CoachingDefaults>(BASE);
  const [saved, setSaved] = useState<CoachingDefaults>(BASE);
  const guard = useLeaveGuard(JSON.stringify(values) !== JSON.stringify(saved));
  const [toast, setToast] = useState<string | null>(null);
  const [homeUpdates, setHomeUpdates] = useState(true);
  const [homeToast, setHomeToast] = useState<string | null>(null);

  useEffect(() => {
    const stored = { ...BASE, ...readCoachingDefaults(userId) };
    setValues(stored);
    setSaved(stored);
    setHomeUpdates(readHomeUpdates(userId));
  }, [userId]);

  function save(event: FormEvent) {
    event.preventDefault();
    writeCoachingDefaults(userId, values);
    setSaved(values);
    setToast("Defaults saved.");
    window.setTimeout(() => setToast(null), 4000);
  }

  function saveHomeUpdates(on: boolean) {
    setHomeUpdates(on);
    writeHomeUpdates(userId, on);
    setHomeToast(on ? "Recent changes shown on Home." : "Recent changes hidden on Home.");
  }

  return (
    <div className="settings-stack" data-testid="screen-settings-defaults">
    <form onSubmit={save}>
      <SettingsCard
        title="Coaching defaults"
        aside="For new clients only"
        footer={
          <>
            <span className="settings-saved" role="status">
              {toast ?? "Clients you have already set up keep their own settings."}
            </span>
            <span className="sp" />
            <Button type="submit">Save defaults</Button>
          </>
        }
      >
        <SettingsRow label="Goal" help="A short starting goal you can change for each client">
          <label className="ui-input">
            <input
              type="text"
              maxLength={GOAL_SHORT_MAX}
              aria-label="Goal"
              value={values.goalShort}
              onChange={(e) => setValues({ ...values, goalShort: e.target.value })}
            />
          </label>
        </SettingsRow>
        <SettingsRow label="Check-in frequency" help="The date of each check-in is still set per client">
          <div className="ui-select settings-select">
            <select
              className="settings-native-select"
              aria-label="Check-in frequency"
              value={values.cadence}
              onChange={(e) =>
                setValues({ ...values, cadence: e.target.value as CheckinCadence })
              }
            >
              {CADENCES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
            <ChevronDown className="ui-i" strokeWidth={1.75} aria-hidden />
          </div>
        </SettingsRow>
        <SettingsRow label="Meal photos">
          <div className="ui-select settings-select">
            <select
              className="settings-native-select"
              aria-label="Meal photos"
              value={values.photoRequirement}
              onChange={(e) =>
                setValues({
                  ...values,
                  photoRequirement: e.target.value as MealPhotoRequirement,
                })
              }
            >
              {PHOTO_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <ChevronDown className="ui-i" strokeWidth={1.75} aria-hidden />
          </div>
        </SettingsRow>
        <SettingsRow label="Effort and measurements">
          <Checkbox
            checked={values.requireSessionRpe}
            onChange={(on) => setValues({ ...values, requireSessionRpe: on })}
          >
            Ask for effort after workouts
          </Checkbox>
          <Checkbox
            checked={values.requireBodyWeight}
            onChange={(on) => setValues({ ...values, requireBodyWeight: on })}
          >
            Ask for body weight in check-ins
          </Checkbox>
        </SettingsRow>
      </SettingsCard>
    </form>
    <SettingsCard title="Home updates" aside="Only on this browser">
      <SettingsRow label="Recent changes" help="Changed sets, skipped sessions and meal changes">
        <Checkbox checked={homeUpdates} onChange={saveHomeUpdates}>
          Show recent changes on Home
        </Checkbox>
        {homeToast ? (
          <span className="settings-saved" role="status">
            {homeToast}
          </span>
        ) : null}
      </SettingsRow>
    </SettingsCard>
      <LeaveDialog guard={guard}>Your new defaults are not saved yet.</LeaveDialog>
    </div>
  );
}
