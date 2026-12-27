import { useRef, useState } from "react";
import { Equal, Plus, X } from "lucide-react";
import {
  NUTRIENT_SCALE,
  scaleDecimal,
  type FoodClassification,
  type FoodLibraryItem,
  type NutritionBasis,
} from "@fitbud/contracts";
import { formatNumber, labelFor } from "@fitbud/core";
import { apiClient } from "../../lib/api";
import { errorText } from "../../pages/templates/shared";
import { Button, Field, Modal, ModalCancel, Pill, Seg, TagsInput, TextInput } from "../ui";
import {
  isWeightUnit,
  macrosText,
  plainWeight,
  servingFacts,
  servingKcalText,
  servingUnit,
  servingWithAmount,
} from "./foodFacts";
import "./library-dialogs.css";

const NAME_MAX = 120;
const SERVINGS_MAX = 12;

const KINDS = (["raw_ingredient", "generic_food", "prepared_food", "branded_product"] as const).map(
  (value) => ({ value, label: labelFor("food_classification", value) }),
);

const NUTRIENTS = [
  { key: "kcal", label: "Energy", unit: "kcal", max: 2000 },
  { key: "protein", label: "Protein", unit: "g", max: 100 },
  { key: "carbs", label: "Carbs", unit: "g", max: 100 },
  { key: "fat", label: "Fat", unit: "g", max: 100 },
] as const;
type NutrientKey = (typeof NUTRIENTS)[number]["key"];

type ServingRow = {
  key: number;
  label: string;
  amount: string;
  /** What is stored now; kept while the name stays the same. */
  stored?: { label: string; unit: string };
};

type Draft = {
  name: string;
  kind: FoodClassification | "";
  basis: NutritionBasis;
  numbers: Record<NutrientKey, string>;
  servings: ServingRow[];
  aliases: string[];
};

/** Other names live on the first line of the notes; anything else in there is kept. */
function splitNotes(notes: string | null | undefined): { aliases: string[]; rest: string } {
  const [first = "", ...lines] = (notes ?? "").split("\n");
  if (!/^Aliases:/i.test(first)) return { aliases: [], rest: notes ?? "" };
  return {
    aliases: first
      .replace(/^Aliases:/i, "")
      .split(",")
      .map((alias) => alias.trim())
      .filter(Boolean),
    rest: lines.join("\n"),
  };
}

const asText = (scaled: number | null) => (scaled == null ? "" : String(scaled / NUTRIENT_SCALE));

function draftOf(item: FoodLibraryItem | null): Draft {
  if (!item) {
    return {
      name: "",
      kind: "generic_food",
      basis: "per_100_g",
      numbers: { kcal: "", protein: "", carbs: "", fat: "" },
      servings: [
        { key: 0, label: "1 katori", amount: "150" },
        { key: 1, label: "100 g", amount: "100" },
      ],
      aliases: [],
    };
  }
  const rows = item.servings
    .filter((serving) => !isWeightUnit(serving))
    .map((serving, key) => ({
      key,
      label: serving.label,
      amount: asText(serving.conversionScaled),
      stored: { label: serving.label, unit: serving.unit },
    }));
  return {
    name: item.name,
    kind: item.classification ?? "",
    basis: item.basis ?? "per_100_g",
    numbers: {
      kcal: asText(item.energyKcalScaled),
      protein: asText(item.proteinScaled),
      carbs: asText(item.carbsScaled),
      fat: asText(item.fatScaled),
    },
    servings: rows.length > 0 ? rows : [{ key: 0, label: "", amount: "" }],
    aliases: splitNotes(item.notes).aliases,
  };
}

/** The number typed; null when empty, "bad" when it isn't one. */
function read(text: string): number | null | "bad" {
  const value = text.trim();
  if (value === "") return null;
  return /^(\d+(\.\d{0,6})?|\.\d{1,6})$/.test(value) ? Number(value) : "bad";
}

