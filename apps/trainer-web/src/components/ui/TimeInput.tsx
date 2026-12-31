import { formatHhMmTime } from "@fitbud/core";
import { useMemo } from "react";
import { SelectInput, type SelectInputProps, type SelectOption } from "./Select";

const DAY = 24 * 60;
/** The list starts in the morning, where most of a day's times are. */
const FROM = 5 * 60;
const EVERY = 30;

const pad = (n: number) => String(n).padStart(2, "0");
const option = (minutes: number): SelectOption => {
  const value = `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
  return { value, label: formatHhMmTime(value) };
};

const HALF_HOURS = Array.from({ length: DAY / EVERY }, (_, n) =>
  option((FROM + n * EVERY) % DAY),
);

/**
 * The times someone can mean by what they typed: "8" is the full and half hours of 8 in the
 * morning and the evening, "810" and "8.10 pm" are to the minute, "20:10" is by the 24-hour clock.
 */
export function timesFor(typed: string): SelectOption[] {
  const text = typed.trim();
  // "810": one digit of hours, two of minutes.
  const match =
    /^(\d)(\d{2})\s*([ap])?\.?m?\.?$/i.exec(text) ??
    /^(\d{1,2})(?:\s*[:. ]?\s*(\d{1,2}))?\s*([ap])?\.?m?\.?$/i.exec(text);
  if (!match) return [];
  const hour = Number(match[1]);
  const typedMinutes = match[2];
  if (hour > 23) return [];
  const minutes = !typedMinutes
    ? [0, 30]
    : [Number(typedMinutes) * (typedMinutes.length === 1 ? 10 : 1)];
  if (minutes.some((minute) => minute > 59)) return [];
  const half = match[3]?.toLowerCase();
  if (hour === 0 || hour > 12) return half ? [] : minutes.map((m) => option(hour * 60 + m));
  const morning = (hour % 12) * 60;
  const evening = morning + 12 * 60;
  // Nobody means 2 or 12 at night first.
  const starts =
    half === "a" ? [morning] : half === "p" ? [evening] : hour < 5 || hour === 12 ? [evening, morning] : [morning, evening];
  return starts.flatMap((start) => minutes.map((m) => option(start + m)));
}

/** A time of day, "HH:MM": from the list by half hours, or typed to the minute. */
export function TimeInput({
  value,
  emptyLabel,
  ...rest
}: Omit<SelectInputProps, "options" | "search" | "searchPlaceholder"> & {
  /** Offers no time at all, in these words. */
  emptyLabel?: string;
}) {
  const options = useMemo(() => {
    const list = emptyLabel ? [{ value: "", label: emptyLabel }, ...HALF_HOURS] : HALF_HOURS;
    if (!value || list.some((row) => row.value === value)) return list;
    // A time between two rows has its own row, in its place.
    const [hour = 0, minute = 0] = value.split(":").map(Number);
    const own = option(hour * 60 + minute);
    const later = (row: SelectOption) =>
      (Number(row.value.slice(0, 2)) * 60 + Number(row.value.slice(3)) - FROM + DAY) % DAY;
    const at = list.findIndex((row) => row.value && later(row) > later(own));
    return at < 0 ? [...list, own] : [...list.slice(0, at), own, ...list.slice(at)];
  }, [value, emptyLabel]);
  return (
    <SelectInput
      {...rest}
      value={value}
      options={options}
      search={timesFor}
      searchPlaceholder="Type a time, like 8:10"
    />
  );
}
