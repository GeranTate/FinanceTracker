import { addDays, day } from "./savings";

export type ChartRange = 1 | 3 | 6 | 12 | "full";
export function addMonths(date: string, months: number) {
  const [year, month, dateDay] = date.split("-").map(Number);
  const last = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(dateDay, last)))
    .toISOString()
    .slice(0, 10);
}
export function availableRanges(start: string, end: string): ChartRange[] {
  return [
    ...([1, 3, 6, 12] as const).filter(
      (months) => addMonths(start, months) <= end,
    ),
    "full",
  ];
}
export function chartWindow(
  start: string,
  end: string,
  now: string,
  range: ChartRange,
  anchor?: string,
) {
  if (range === "full") return { start, end };
  const lastStart = addMonths(end, -range);
  // Show recent savings and the near-term plan together.
  const desired =
    anchor ??
    addDays(now, -Math.round((day(addMonths(now, range)) - day(now)) / 3));
  const from =
    desired < start ? start : desired > lastStart ? lastStart : desired;
  return {
    start: from < start ? start : from,
    end:
      addMonths(from < start ? start : from, range) > end
        ? end
        : addMonths(from < start ? start : from, range),
  };
}
