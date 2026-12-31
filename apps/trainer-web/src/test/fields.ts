import { fireEvent } from "@testing-library/react";

/**
 * Using our own dropdown and calendar in a test the way a person does: open it, then
 * press a row or a day. They open over the page, outside the form they belong to.
 */

function openList(field: HTMLElement): HTMLElement {
  if ((field as HTMLButtonElement).disabled || field.closest("fieldset[disabled]")) {
    throw new Error("This list is disabled; a trainer cannot open it");
  }
  if (field.getAttribute("aria-expanded") !== "true") fireEvent.click(field);
  return document.getElementById(field.getAttribute("aria-controls")!)!;
}

const rows = (list: HTMLElement) => [...list.querySelectorAll<HTMLElement>('[role="option"]')];

export function pickOption(field: HTMLElement, value: string) {
  const list = openList(field);
  const row = rows(list).find((option) => option.dataset.value === value);
  if (!row) throw new Error(`No choice ${value}`);
  fireEvent.click(row);
}

/** Every choice, in order. The list is closed again. */
export function optionsOf(field: HTMLElement): { value: string; label: string }[] {
  const found = rows(openList(field)).map((option) => ({
    value: option.dataset.value ?? "",
    label: option.textContent ?? "",
  }));
  fireEvent.click(field);
  return found;
}

/** Opens the calendar, turns to the month and presses the day. */
export function pickDate(field: HTMLElement, civil: string) {
  fireEvent.click(field);
  const calendar = document.querySelector<HTMLElement>('[role="dialog"][aria-label="Choose a date"]')!;
  const day = () => calendar.querySelector<HTMLButtonElement>(`[data-date="${civil}"]`);
  for (let turns = 0; !day() && turns < 60; turns += 1) {
    const shown = calendar.querySelector<HTMLElement>("[data-date]")!.dataset.date!;
    const turn = shown > civil ? "Previous month" : "Next month";
    fireEvent.click(calendar.querySelector(`[aria-label="${turn}"]`)!);
  }
  const target = day();
  if (!target || target.disabled) throw new Error(`${civil} cannot be chosen`);
  fireEvent.click(target);
}
