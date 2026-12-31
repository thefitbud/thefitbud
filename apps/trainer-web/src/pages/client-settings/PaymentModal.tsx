import { useEffect, useRef, useState } from "react";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import type {
  CreatePaymentRecordRequest,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  UpdatePaymentRecordRequest,
} from "@fitbud/contracts";
import { formatCivilDate } from "@fitbud/core";
import {
  Button,
  DateInput,
  ErrorState,
  Field,
  Modal,
  ModalCancel,
  OfflineBanner,
  Seg,
  TextArea,
  TextInput,
} from "../../components/ui";
import { apiClient } from "../../lib/api";
import { createIdempotencyKey } from "../../lib/idempotency";
import { parseRupeesInput } from "./SubscriptionModal";
import {
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  formatRupees,
} from "./clientSettingsFormat";

/** Same bound as the contract's payment note. */
export const PAYMENT_NOTE_MAX = 500;

const STATUSES: PaymentStatus[] = ["paid", "unpaid"];
const METHODS: PaymentMethod[] = ["cash", "upi", "bank"];

/**
 * 409/404 codes after which the loaded records are stale: reload, never retry
 * blind. PAYMENT_CONFLICT and RELATIONSHIP_ENDED come from Z8-17.
 */
const STALE_CODES = new Set([
  "PAYMENT_CONFLICT",
  "PAYMENT_NOT_FOUND",
  "RELATIONSHIP_ENDED",
  "SUBSCRIPTION_REQUIRED",
]);

type FieldKey = "amount" | "dueOn" | "paidOn" | "method" | "note";
type FieldErrors = Partial<Record<FieldKey, string>>;

const FIELD_LABELS: Record<FieldKey, string> = {
  amount: "Amount",
  dueOn: "Due date",
  paidOn: "Paid date",
  method: "Method",
  note: "Note",
};
const FIELD_ORDER: FieldKey[] = ["amount", "dueOn", "paidOn", "method", "note"];

export type PaymentDraft = {
  amount: string;
  dueOn: string;
  status: PaymentStatus;
  paidOn: string;
  method: PaymentMethod | null;
  note: string;
};

/**
 * Field errors for a draft. Mirrors the contract rules (amount above ₹0, a
 * paid record needs its paid date and method) so the server never sees them.
 * `editing` skips amount and due date, which an existing record never changes.
 */
export function validatePaymentDraft(
  draft: PaymentDraft,
  editing: boolean,
): FieldErrors {
  const errors: FieldErrors = {};
  if (!editing) {
    const amount = parseRupeesInput(draft.amount);
    if (amount === null) errors.amount = "Enter the amount.";
    else if (amount === "invalid" || amount < 1) {
      errors.amount =
        "Enter an amount in rupees, from ₹0.01 up to ₹1,00,00,000.";
    }
    if (!draft.dueOn) errors.dueOn = "Choose the due date.";
  }
  if (draft.status === "paid") {
    if (!draft.paidOn) errors.paidOn = "Choose the date it was paid.";
    if (!draft.method) errors.method = "Choose Cash, UPI or Bank.";
  }
  if (draft.note.trim().length > PAYMENT_NOTE_MAX) {
    errors.note = `Use ${PAYMENT_NOTE_MAX} characters or fewer.`;
  }
  return errors;
}

/** POST body for a new record. Unpaid records carry no paid date or method. */
export function buildCreateBody(
  draft: PaymentDraft,
): CreatePaymentRecordRequest {
  const note = draft.note.trim();
  const paid = draft.status === "paid";
  return {
    amountPaise: parseRupeesInput(draft.amount) as number,
    dueOn: draft.dueOn,
    status: draft.status,
    paidOn: paid ? draft.paidOn : null,
    method: paid ? draft.method : null,
    note: note ? note : null,
  };
}

/**
 * PATCH body with only the fields that changed (Z8-17 merges sent fields onto
 * the newest stored record, so an untouched field is never sent back stale).
 * Going back to unpaid sends only the status: the server clears the paid date
 * and method. Returns "unchanged" when nothing differs.
 */
