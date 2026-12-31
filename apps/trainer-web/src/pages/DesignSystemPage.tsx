import {
  AlertCircle,
  Check,
  ChevronDown,
  Dumbbell,
  LayoutGrid,
  ListChecks,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  User,
  Utensils,
} from "lucide-react";
import { useState } from "react";
import { Button } from "../components/ui/Button";
import { Chip } from "../components/ui/Chip";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { EmptyState } from "../components/ui/EmptyState";
import { ErrorState, OfflineBanner } from "../components/ui/ErrorState";
import {
  Checkbox,
  DateInput,
  Field,
  Radio,
  SelectInput,
  TextInput,
} from "../components/ui/Field";
import type { ReactNode } from "react";
import { InfoTip } from "../components/ui/InfoTip";
import { LibraryThumb } from "../components/ui/LibraryThumb";
import { LoadingState } from "../components/ui/LoadingState";
import { LogoLoader } from "../components/ui/LogoLoader";
import { LogoLockup } from "../components/ui/LogoLockup";
import { Modal, ModalCancel } from "../components/ui/Modal";
import { Pill } from "../components/ui/Pill";
import { Seg } from "../components/ui/Seg";
import { Steps } from "../components/ui/Steps";
import { Tabs } from "../components/ui/Tabs";
import { TimeInput } from "../components/ui/TimeInput";
import { Toast } from "../components/ui/Toast";
import { Toggle } from "../components/ui/Toggle";

/**
 * Every shared part on one page, for whoever builds the next screen. Local only: /__ds.
 * The rules that go with them are in docs/design/WEB-STYLE.md.
 */
