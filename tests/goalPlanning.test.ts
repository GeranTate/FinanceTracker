import { test } from "node:test";
import assert from "node:assert/strict";
import { makeDemo } from "../src/lib/demo";
import {
  completionForecast,
  contribution,
  currentMainWeekly,
  milestonePaces,
  paydayCount,
} from "../src/lib/goalPlanning";
import {
  addMonths,
  availableRanges,
  chartWindow,
} from "../src/lib/chartWindow";
import type { Milestone } from "../src/types";
import { primarySavings, today } from "../src/lib/savings";

const data = makeDemo();
const milestone: Milestone = {
  id: "m",
  goal_id: "home",
  user_id: "demo",
  name: "Main",
  target: 280000,
  baseline_balance: 0,
  baseline_date: "2026-11-06",
  due_date: "2026-12-04",
  is_primary: true,
};

test("current contributions fall after deposits while original pace stays fixed", () => {
  for (const cadence of ["week", "month", "paycheck"] as const) {
    const before = contribution(
      milestone,
      140000,
      "2026-11-20",
      data.settings,
      cadence,
    );
    const after = contribution(
      milestone,
      210000,
      "2026-11-20",
      data.settings,
      cadence,
    );
    assert.ok(after < before);
    assert.equal(
      contribution(milestone, 0, "2026-11-20", data.settings, cadence, true),
      contribution(
        milestone,
        210000,
        "2026-11-20",
        data.settings,
        cadence,
        true,
      ),
    );
    assert.equal(
      contribution(
        milestone,
        milestone.target,
        "2026-11-20",
        data.settings,
        cadence,
      ),
      0,
    );
  }
  assert.equal(
    contribution(milestone, 0, "2026-11-01", data.settings, "week"),
    70000,
  );
  assert.equal(
    contribution(milestone, 200000, "2026-12-05", data.settings, "week"),
    80000,
  );
});

test("paycheck amounts count actual paydays including today and the deadline", () => {
  const settings = {
    ...data.settings,
    pay_schedule: {
      ...data.settings.pay_schedule!,
      cadence: "weekly" as const,
      weekday: 5,
    },
  };
  assert.equal(paydayCount("2026-11-20", "2026-12-04", settings), 3);
  assert.equal(
    contribution(milestone, 100000, "2026-11-20", settings, "paycheck"),
    60000,
  );
  assert.equal(paydayCount("2026-11-21", "2026-11-26", settings), 0);
  assert.equal(
    contribution(
      { ...milestone, due_date: "2026-11-26" },
      100000,
      "2026-11-21",
      settings,
      "paycheck",
    ),
    180000,
  );
  const monthly = {
    ...settings,
    pay_schedule: {
      ...settings.pay_schedule,
      cadence: "monthly" as const,
      day1: 31,
    },
  };
  assert.equal(paydayCount("2028-01-31", "2028-03-31", monthly), 3);
});

test("stretch totals retain the main deadline without double-counting balances", () => {
  const d = makeDemo();
  d.milestones = [
    milestone,
    {
      ...milestone,
      id: "stretch",
      name: "Stretch",
      target: 350000,
      due_date: "2027-03-04",
      is_primary: false,
    },
  ];
  const rows = milestonePaces(d, d.goals[0], "2026-11-20", "week", 0);
  assert.equal(rows[0].amount, 140000);
  assert.equal(rows[1].amount, 140000);
  assert.equal(rows[1].extra, 0);
  const fundedMain = milestonePaces(
    d,
    d.goals[0],
    "2026-11-20",
    "week",
    280000,
  );
  assert.equal(fundedMain[0].amount, 0);
  assert.ok(fundedMain[1].amount > 0);
  assert.equal(fundedMain[1].extra, fundedMain[1].amount);
  const late = milestonePaces(d, d.goals[0], "2026-12-05", "week", 100000)[1];
  assert.equal(late.overdue, false);
  assert.equal(late.earlierOverdue, 180000);
});

