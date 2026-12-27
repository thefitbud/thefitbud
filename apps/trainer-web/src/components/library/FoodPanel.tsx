import type { FoodLibraryItem } from "@fitbud/contracts";
import { NUTRIENT_SCALE } from "@fitbud/contracts";
import { formatNumber, labelFor } from "@fitbud/core";
import { Button, Pill, SidePanel } from "../ui";
import { foodFacts, isWeightUnit, servingFacts } from "./foodFacts";
import "./library-dialogs.css";

/** One food beside the list: what a serving holds, and its other servings. */
export function FoodPanel({
  item,
  busy,
  error,
  onClose,
  onCopy,
  onEdit,
  onArchive,
}: {
  item: FoodLibraryItem;
  busy: boolean;
  /** Making a copy failed. */
  error: string | null;
  onClose: () => void;
  onCopy: () => void;
  onEdit: () => void;
  onArchive: () => void;
}) {
  const own = item.ownership === "trainer";
  const facts = foodFacts(item);
  const unit = item.basis === "per_100_ml" ? "ml" : "g";
  const grams = (value: number | null | undefined) => (value == null ? "—" : `${formatNumber(value)} g`);
  const others = item.servings
    .filter((serving) => serving.conversionScaled != null && serving.label.trim() !== facts?.label)
    .filter((serving) => !isWeightUnit(serving))
    .map((serving) => servingFacts(item, serving.label, serving.conversionScaled! / NUTRIENT_SCALE));
  const hundred = `100 ${unit}`;
  if (facts && facts.label !== hundred && !others.some((entry) => entry.label === hundred)) {
    others.push(servingFacts(item, hundred, 100));
  }

  return (
    <SidePanel
      open
      scrim
      onClose={onClose}
      title={item.name}
      sub={
        <span className="lib-food-sub">
          <Pill tone={own ? "coach" : "neutral"}>{own ? "You" : "FitBud base"}</Pill>
          {item.classification ? labelFor("food_classification", item.classification) : null}
        </span>
      }
      footer={
        own ? (
          <>
            <Button variant="secondary" disabled={busy} onClick={onArchive}>
              Archive
            </Button>
            <Button disabled={busy} onClick={onEdit}>
              Edit food
            </Button>
          </>
        ) : (
          <>
            {error ? (
              <p className="ui-modal-note ui-err" role="alert">
                {error}
              </p>
            ) : (
              <p className="ui-modal-note">
                FitBud foods can&apos;t be edited. Make your own copy to change it.
              </p>
            )}
            <Button disabled={busy} onClick={onCopy}>
              Make my copy
            </Button>
          </>
        )
      }
    >
      <div className="lib-food">
        <section aria-label="One serving">
          <h3>
            One serving <span>{facts?.label ?? item.servings[0]?.label ?? "—"}</span>
          </h3>
          <dl className="lib-food-facts">
            <div>
              <dt>Energy</dt>
              <dd>{facts?.kcal == null ? "—" : `${formatNumber(facts.kcal)} kcal`}</dd>
            </div>
            <div data-macro="protein">
              <dt>Protein</dt>
              <dd>{grams(facts?.protein)}</dd>
            </div>
            <div data-macro="carbs">
              <dt>Carbs</dt>
              <dd>{grams(facts?.carbs)}</dd>
            </div>
            <div data-macro="fat">
              <dt>Fat</dt>
              <dd>{grams(facts?.fat)}</dd>
            </div>
          </dl>
        </section>
        {others.length > 0 ? (
          <section aria-label="Other servings">
            <h3>Other servings</h3>
            <ul className="lib-food-servings">
              {others.map((entry, at) => (
                <li key={`${at}-${entry.label}`}>
                  <span>{entry.label}</span>
                  <b>{entry.kcal == null ? "—" : `${formatNumber(entry.kcal)} kcal`}</b>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </SidePanel>
  );
}