export function buildUpdateBody(
  record: PaymentRecord,
  draft: PaymentDraft,
): UpdatePaymentRecordRequest | "unchanged" {
  const body: UpdatePaymentRecordRequest = {};
  if (draft.status !== record.status) body.status = draft.status;
  if (draft.status === "paid") {
    if (draft.paidOn !== (record.paidOn ?? "")) body.paidOn = draft.paidOn;
    if (draft.method !== record.method) body.method = draft.method;
  }
  const note = draft.note.trim() || null;
  if (note !== (record.note?.trim() || null)) body.note = note;
  return Object.keys(body).length === 0 ? "unchanged" : body;
}

/**
 * Add or edit one payment record (frames 209 / IP-08, payment-records part).
 * Tracking only (D-W8-2, D-P2-12): FitBud records what the trainer tells it;
 * nothing here collects money, sends an invoice or reminds the client to pay.
 * An existing record keeps its amount and due date (the API changes only
 * status, paid date, method and note).
 */
export function PaymentModal({
  relationshipId,
  record,
  today,
  online,
  onClose,
  onSaved,
  onStale,
}: {
  relationshipId: string;
  /** The record being edited; null adds a new one. */
  record: PaymentRecord | null;
  /** Today's civil date, the default for new due and paid dates. */
  today: string;
  online: boolean;
  onClose: () => void;
  onSaved: (next: PaymentRecord) => void;
  /** The loaded records are out of date (409/404): reload the page data. */
  onStale: () => void;
}) {
  const editing = record !== null;
  const [opened] = useState<PaymentDraft>(() =>
    record
      ? {
          amount: "",
          dueOn: record.dueOn,
          status: record.status,
          paidOn: record.paidOn ?? "",
          method: record.method,
          note: record.note ?? "",
        }
      : {
          amount: "",
          dueOn: today,
          status: "paid",
          paidOn: today,
          method: null,
          note: "",
        },
  );
  const [draft, setDraft] = useState(opened);
  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>(
    {},
  );
  const [submitted, setSubmitted] = useState(false);
  const [saveError, setSaveError] = useState<{
    message: string;
    stale: boolean;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const dueRef = useRef<HTMLButtonElement>(null);
  const paidRef = useRef<HTMLButtonElement>(null);
  const methodRef = useRef<HTMLButtonElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const statusRef = useRef<HTMLButtonElement>(null);
  // One key per logical save: a retry of the same change reuses it.
  const keyRef = useRef<{ body: string; key: string } | null>(null);

  const allErrors = validatePaymentDraft(draft, editing);
  const shown: FieldErrors = {};
  for (const key of FIELD_ORDER) {
    if (allErrors[key] && (submitted || touched[key]))
      shown[key] = allErrors[key];
  }
  const shownKeys = FIELD_ORDER.filter((k) => shown[k]);

  useEffect(() => {
    (editing ? statusRef : amountRef).current?.focus();
  }, [editing]);

  function set<K extends keyof PaymentDraft>(key: K, value: PaymentDraft[K]) {
    setDraft((d) => {
      const next = { ...d, [key]: value };
      // Marking paid again starts from today unless a paid date is already set.
      if (key === "status" && value === "paid" && !next.paidOn)
        next.paidOn = today;
      return next;
    });
    setSaveError((e) => (e?.stale ? e : null));
  }

  function touch(key: FieldKey) {
    setTouched((t) => (t[key] ? t : { ...t, [key]: true }));
  }

  async function submit() {
    if (saving || !online || saveError?.stale) return;
    setSubmitted(true);
    setSaveError(null);
    const firstInvalid = FIELD_ORDER.find((k) => allErrors[k]);
    if (firstInvalid) {
      const refs = {
        amount: amountRef,
        dueOn: dueRef,
        paidOn: paidRef,
        method: methodRef,
        note: noteRef,
      };
      refs[firstInvalid].current?.focus();
      return;
    }
    let body: CreatePaymentRecordRequest | UpdatePaymentRecordRequest;
    if (record) {
      const update = buildUpdateBody(record, draft);
      if (update === "unchanged") {
        onClose();
        return;
      }
      body = update;
    } else {
      body = buildCreateBody(draft);
    }
    const bodyKey = JSON.stringify(body);
    if (keyRef.current?.body !== bodyKey) {
      keyRef.current = { body: bodyKey, key: createIdempotencyKey() };
    }
    setSaving(true);
    try {
      const next = record
        ? await apiClient.updatePaymentRecord(
            relationshipId,
            record.id,
            body as UpdatePaymentRecordRequest,
            keyRef.current.key,
          )
        : await apiClient.createPaymentRecord(
            relationshipId,
            body as CreatePaymentRecordRequest,
            keyRef.current.key,
          );
      keyRef.current = null;
      onSaved(next);
    } catch (err) {
      // Only the API's own curated message is shown verbatim (AGENTS.md).
      if (err instanceof ApiClientError) {
        setSaveError({
          message: userFacingMessage(err),
          stale: STALE_CODES.has(err.code),
        });
      } else {
        setSaveError({
          message: "Couldn't save. Try again.",
          stale: false,
        });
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
      title={editing ? "Edit payment record" : "Add payment record"}
      dirty={(Object.keys(opened) as FieldKey[]).some((key) => opened[key] !== draft[key])}
      busy={saving}
      error={summary ?? (saveError && !saveError.stale ? saveError.message : null)}
      footerNote="Tracking only."
      onSubmit={() => void submit()}
      testId="client-payment-drawer"
      footer={
        <>
          <ModalCancel />
          <Button
            type="submit"
            disabled={saving || !online || blocked || Boolean(saveError?.stale)}
          >
            {saving ? "Saving…" : editing ? "Save changes" : "Add record"}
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

        {record ? (
          <div className="cs-pay-fixed">
            <dl>
              <div>
                <dt>Amount</dt>
                <dd>{formatRupees(record.amountPaise)}</dd>
              </div>
              <div>
                <dt>Due</dt>
                <dd>{formatCivilDate(record.dueOn)}</dd>
              </div>
            </dl>
            <p className="ui-help" data-testid="cs-pay-fixed-help">
              Amount and due date can&apos;t be changed after a record is added.
            </p>
          </div>
        ) : (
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
            <Field label="Due date" error={shown.dueOn}>
              <DateInput
                inputRef={dueRef}
                value={draft.dueOn}
                onChange={(value) => {
                  set("dueOn", value);
                  touch("dueOn");
                }}
                onBlur={() => touch("dueOn")}
              />
            </Field>
          </div>
        )}

        <Field group label="Status">
          <Seg
            full
            aria-label="Status"
            focusRef={statusRef}
            value={draft.status}
            onChange={(value) => set("status", value)}
            options={STATUSES.map((value) => ({ value, label: PAYMENT_STATUS_LABELS[value] }))}
          />
        </Field>

        {draft.status === "paid" ? (
          <div className="ui-form-row">
            <Field label="Paid date" error={shown.paidOn}>
              <DateInput
                inputRef={paidRef}
                value={draft.paidOn}
                onChange={(value) => {
                  set("paidOn", value);
                  touch("paidOn");
                }}
                onBlur={() => touch("paidOn")}
              />
            </Field>
            <Field group label="Method" error={shown.method}>
              <Seg
                full
                aria-label="Method"
                focusRef={methodRef}
                value={draft.method}
                onChange={(value) => {
                  set("method", value);
                  touch("method");
                }}
                options={METHODS.map((value) => ({ value, label: PAYMENT_METHOD_LABELS[value] }))}
              />
            </Field>
          </div>
        ) : null}

        <Field label="Note" optional error={shown.note}>
          <TextArea
            inputRef={noteRef}
            value={draft.note}
            onChange={(value) => set("note", value)}
            onBlur={() => touch("note")}
          />
        </Field>
      </div>
    </Modal>
  );
}
