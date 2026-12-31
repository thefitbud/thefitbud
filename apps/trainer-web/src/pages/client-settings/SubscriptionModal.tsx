import { useRef, useState } from "react";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import {
  CLIENT_SETTINGS_MAX_AMOUNT_PAISE,
  type ClientSettingsSubscription,
  type CoachingMode,
  type PaymentFrequency,
  type PutClientSubscriptionRequest,
} from "@fitbud/contracts";
import { RENEWAL_UPCOMING_WINDOW_DAYS, formatCivilDate, labelFor } from "@fitbud/core";
import {
  Button,
  DateInput,
  ErrorState,
  Field,
  Modal,
  ModalCancel,
  OfflineBanner,
  Seg,
  TextInput,
} from "../../components/ui";
import { apiClient } from "../../lib/api";
import { createIdempotencyKey } from "../../lib/idempotency";
import { COACHING_MODE_LABELS } from "./clientSettingsFormat";

const PLAN_NAME_MAX = 120;

const FREQUENCIES: PaymentFrequency[] = ["weekly", "monthly", "quarterly", "yearly"];
const MODES: CoachingMode[] = ["online", "in_person", "hybrid"];

/** 409 codes after which the loaded subscription is stale: reload, never retry blind. */
const STALE_CODES = new Set(["SUBSCRIPTION_VERSION_CONFLICT", "RELATIONSHIP_ENDED"]);

type FieldKey = "planName" | "startsOn" | "renewsOn" | "amount";
type FieldErrors = Partial<Record<FieldKey, string>>;

const FIELD_LABELS: Record<FieldKey, string> = {
  planName: "Plan name",
  startsOn: "Start date",
  renewsOn: "Renewal date",
  amount: "Amount",
};
const FIELD_ORDER: FieldKey[] = ["planName", "startsOn", "renewsOn", "amount"];

/** "18,000" or "18000.50" → paise; null when blank; "invalid" otherwise. */
export function parseRupeesInput(raw: string): number | null | "invalid" {
  const value = raw.replace(/[₹,\s]/g, "");
  if (!value) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return "invalid";
  const [whole, fraction = ""] = value.split(".") as [string, string?];
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(paise) || paise > CLIENT_SETTINGS_MAX_AMOUNT_PAISE) {
    return "invalid";
  }
  return paise;
}