export function DesignSystemPage() {
  const [range, setRange] = useState("6wk");
  const [tab, setTab] = useState("all");
  const [visible, setVisible] = useState(true);
  const [unchecked, setUnchecked] = useState(false);
  const [nudge, setNudge] = useState<"push" | "note">("push");
  const [reminders, setReminders] = useState(true);
  const [off, setOff] = useState(false);
  const [name, setName] = useState("Strength foundations");
  const [method, setMethod] = useState("upi");
  const [starts, setStarts] = useState("2026-11-23");
  const [time, setTime] = useState("19:00");
  const [open, setOpen] = useState<"form" | "confirm" | null>(null);

  return (
    <div className="ds-sheet" data-testid="screen-W-00">
      <div className="ds-sheet-inner">
        <div className="ds-head">
          <LogoLockup />
          <span className="ui-t-meta">Trainer web parts · rules in docs/design/WEB-STYLE.md</span>
        </div>
        <p className="ui-t-meta ds-lead">
          Every control below is a shared part. Nothing in the app has the browser’s own look.
        </p>
        <div className="ds-cols">
          <section className="ui-card ds-section">
            <div className="ui-card-h">
              <h2>Type scale</h2>
              <span className="ui-t-meta">8 steps, DM Sans, tabular digits</span>
            </div>
            <TypeRow label="KPI 28/32 · 700" sample={<span className="ui-t-kpi">64.2 kg</span>} />
            <TypeRow label="Title 28/34 · 700" sample={<span className="ui-t-title">Ananya Bose</span>} />
            <TypeRow label="Modal title 20/28 · 700" sample={<span className="ui-t-modal">Use template for a client</span>} />
            <TypeRow label="Card title 17/24 · 700" sample={<span className="ui-t-h2">This week</span>} />
            <TypeRow label="Row / label 14/20 · 600" sample={<span className="ui-t-h3">Beginner home · no equipment</span>} />
            <TypeRow label="Body 14/20 · 400" sample={<span className="ui-t-body">Lower A on Tue was not logged.</span>} />
            <TypeRow label="Meta 13/18 · 400 ink3" sample={<span className="ui-t-meta">Workout · 3 days a week</span>} />
            <TypeRow label="Caption 12/16 · 600" sample={<span className="ui-t-cap">Published · axis · table head</span>} />
          </section>

          <section className="ui-card ds-section">
            <div className="ui-card-h">
              <h2>Buttons</h2>
              <span className="ui-t-meta">one primary per view; never coral</span>
            </div>
            <div className="ds-row">
              <Button>
                <Plus className="ui-i" strokeWidth={1.75} aria-hidden /> New template
              </Button>
              <Button variant="secondary">Cancel</Button>
              <Button variant="quiet">Review</Button>
              <Button variant="ghost">Show all</Button>
              <Button variant="secondary" icon aria-label="More actions">
                <MoreHorizontal className="ui-i" strokeWidth={1.75} aria-hidden />
              </Button>
            </div>
            <div className="ds-row">
              <Button variant="danger">End coaching</Button>
              <Button variant="danger-quiet">Revoke invite</Button>
              <Button disabled>Saving…</Button>
              <Button size="sm">Small</Button>
              <Button size="lg">Large</Button>
            </div>
          </section>

          <section className="ui-card ds-section">
            <div className="ui-card-h">
              <h2>Segmented control · chips · tabs</h2>
              <span className="ui-t-meta">segment = one value; chip = filter; tab = section</span>
            </div>
            <div className="ds-row">
              <Seg
                aria-label="Range"
                value={range}
                onChange={setRange}
                options={[
                  { value: "6wk", label: "6 wk" },
                  { value: "3mo", label: "3 mo" },
                  { value: "all", label: "All" },
                ]}
              />
              <Chip>
                Owner <b>Anyone</b>
                <ChevronDown className="ui-i" strokeWidth={1.75} aria-hidden />
              </Chip>
              <Chip selected>
                <Check className="ui-i" strokeWidth={1.75} aria-hidden /> Missed
              </Chip>
              <Chip>Pending</Chip>
            </div>
            <Tabs
              aria-label="Template types"
              value={tab}
              onChange={setTab}
              items={[
                { id: "all", label: "All", count: 14 },
                { id: "workouts", label: "Workouts", count: 7 },
                { id: "checkins", label: "Check-ins", count: 1 },
              ]}
            />
          </section>

          <section className="ui-card ds-section">
            <div className="ui-card-h">
              <h2>Form fields</h2>
              <span className="ui-t-meta">44 px on touch screens and in pop-ups</span>
            </div>
            <div className="ds-fields">
              <Field label="Template name" help="Clients see this name.">
                <TextInput value={name} onChange={setName} />
              </Field>
              <Field label="Paid by">
                <SelectInput
                  value={method}
                  onChange={setMethod}
                  options={[
                    { value: "upi", label: "UPI" },
                    { value: "cash", label: "Cash" },
                    { value: "bank", label: "Bank transfer" },
                  ]}
                />
              </Field>
              <Field label="Starts">
                <DateInput value={starts} onChange={setStarts} />
              </Field>
              <Field label="Remind at">
                <TimeInput value={time} onChange={setTime} />
              </Field>
              <Field label="Protein" error="Enter grams per 100 g, up to 100.">
                <TextInput value="120" suffix="g" inputMode="decimal" />
              </Field>
              <Field label="Search" optional>
                <TextInput
                  value=""
                  placeholder="Search clients"
                  icon={<Search className="ui-i" strokeWidth={1.75} aria-hidden />}
                />
              </Field>
            </div>
            <div className="ds-controls ds-row" style={{ marginTop: 16 }}>
              <Checkbox checked={visible} onChange={setVisible}>
                Visible to client
              </Checkbox>
              <Checkbox checked={unchecked} onChange={setUnchecked}>
                Unchecked
              </Checkbox>
              <Radio checked={nudge === "push"} onChange={() => setNudge("push")}>
                Push reminder
              </Radio>
              <Radio checked={nudge === "note"} onChange={() => setNudge("note")}>
                Note only
              </Radio>
              <Toggle checked={reminders} onChange={setReminders}>
                Reminders on
              </Toggle>
              <Toggle checked={off} onChange={setOff}>
                Off
              </Toggle>
            </div>
          </section>

          <section className="ui-card ds-section">
            <div className="ui-card-h">
              <h2>States</h2>
              <span className="ui-t-meta">a word, with a sign where one helps; only what is wrong is red</span>
            </div>
            <div className="ds-row">
              <Pill tone="done" icon={<Check className="ui-i" strokeWidth={2} aria-hidden />}>
                Published
              </Pill>
              <Pill tone="neutral" icon={<Pencil className="ui-i" strokeWidth={2} aria-hidden />}>
                Draft
              </Pill>
              <Pill tone="crit" icon={<AlertCircle className="ui-i" strokeWidth={2} aria-hidden />}>
                Critical
              </Pill>
              <Pill tone="warn">Off plan</Pill>
              <Pill tone="info" icon={<ListChecks className="ui-i" strokeWidth={2} aria-hidden />}>
                To review
              </Pill>
              <Pill tone="coach" icon={<User className="ui-i" strokeWidth={2} aria-hidden />}>
                You
              </Pill>
              <Pill tone="due">Due now</Pill>
            </div>
          </section>

          <section className="ui-card ds-section">
            <div className="ui-card-h">
              <h2>
                Steps
                <InfoTip label="When to use steps">
                  For where something stands. Never a bar with a percentage.
                </InfoTip>
              </h2>
              <LogoLoader />
            </div>
            <Steps
              across
              label="Where the invite stands"
              steps={[
                { key: "sent", title: "Invite emailed", detail: "Thu 31 Dec, 7:07 pm", done: true },
                { key: "joins", title: "Kabir joins", detail: "On their phone.", done: false },
                { key: "intake", title: "You review the intake", done: false },
              ]}
            />
          </section>

          <section className="ui-card ds-section">
            <div className="ui-card-h">
              <h2>Thumbnails · avatars</h2>
            </div>
            <div className="ds-row">
              <span className="ui-thumb">
                <Dumbbell className="ui-i" strokeWidth={1.75} aria-hidden />
              </span>
              <span className="ui-thumb">
                <Utensils className="ui-i" strokeWidth={1.75} aria-hidden />
              </span>
              <span className="ui-thumb">
                <ListChecks className="ui-i" strokeWidth={1.75} aria-hidden />
              </span>
              <LibraryThumb name="Goblet squat" thumbnailUrl={null} />
              <span className="ui-t-meta">Exercise with no drawing: neutral dumbbell tile</span>
            </div>
            <div className="ds-row">
              <span className="ui-av ui-av1">AB</span>
              <span className="ui-av ui-av2">RM</span>
              <span className="ui-av ui-av3">DN</span>
              <span className="ui-av ui-av4">SK</span>
              <span className="ui-av ui-av5">PI</span>
              <span className="ui-av ui-av6">VK</span>
              <span className="ui-av ui-av-coach">RV</span>
              <span className="ui-av-stack">
                <span className="ui-av is-sm ui-av1">AB</span>
                <span className="ui-av is-sm ui-av4">DN</span>
                <span className="ui-av is-sm ui-av3">SK</span>
              </span>
            </div>
          </section>

          <section className="ui-card ds-section">
            <div className="ui-card-h">
              <h2>Toast · banner · empty · loading</h2>
            </div>
            <div className="ds-row">
              <Toast inline message="Review saved" actionLabel="Undo" />
            </div>
            <div style={{ marginBottom: 10 }}>
              <OfflineBanner>You’re offline. Changes will save when you’re back.</OfflineBanner>
            </div>
            <div style={{ marginBottom: 10 }}>
              <ErrorState onRetry={() => undefined}>Couldn’t load check-ins. Your data is safe.</ErrorState>
            </div>
            <div className="ds-split">
              <EmptyState
                icon={<LayoutGrid className="ui-i" strokeWidth={1.75} aria-hidden />}
                title="No templates of your own yet"
                meta="Copy a FitBud template to start."
              />
              <LoadingState />
            </div>
          </section>

          <section className="ui-card ds-section">
            <div className="ui-card-h">
              <h2>Modal vs side panel</h2>
              <span className="ui-t-meta">420 to confirm, 560, 720, 920 for two columns</span>
            </div>
            <div className="ds-row">
              <Button variant="secondary" onClick={() => setOpen("form")}>
                Open a form
              </Button>
              <Button variant="secondary" onClick={() => setOpen("confirm")}>
                Open a question
              </Button>
            </div>
            <Modal
              open={open === "form"}
              onClose={() => setOpen(null)}
              title="Rename template"
              dirty={name !== "Strength foundations"}
              onSubmit={() => setOpen(null)}
              footerNote="Plans already sent keep their name."
              footer={
                <>
                  <ModalCancel />
                  <Button type="submit">Save</Button>
                </>
              }
            >
              <Field label="Template name" help="Clients see this name.">
                <TextInput value={name} onChange={setName} autoFocus />
              </Field>
            </Modal>
            <ConfirmDialog
              open={open === "confirm"}
              onClose={() => setOpen(null)}
              title="Archive this template?"
              confirmLabel="Archive"
              onConfirm={() => setOpen(null)}
            >
              <p>It leaves your templates. Plans already sent stay as they are.</p>
            </ConfirmDialog>
            <div className="ds-split">
              <div className="ds-diagram">
                <div className="ds-modal-stage">
                  <i />
                </div>
                <b className="ui-t-h3">Centred modal, bottom sheet on a phone</b>
                <span className="ui-t-meta">
                  To write, edit or decide one thing: New exercise, Use template, Record payment, confirm.
                </span>
              </div>
              <div className="ds-diagram">
                <div className="ds-panel-stage">
                  <div className="ds-rows">
                    <span />
                    <span />
                    <span />
                    <span />
                    <span />
                  </div>
                  <i />
                </div>
                <b className="ui-t-h3">Side panel · 580</b>
                <span className="ui-t-meta">
                  To read one item beside its list: Home queue, Activity, a food in the library.
                </span>
              </div>
            </div>
          </section>

          <section className="ui-card ds-section">
            <div className="ui-card-h">
              <h2>Charts</h2>
            </div>
            <div className="ds-charts">
              <div>
                <div className="ui-bar" style={{ marginBottom: 8 }}>
                  <i style={{ width: "65%" }} />
                </div>
                <div className="ui-bar">
                  <i style={{ width: "40%", background: "var(--carbs)" }} />
                </div>
                <p className="ui-t-meta" style={{ marginTop: 8 }}>
                  Bars: brand on fill; macros protein / carbs / fat
                </p>
              </div>
              <p className="ui-t-meta">
                Line 2 px brand, area fill, 1 px line gridlines, axis 12/16 ink3, goal = 1.5 px dashed coach,
                last point 4.5 px ring. Caption is a sentence (“Last weigh-in Sun 15 Nov”), never a raw
                timestamp.
              </p>
            </div>
          </section>

        </div>
      </div>
    </div>
  );
}

function TypeRow({ label, sample }: { label: string; sample: ReactNode }) {
  return (
    <div className="ds-type-row">
      <span className="ui-t-cap ui-ink3">{label}</span>
      {sample}
    </div>
  );
}