test("scheduled and funded goals add no current requirement", () => {
  const d = makeDemo();
  d.goals = [{ ...d.goals[0], start_date: "2027-01-01" }];
  assert.equal(currentMainWeekly(d, "2026-11-20"), 0);
});

test("overview and milestone contributions stay consistent after a saved deposit", () => {
  const d = makeDemo(),
    on = today(d.settings.timezone);
  const before = currentMainWeekly(d, on);
  d.transactions.push({
    ...d.transactions[0],
    id: "new-saving",
    effective_date: on,
  });
  d.entries.push({
    ...d.entries[0],
    id: "new-saving",
    account_id: "home",
    transaction_id: "new-saving",
    amount: 20000,
  });
  const after = currentMainWeekly(d, on);
  assert.ok(after < before);
  const income = primarySavings(d, on);
  assert.equal(after, income.weekly);
  for (const row of income.rows) {
    assert.equal(
      milestonePaces(d, row.goal, on).find((r) => r.milestone.is_primary)
        ?.amount,
      row.weekly,
    );
    assert.equal(
      milestonePaces(d, row.goal, on, "month").find(
        (r) => r.milestone.is_primary,
      )?.amount,
      row.monthly,
    );
  }
});

test("completion forecasts use recent net savings and exclude initial funding", () => {
  const d = makeDemo(),
    goal = { ...d.goals[0], start_date: "2026-11-01" };
  d.goals = [goal];
  d.transactions = [
    { ...d.transactions[0], id: "opening", effective_date: "2026-11-01" },
    { ...d.transactions[0], id: "deposit", effective_date: "2026-11-10" },
    { ...d.transactions[0], id: "withdrawal", effective_date: "2026-11-15" },
  ];
  d.entries = [
    {
      ...d.entries[0],
      transaction_id: "opening",
      account_id: "home",
      amount: 50000,
    },
    {
      ...d.entries[0],
      transaction_id: "deposit",
      account_id: "home",
      amount: 40000,
    },
    {
      ...d.entries[0],
      transaction_id: "withdrawal",
      account_id: "home",
      amount: -20000,
    },
  ];
  const forecast = completionForecast(
    d,
    goal,
    { ...milestone, target: 90000 },
    "2026-11-21",
  );
  assert.equal(forecast?.daily, 1000);
  assert.equal(forecast?.date, "2026-12-11");
  assert.equal(completionForecast(d, goal, milestone, "2026-11-05"), null);
  d.entries[2].amount = -50000;
  assert.equal(completionForecast(d, goal, milestone, "2026-11-21"), null);
});

test("chart ranges honor actual calendar length and clamp month-end dates", () => {
  assert.equal(addMonths("2028-01-31", 1), "2028-02-29");
  assert.equal(addMonths("2027-01-31", 1), "2027-02-28");
  assert.deepEqual(availableRanges("2026-01-01", "2026-05-01"), [1, 3, "full"]);
  assert.deepEqual(availableRanges("2026-01-01", "2026-01-20"), ["full"]);
  assert.deepEqual(availableRanges("2026-01-01", "2028-01-01"), [
    1,
    3,
    6,
    12,
    "full",
  ]);
  for (const anchor of ["2025-01-01", "2026-06-01", "2029-01-01"]) {
    const window = chartWindow(
      "2026-01-01",
      "2028-01-01",
      "2026-11-30",
      3,
      anchor,
    );
    assert.ok(window.start >= "2026-01-01");
    assert.ok(window.end <= "2028-01-01");
    assert.equal(addMonths(window.start, 3), window.end);
  }
  const window = chartWindow("2026-01-01", "2028-01-01", "2026-11-30", 3);
  assert.ok(window.start < "2026-11-30" && window.end > "2026-11-30");
  assert.deepEqual(
    chartWindow("2026-01-01", "2028-01-01", "2026-11-30", "full"),
    { start: "2026-01-01", end: "2028-01-01" },
  );
});