function nutrientError(text: string, max: number): string | null {
  const value = read(text);
  if (value === "bad") return "Use a number, like 12.5";
  return value != null && value > max ? `${formatNumber(max)} at most` : null;
}

function servingError(row: ServingRow): string | null {
  const amount = read(row.amount);
  if (!row.label.trim() && amount === null) return null;
  if (!row.label.trim()) return "Name this serving, like 1 cup.";
  if (amount === null || amount === 0) return "Say how much one serving weighs.";
  if (amount === "bad") return "Use a number for the amount, like 150.";
  return amount > 5000 ? "5,000 is the most one serving can be." : null;
}

/** New food and Edit food: the form, and beside it what it will look like. */
export function FoodDialog({
  item = null,
  onClose,
  onSaved,
}: {
  /** The trainer's own food to edit; none for a new one. */
  item?: FoodLibraryItem | null;
  onClose: () => void;
  onSaved: (saved: FoodLibraryItem) => void;
}) {
  const [start] = useState(() => draftOf(item));
  const [draft, setDraft] = useState(start);
  const [checked, setChecked] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const nextKey = useRef(start.servings.length);
  const change = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));
  const liquid = draft.basis === "per_100_ml";
  const unit = liquid ? "ml" : "g";

  // "100 g" as a unit of weight: nothing to edit, and it goes back as it came.
  const byWeight = (item?.servings ?? []).filter(isWeightUnit);
  const filled = draft.servings.filter((row) => row.label.trim() && row.amount.trim());
  const errors = {
    name: draft.name.trim() ? null : "Give the food a name.",
    kind: draft.kind ? null : "Choose what kind of food it is.",
    numbers: Object.fromEntries(
      NUTRIENTS.map(({ key, max }) => [key, nutrientError(draft.numbers[key], max)]),
    ) as Record<NutrientKey, string | null>,
    servings: draft.servings.map(servingError),
    noServing: filled.length + byWeight.length === 0 ? "Add at least one serving." : null,
  };
  const wrong =
    Boolean(errors.name || errors.kind || errors.noServing) ||
    Object.values(errors.numbers).some(Boolean) ||
    errors.servings.some(Boolean);

  function setBasis(basis: NutritionBasis) {
    // The ready-made "100 g" row follows along; anything typed stays as it is.
    const from = liquid ? "100 ml" : "100 g";
    const to = basis === "per_100_ml" ? "100 ml" : "100 g";
    change({
      basis,
      servings: draft.servings.map((row) => (row.label === from ? { ...row, label: to } : row)),
    });
  }

  function setServing(key: number, patch: Partial<ServingRow>) {
    change({
      servings: draft.servings.map((row) => {
        if (row.key !== key) return row;
        const next = { ...row, ...patch };
        const weight = patch.label == null ? null : plainWeight(patch.label);
        return weight != null && !row.amount.trim() ? { ...next, amount: String(weight) } : next;
      }),
    });
  }

  function addServing() {
    const key = nextKey.current++;
    change({ servings: [...draft.servings, { key, label: "", amount: "" }] });
    requestAnimationFrame(() =>
      formRef.current?.querySelector<HTMLInputElement>(`[data-serving="${key}"] input`)?.focus(),
    );
  }

  async function save() {
    setChecked(true);
    if (wrong || !draft.kind) {
      requestAnimationFrame(() =>
        formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], .is-invalid button')?.focus(),
      );
      return;
    }
    setSaving(true);
    setSaveError(null);
    const number = (key: NutrientKey) => read(draft.numbers[key]) as number | null;
    const body = {
      name: draft.name.trim(),
      classification: draft.kind,
      basis: draft.basis,
      energyKcal: number("kcal"),
      proteinGrams: number("protein"),
      carbsGrams: number("carbs"),
      fatGrams: number("fat"),
      servings: [
        ...filled.map((row) => ({
          label: row.label.trim(),
          unit: unitOf(row, liquid),
          conversion: Number(row.amount),
        })),
        ...byWeight.map((serving) => ({ label: serving.label, unit: serving.unit, conversion: 1 })),
      ],
      description: item?.description ?? null,
      notes:
        [
          draft.aliases.length > 0 ? `Aliases: ${draft.aliases.join(", ")}` : "",
          splitNotes(item?.notes).rest,
        ]
          .filter(Boolean)
          .join("\n") || null,
    };
    try {
      onSaved(
        item
          ? await apiClient.updateFoodLibraryItem(item.id, body)
          : await apiClient.createFoodLibraryItem(body),
      );
    } catch (err) {
      setSaveError(errorText(err, "Could not save the food. Try again."));
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      size="wide"
      onClose={onClose}
      title={item ? "Edit food" : "New food"}
      subtitle={item ? undefined : "Yours to use in any plan"}
      dirty={JSON.stringify(draft) !== JSON.stringify(start)}
      busy={saving}
      error={saveError}
      onSubmit={() => void save()}
      footer={
        <>
          <ModalCancel />
          <Button type="submit" disabled={saving}>
            {saving ? "Saving…" : item ? "Save changes" : "Add food"}
          </Button>
        </>
      }
    >
      <div className="lib-dlg">
        <div className="ui-form" ref={formRef}>
          <Field label="Name" error={checked ? errors.name : null}>
            <TextInput
              large
              autoFocus
              autoComplete="off"
              inputRef={nameRef}
              maxLength={NAME_MAX}
              placeholder="Rajma masala"
              value={draft.name}
              onChange={(name) => change({ name })}
            />
          </Field>
          <Field label="Kind of food" group error={checked ? errors.kind : null}>
            <Seg
              full
              aria-label="Kind of food"
              value={draft.kind}
              onChange={(kind) => change({ kind })}
              options={KINDS as Array<{ value: FoodClassification | ""; label: string }>}
            />
          </Field>
          <div className="lib-part" role="group" aria-label="Nutrition">
            <div className="lib-part-h">
              <span className="ui-lbl">Nutrition per</span>
              <Seg
                aria-label="Nutrition per"
                value={draft.basis}
                onChange={setBasis}
                options={[
                  { value: "per_100_g", label: "100 g" },
                  { value: "per_100_ml", label: "100 ml" },
                ]}
              />
            </div>
            <div className="lib-numbers">
              {NUTRIENTS.map(({ key, label, unit: suffix }) => (
                <Field key={key} label={label} error={checked || draft.numbers[key] ? errors.numbers[key] : null}>
                  <TextInput
                    inputMode="decimal"
                    autoComplete="off"
                    suffix={suffix}
                    value={draft.numbers[key]}
                    onChange={(value) => change({ numbers: { ...draft.numbers, [key]: value } })}
                  />
                </Field>
              ))}
            </div>
          </div>
          <Field
            label="Servings"
            group
            help="Your food list shows the first one."
            error={checked ? errors.noServing : null}
          >
            <ul className="lib-servings">
              {draft.servings.map((row, at) => {
                const error = checked ? errors.servings[at] : null;
                const name = row.label.trim() || `serving ${at + 1}`;
                return (
                  <li key={row.key} data-serving={row.key}>
                    <div className="lib-serving">
                      <TextInput
                        aria-label={`Serving ${at + 1}`}
                        aria-invalid={error && !row.label.trim() ? true : undefined}
                        autoComplete="off"
                        maxLength={NAME_MAX}
                        placeholder={at === 0 ? "1 katori" : "1 cup"}
                        value={row.label}
                        onChange={(label) => setServing(row.key, { label })}
                      />
                      <Equal className="ui-i" strokeWidth={1.75} aria-hidden />
                      <TextInput
                        className="lib-serving-amount"
                        aria-label={`Amount in ${name}, ${liquid ? "millilitres" : "grams"}`}
                        aria-invalid={error && row.label.trim() ? true : undefined}
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder="150"
                        suffix={unit}
                        value={row.amount}
                        onChange={(amount) => setServing(row.key, { amount })}
                      />
                      <Button
                        variant="ghost"
                        icon
                        aria-label={`Remove ${name}`}
                        disabled={draft.servings.length === 1}
                        onClick={() =>
                          change({ servings: draft.servings.filter((entry) => entry.key !== row.key) })
                        }
                      >
                        <X className="ui-i" strokeWidth={1.75} aria-hidden />
                      </Button>
                    </div>
                    {error ? (
                      <span className="ui-err" role="alert">
                        {error}
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {draft.servings.length + byWeight.length < SERVINGS_MAX ? (
              <Button variant="ghost" className="lib-dlg-add is-tight" onClick={addServing}>
                <Plus className="ui-i" strokeWidth={1.75} aria-hidden />
                Add serving
              </Button>
            ) : null}
          </Field>
          <Field label="Also called" optional help="Other names you use for it. Press Enter after each one.">
            <TagsInput
              placeholder="dal, daal, dhal"
              value={draft.aliases}
              onChange={(aliases) => change({ aliases })}
            />
          </Field>
        </div>
        <Preview draft={draft} unit={unit} />
      </div>
    </Modal>
  );
}

function unitOf(row: ServingRow, liquid: boolean): string {
  const label = row.label.trim();
  const { stored } = row;
  const weighed = stored?.unit === "g" || stored?.unit === "ml";
  if (stored && stored.label === label && !weighed) return stored.unit;
  return servingUnit(label, liquid);
}

/** The food as a list row and as a line in a client's plan, worked out from what was typed. */
function Preview({ draft, unit }: { draft: Draft; unit: "g" | "ml" }) {
  const name = draft.name.trim();
  const [kcal, protein, carbs, fat] = NUTRIENTS.map(({ key, max }) => {
    const value = read(draft.numbers[key]);
    return typeof value === "number" && value <= max ? scaleDecimal(value) : null;
  }) as [number | null, number | null, number | null, number | null];
  const first = draft.servings.find((row) => {
    const amount = read(row.amount);
    return row.label.trim() && typeof amount === "number" && amount > 0 && amount <= 5000;
  });
  const facts = first
    ? servingFacts(
        {
          energyKcalScaled: kcal,
          proteinScaled: protein,
          carbsScaled: carbs,
          fatScaled: fat,
        },
        first.label,
        Number(first.amount),
      )
    : null;
  const title = <b className={name ? undefined : "is-blank"}>{name || "Food name"}</b>;
  return (
    <aside className="lib-look" aria-label="How it will look" data-testid="food-preview">
      <h3 className="lib-look-h">How it will look</h3>
      <div className="lib-look-part">
        <span className="ui-t-cap">In your library</span>
        <div className="lib-look-card lib-look-food">
          <div className="lib-look-row">
            <span className="lib-look-t">
              {title}
              <span>{draft.kind ? labelFor("food_classification", draft.kind) : "Kind of food"}</span>
            </span>
            <Pill tone="coach">You</Pill>
          </div>
          <dl>
            <div>
              <dt>Serving · kcal</dt>
              <dd>{facts ? servingKcalText(facts) : "—"}</dd>
            </div>
            <div>
              <dt>P · C · F (g)</dt>
              <dd>{macrosText(facts)}</dd>
            </div>
          </dl>
        </div>
      </div>
      <div className="lib-look-part">
        <span className="ui-t-cap">In a client&apos;s plan</span>
        <div className="lib-look-card lib-look-meal">
          <span className="lib-look-t">
            {title}
            <span>
              {facts
                ? servingKcalText({ label: servingWithAmount(facts, unit), kcal: facts.kcal })
                : "Serving and kcal"}
            </span>
          </span>
          <div className="lib-look-macros">
            {NUTRIENTS.slice(1).map(({ key, label }) => {
              const grams = facts?.[key];
              return (
                <span key={key} data-macro={key}>
                  {label} <b>{grams == null ? "—" : `${formatNumber(grams)} g`}</b>
                </span>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
}
