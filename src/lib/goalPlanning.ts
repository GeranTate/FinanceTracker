import type { Goal, Milestone, Settings, Snapshot } from "../types";
import { accountBalance, addDays, day, goalBalance } from "./savings";
import { latestPayday, nextPayday, paySchedule } from "./paySchedule";

export type ContributionCadence = "week" | "month" | "paycheck";

export function paydayCount(start: string, end: string, settings: Settings) {
  const schedule = paySchedule(settings);
  if (end < start) return 0;
  if (schedule.cadence === "daily") return day(end) - day(start) + 1;
  let date =
    latestPayday(start, schedule) === start
      ? start
      : nextPayday(start, schedule);
  let count = 0;
  while (date <= end) {
    count++;
    date = nextPayday(date, schedule);
  }
  return count;
}

export function contribution(
  m: Milestone,
  balance: number,
  on: string,
  settings: Settings,
  cadence: ContributionCadence,
  original = false,
) {
  const start = original
    ? m.baseline_date
    : on < m.baseline_date
      ? m.baseline_date
      : on;
  const remaining = Math.max(
    0,
    m.target - (original ? m.baseline_balance : balance),
  );
  const days = day(m.due_date) - day(start);
  if (!remaining || days <= 0) return remaining;
  if (cadence === "paycheck")
    return Math.ceil(
      remaining / Math.max(1, paydayCount(start, m.due_date, settings)),
    );
  return Math.min(
    remaining,
    Math.ceil((remaining / days) * (cadence === "week" ? 7 : (7 * 52) / 12)),
  );
}

// A later cumulative milestone must still satisfy all earlier deadlines.
export function milestonePaces(
  data: Snapshot,
  goal: Goal,
  on: string,
  cadence: ContributionCadence = "week",
  balance = goalBalance(data, goal.id),
) {
  const milestones = data.milestones
    .filter((m) => m.goal_id === goal.id)
    .sort(
      (a, b) => a.due_date.localeCompare(b.due_date) || a.target - b.target,
    );
  const main = milestones.find((m) => m.is_primary);
  const mainAmount = main
    ? contribution(main, balance, on, data.settings, cadence)
    : 0;
  return milestones.map((m) => {
    const included = milestones.filter(
      (other) => other.due_date <= m.due_date && other.target <= m.target,
    );
    const amount = Math.max(
      0,
      ...included.map((other) =>
        contribution(other, balance, on, data.settings, cadence),
      ),
    );
    const original = Math.max(
      0,
      ...included.map((other) =>
        contribution(other, balance, on, data.settings, cadence, true),
      ),
    );
    const overdue = m.due_date <= on && m.target > balance;
    const earlierOverdue = Math.max(
      0,
      ...included
        .filter((other) => other.id !== m.id && other.due_date <= on)
        .map((other) => other.target - balance),
    );
    return {
      milestone: m,
      amount,
      original,
      extra: Math.max(0, amount - mainAmount),
      funded: balance >= m.target,
      overdue,
      earlierOverdue,
      remaining: Math.max(0, m.target - balance),
    };
  });
}

export function completionForecast(
  data: Snapshot,
  goal: Goal,
  milestone: Milestone,
  on: string,
) {
  const balance = goalBalance(data, goal.id);
  if (balance >= milestone.target)
    return { date: on, daily: 0, days: 0, funded: true };
  const start =
    goal.start_date > addDays(on, -28) ? goal.start_date : addDays(on, -28);
  const days = day(on) - day(start);
  const account = data.accounts.find((a) => a.goal_id === goal.id);
  if (days < 7 || !account) return null;
  const net =
    accountBalance(data, account.id, on) -
    accountBalance(data, account.id, start);
  if (net <= 0) return null;
  const daysToFinish = Math.ceil((milestone.target - balance) / (net / days));
  // Avoid misleading distant dates and invalid JS dates for tiny savings rates.
  if (daysToFinish > 36525) return null;
  return {
    date: addDays(on, daysToFinish),
    daily: net / days,
    days,
    funded: false,
  };
}

export function currentMainWeekly(data: Snapshot, on: string) {
  return data.goals
    .filter((g) => g.status === "active" && g.start_date <= on)
    .reduce((sum, g) => {
      const m = data.milestones.find((m) => m.goal_id === g.id && m.is_primary);
      return (
        sum +
        (m
          ? contribution(m, goalBalance(data, g.id), on, data.settings, "week")
          : 0)
      );
    }, 0);
}
export const cadenceLabel = (cadence: ContributionCadence) =>
  cadence === "paycheck" ? "paycheck" : cadence;
