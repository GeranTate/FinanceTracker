import { useState } from "react";
import type { Goal, Snapshot } from "./types";
import {
  cadenceLabel,
  completionForecast,
  milestonePaces,
  type ContributionCadence,
} from "./lib/goalPlanning";
import { dateLabel, money, today } from "./lib/savings";
import { nextPayday, paySchedule } from "./lib/paySchedule";

export default function GoalPaces({
  data,
  goal,
  compact = false,
  previewBalance,
}: {
  data: Snapshot;
  goal: Goal;
  compact?: boolean;
  previewBalance?: number;
}) {
  const [cadence, setCadence] = useState<ContributionCadence>("week");
  const now = today(data.settings.timezone),
    currency = data.settings.currency;
  const rows = milestonePaces(data, goal, now, cadence, previewBalance);
  const beforeRows =
    previewBalance === undefined
      ? []
      : milestonePaces(data, goal, now, cadence);
  const scheduled = goal.start_date > now;
  const hasPaycheck = paySchedule(data.settings).cadence !== "daily";
  return (
    <div className={`goal-paces ${compact ? "compact" : ""}`}>
      <div className="goal-paces-heading">
        <span className="eyebrow">
          {previewBalance !== undefined
            ? "After this contribution"
            : scheduled
              ? "Contributions once started"
              : "Needed from today"}
        </span>
        <select
          aria-label={`Contribution frequency for ${goal.name}`}
          value={cadence}
          onChange={(e) => setCadence(e.target.value as ContributionCadence)}
        >
          <option value="week">Weekly</option>
          <option value="month">Monthly</option>
          {hasPaycheck && <option value="paycheck">Per paycheck</option>}
        </select>
      </div>
      {rows.map((row) => {
        const m = row.milestone;
        const forecast =
          !compact && previewBalance === undefined && !scheduled
            ? completionForecast(data, goal, m, now)
            : null;
        return (
          <div className="goal-pace-row" key={m.id}>
            <div className="goal-pace-title">
              <span>
                {m.name} <small>{m.is_primary ? "MAIN" : "OPTIONAL"}</small>
              </span>
              <span>
                {money(m.target, currency, true)} · {dateLabel(m.due_date)}
              </span>
            </div>
            <div className="goal-pace-amount">
              <strong>
                {previewBalance !== undefined && (
                  <>
                    {money(
                      beforeRows.find((before) => before.milestone.id === m.id)
                        ?.amount || 0,
                      currency,
                    )}{" "}
                    →{" "}
                  </>
                )}
                {row.funded
                  ? "Funded"
                  : row.overdue
                    ? `${money(row.remaining, currency)} remaining`
                    : `${money(row.amount, currency)} / ${cadenceLabel(cadence)}${m.is_primary ? "" : " total"}`}
              </strong>
              {!row.funded && !row.overdue && !m.is_primary && (
                <span>+{money(row.extra, currency)} over main</span>
              )}
            </div>
            <p className="goal-pace-original">
              Original plan: {money(row.original, currency)} /{" "}
              {cadenceLabel(cadence)}
              {row.overdue ? " · Deadline passed" : ""}
            </p>
            {row.earlierOverdue > 0 && (
              <p className="fine-print">
                Includes {money(row.earlierOverdue, currency)} overdue on an
                earlier milestone, needed now.
              </p>
            )}
            {cadence === "paycheck" &&
              !row.funded &&
              !row.overdue &&
              m.due_date < nextPayday(now, paySchedule(data.settings)) && (
                <p className="fine-print">
                  Due before the next payday; reserve the remainder now.
                </p>
              )}
            {forecast && !forecast.funded && (
              <p className="goal-forecast">
                At your recent pace: {dateLabel(forecast.date)}{" "}
                <span>
                  (
                  {forecast.date <= m.due_date
                    ? "by your deadline"
                    : "after your deadline"}
                  )
                </span>
              </p>
            )}
          </div>
        );
      })}
      {!compact && previewBalance === undefined && !scheduled && (
        <p className="fine-print">
          Completion estimates use net savings over the last 28 days (or since
          starting, with at least 7 days of history). Transfers out and
          corrections reduce that pace. Without positive recent savings, no date
          is projected.
        </p>
      )}
      {rows.length > 1 && !compact && (
        <p className="fine-print">
          All milestones share one balance. Optional amounts are totals,
          including the pace needed for earlier deadlines; don’t add them
          together.
        </p>
      )}
    </div>
  );
}