function rupeesInputValue(paise: number | null): string {
  if (paise === null) return "";
  const rupees = paise / 100;
  return rupees.toLocaleString("en-IN", {
    minimumFractionDigits: Number.isInteger(rupees) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

type Draft = {
  planName: string;
  paymentFrequency: PaymentFrequency;
  startsOn: string;
  renewsOn: string;
  amount: string;
  coachingMode: CoachingMode | null;
};

/** Field errors for a draft. Mirrors the contract rules so the server never sees them. */
export function validateSubscriptionDraft(draft: Draft): FieldErrors {
  const errors: FieldErrors = {};
  const name = draft.planName.trim();
  if (!name) errors.planName = "Enter a plan name.";
  else if (name.length > PLAN_NAME_MAX) {
    errors.planName = `Use ${PLAN_NAME_MAX} characters or fewer.`;
  }
  if (!draft.startsOn) errors.startsOn = "Choose a start date.";
  if (!draft.renewsOn) errors.renewsOn = "Choose a renewal date.";
  else if (draft.startsOn && draft.renewsOn <= draft.startsOn) {
    errors.renewsOn = `Renewal date must be after the start date, ${formatCivilDate(draft.startsOn)}.`;
  }
  if (parseRupeesInput(draft.amount) === "invalid") {
    errors.amount = "Enter an amount in rupees, up to ₹1,00,00,000.";
  }
  return errors;
}

/**
 * Frames 211 / 211b: edit the client's subscription. Every save creates a new
 * subscription version (Z6-8); earlier versions never change. Tracking only
 * (D-W8-2, D-P2-12): no session packages, collection, gateway or invoices.
 * Payment records are added and edited in PaymentModal (Z8-4), not here.
 */
export function SubscriptionModal({
  relationshipId,
  subscription,
  online,
  onClose,
  onSaved,
  onStale,
}: {
  relationshipId: string;
  subscription: ClientSettingsSubscription | null;
  online: boolean;
  onClose: () => void;
  onSaved: (next: ClientSettingsSubscription) => void;
  /** The loaded subscription is out of date (409): reload the page data. */
  onStale: () => void;
}) {
  const initial: Draft = {
    planName: subscription?.planName ?? "",
    paymentFrequency: subscription?.paymentFrequency ?? "monthly",
    startsOn: subscription?.startsOn ?? "",
    renewsOn: subscription?.renewsOn ?? "",
    amount: rupeesInputValue(subscription?.amountPaise ?? null),
    coachingMode: subscription?.coachingMode ?? null,
  };
  const [opened] = useState(initial);
  const [draft, setDraft] = useState<Draft>(initial);
  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [saveError, setSaveError] = useState<{ message: string; stale: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const startRef = useRef<HTMLButtonElement>(null);
  const renewRef = useRef<HTMLButtonElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  // One key per logical save: a retry of the same change reuses it.
  const keyRef = useRef<{ body: string; key: string } | null>(null);

  const allErrors = validateSubscriptionDraft(draft);
  const shown: FieldErrors = {};
  for (const key of FIELD_ORDER) {
    if (allErrors[key] && (submitted || touched[key])) shown[key] = allErrors[key];
  }
  const shownKeys = FIELD_ORDER.filter((k) => shown[k]);

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((d) => ({ ...d, [key]: value }));
    setSaveError((e) => (e?.stale ? e : null));
  }

  function touch(key: FieldKey) {
    setTouched((t) => (t[key] ? t : { ...t, [key]: true }));
  }

  function buildBody(): PutClientSubscriptionRequest | "unchanged" {
    const amount = parseRupeesInput(draft.amount) as number | null;
    const unchanged =
      subscription !== null &&
      draft.planName.trim() === subscription.planName &&
      draft.paymentFrequency === subscription.paymentFrequency &&
      draft.startsOn === subscription.startsOn &&
      draft.renewsOn === subscription.renewsOn &&
      amount === subscription.amountPaise &&
      draft.coachingMode === subscription.coachingMode;
    if (unchanged) return "unchanged";
    return {
      expectedVersion: subscription?.versionNumber ?? 0,
      planName: draft.planName.trim(),
      paymentFrequency: draft.paymentFrequency,
      startsOn: draft.startsOn,
      renewsOn: draft.renewsOn,
      amountPaise: amount,
      // Not edited here: sent as stored so nothing changes silently.
      subscriptionType: subscription?.subscriptionType ?? null,
      coachingMode: draft.coachingMode,
    };
  }

  async function submit() {
    if (saving || !online || saveError?.stale) return;
    setSubmitted(true);
    setSaveError(null);
    const firstInvalid = FIELD_ORDER.find((k) => allErrors[k]);
    if (firstInvalid) {
      // The summary names every field; focus moves to the first one.
      const refs = { planName: nameRef, startsOn: startRef, renewsOn: renewRef, amount: amountRef };
      refs[firstInvalid].current?.focus();
      return;
    }
    const body = buildBody();
    if (body === "unchanged") {
      onClose();
      return;
    }
    const bodyKey = JSON.stringify(body);
    if (keyRef.current?.body !== bodyKey) {
      keyRef.current = { body: bodyKey, key: createIdempotencyKey() };
    }
    setSaving(true);
    try {
      const next = await apiClient.saveClientSubscription(
        relationshipId,
        body,
        keyRef.current.key,
      );
      keyRef.current = null;
      onSaved(next);
    } catch (err) {
      // Only the API's own curated message is shown verbatim (AGENTS.md).
      if (err instanceof ApiClientError) {
        setSaveError({ message: userFacingMessage(err), stale: STALE_CODES.has(err.code) });
      } else {
        setSaveError({ message: "Couldn't save. Try again.", stale: false });
      }
    } finally {
      setSaving(false);
    }
  }

  const blocked = shownKeys.length > 0;
  const summary = blocked
    ? `Fix ${shownKeys.length} ${shownKeys.length === 1 ? "field" : "fields"} to save: ${shownKeys
        .map((key) => FIELD_LABELS[key])
        .join(", ")}`
    : null;

  return (
    <Modal
      open
      onClose={onClose}
      title="Edit subscription & package"
      dirty={(Object.keys(opened) as Array<keyof Draft>).some((key) => opened[key] !== draft[key])}
      busy={saving}
      error={summary ?? (saveError && !saveError.stale ? saveError.message : null)}
      footerNote="Tracking only."
      onSubmit={() => void submit()}
      testId="client-subscription-drawer"
      footer={
        <>
          <ModalCancel />
          <Button
            type="submit"
            disabled={saving || !online || blocked || Boolean(saveError?.stale)}
          >
            {saving ? "Saving…" : "Save changes"}
          </Button>
        </>
      }
    >
      <div className="ui-form">
        {!online ? <OfflineBanner>You&apos;re offline. Reconnect to save.</OfflineBanner> : null}
        {saveError?.stale ? (
          <ErrorState retryLabel="Reload latest" onRetry={onStale}>
            {saveError.message}
          </ErrorState>
        ) : null}

        <Field label="Plan name" error={shown.planName}>
          <TextInput
            autoFocus
            inputRef={nameRef}
            value={draft.planName}
            maxLength={PLAN_NAME_MAX + 20}
            autoComplete="off"
            onChange={(value) => set("planName", value)}
            onBlur={() => touch("planName")}
          />
        </Field>

        <Field group label="Payment frequency">
          <Seg
            full
            aria-label="Payment frequency"
            value={draft.paymentFrequency}
            onChange={(value) => set("paymentFrequency", value)}
            options={FREQUENCIES.map((value) => ({
              value,
              label: labelFor("payment_frequency", value),
            }))}
          />
        </Field>

        <div className="ui-form-row">
          <Field label="Start date" error={shown.startsOn}>
            <DateInput
              inputRef={startRef}
              value={draft.startsOn}
              onChange={(value) => {
                set("startsOn", value);
                touch("startsOn");
              }}
              onBlur={() => touch("startsOn")}
            />
          </Field>
          <Field
            label="Renewal date"
            error={shown.renewsOn}
            help={`Home shows a renewal reminder ${RENEWAL_UPCOMING_WINDOW_DAYS} days before.`}
          >
            <DateInput
              inputRef={renewRef}
              value={draft.renewsOn}
              onChange={(value) => {
                set("renewsOn", value);
                touch("renewsOn");
              }}
              onBlur={() => touch("renewsOn")}
            />
          </Field>
        </div>

        <div className="ui-form-row">
          <Field label="Amount" error={shown.amount}>
            <TextInput
              inputRef={amountRef}
              inputMode="decimal"
              prefix="₹"
              value={draft.amount}
              autoComplete="off"
              onChange={(value) => set("amount", value)}
              onBlur={() => touch("amount")}
            />
          </Field>
          <Field group label="Coaching mode">
            <Seg
              full
              aria-label="Coaching mode"
              value={draft.coachingMode}
              onChange={(value) => set("coachingMode", value)}
              options={MODES.map((value) => ({ value, label: COACHING_MODE_LABELS[value] }))}
            />
          </Field>
        </div>
      </div>
    </Modal>
  );
}
