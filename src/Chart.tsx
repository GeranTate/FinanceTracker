import { useId, useState } from "react";
import {
  addMonths,
  availableRanges,
  chartWindow,
  type ChartRange,
} from "./lib/chartWindow";
import GoalPaces from "./GoalPaces";
import {
  statusExpectedSavings,
  periodPlan,
  paySchedule,
  latestPayday,
} from "./lib/paySchedule";
import type { Snapshot } from "./types";
import {
  accountBalance,
  addDays,
  day,
  goalBalance,
  expectedSavings,
  money,
  plan,
  dateLabel,
  today,
} from "./lib/savings";
export default function Chart({
  data: source,
  goalId,
}: {
  data: Snapshot;
  goalId?: string;
}) {
  const gradientId = useId().replaceAll(":", "");
  const [range, setRange] = useState<ChartRange>(3);
  const [anchor, setAnchor] = useState<string>();
  const [inspected, setInspected] = useState<string>();
  const data = goalId
    ? { ...source, goals: source.goals.filter((g) => g.id === goalId) }
    : source;
  const now = today(data.settings.timezone),
    active = data.goals.filter((g) => g.status === "active");
  const main = data.milestones.filter(
    (m) => m.is_primary && active.some((g) => g.id === m.goal_id),
  );
  if (!main.length)
    return (
      <div className="chart-empty">
        <div className="chart-empty-lines">
          <i />
          <i />
          <i />
        </div>
        <p>Your first goal is the start of the curve.</p>
      </div>
    );
  const milestones = data.milestones.filter((m) =>
    active.some((g) => g.id === m.goal_id),
  );
  const hasStretch = milestones.some((m) => !m.is_primary);
  const stretchMilestones = milestones
    .filter((m) => !m.is_primary)
    .sort((a, b) => a.due_date.localeCompare(b.due_date));
  const stretchColors = [
    "#8a72a0",
    "#bc7841",
    "#558497",
    "#aa627c",
    "#647d48",
    "#7a6b50",
  ];
  const fullStart = milestones.reduce(
    (s, m) => (m.baseline_date < s ? m.baseline_date : s),
    active.reduce(
      (s, g) => (g.start_date < s ? g.start_date : s),
      active[0].start_date,
    ),
  );
  const fullEnd = milestones.reduce(
    (s, m) => (m.due_date > s ? m.due_date : s),
    addDays(now, 1),
  );
  const plannedEnd = milestones.reduce(
    (end, m) => (m.due_date > end ? m.due_date : end),
    milestones[0].due_date,
  );
  const ranges = availableRanges(fullStart, plannedEnd);
  const selectedRange = ranges.includes(range)
    ? range
    : ranges.includes(1)
      ? 1
      : "full";
  const { start, end } = chartWindow(
    fullStart,
    fullEnd,
    now,
    selectedRange,
    anchor,
  );
  const days = Math.max(1, day(end) - day(start)),
    steps = 32;
  const dates = Array.from({ length: steps + 1 }, (_, i) =>
    addDays(start, Math.round((days * i) / steps)),
  );
  dates.push(
    now,
    ...milestones.flatMap((m) => [m.baseline_date, m.due_date]),
    ...active.map((g) => g.start_date),
    ...data.transactions
      .map((t) => t.effective_date)
      .filter((d) => d >= start && d <= end),
  );
  dates.sort();
  const points = [...new Set(dates)]
    .filter((date) => date >= start && date <= end)
    .map((date) => {
      const expected = expectedSavings(data, date);
      const stretch = expectedSavings(data, date, true);
      const actual = active.reduce((sum, g) => {
        const a = data.accounts.find((a) => a.goal_id === g.id);
        return sum + (a ? accountBalance(data, a.id, date) : 0);
      }, 0);
      return { date, expected, stretch, actual };
    });
  const max =
    Math.max(
      100,
      ...points.map((p) =>
        Math.max(
          p.expected,
          p.stretch,
          p.date <= now ? p.actual : 0,
          ...stretchMilestones.map((m) =>
            p.date < m.baseline_date ? 0 : plan(m, 0, p.date).expected,
          ),
        ),
      ),
    ) * 1.15;
  const plotLeft = 100,
    plotWidth = 656;
  const x = (date: string) =>
      plotLeft + ((day(date) - day(start)) / days) * plotWidth,
    y = (amount: number) => 212 - (amount / max) * 180;
  const actual = points.filter((p) => p.date <= now);
  const plannedPath = points
    .map((p, i) => `${i ? "L" : "M"}${x(p.date)},${y(p.expected)}`)
    .join(" ");
  const stretchPath = points
    .map((p, i) => `${i ? "L" : "M"}${x(p.date)},${y(p.stretch)}`)
    .join(" ");
  const individualStretchPaths = stretchMilestones.map((m, index) => ({
    milestone: m,
    color: stretchColors[index % stretchColors.length],
    path: points
      .map(
        (p, i) =>
          `${i ? "L" : "M"}${x(p.date)},${y(p.date < m.baseline_date ? 0 : plan(m, 0, p.date).expected)}`,
      )
      .join(" "),
  }));
  const actualPath = actual
    .map((p, i) => `${i ? "L" : "M"}${x(p.date)},${y(p.actual)}`)
    .join(" ");
  const current = active.reduce((s, g) => s + goalBalance(data, g.id), 0);
  const difference = current - statusExpectedSavings(data, now),
    stretchDifference = current - statusExpectedSavings(data, now, true);
  const pace = (difference: number) =>
    Math.abs(difference) <= 1
      ? "On track"
      : `${money(Math.abs(difference), data.settings.currency)} ${difference < -1 ? "behind" : "ahead"}`;
  const inspectDate =
    inspected && inspected >= start && inspected <= end
      ? inspected
      : now >= start && now <= end
        ? now
        : start;
  const inspectActual = active.reduce((sum, g) => {
    const account = data.accounts.find((a) => a.goal_id === g.id);
    return sum + (account ? accountBalance(data, account.id, inspectDate) : 0);
  }, 0);
  const title = goalId ? active[0]?.name : "All goals";
  return (
    <>
      <div className="chart-controls">
        <div
          className="segmented chart-ranges"
          role="group"
          aria-label={`${title} chart range`}
        >
          {ranges.map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={selectedRange === value}
              className={selectedRange === value ? "selected" : ""}
              onClick={() => {
                setRange(value);
                setAnchor(undefined);
                setInspected(undefined);
              }}
            >
              {value === "full"
                ? "Full time"
                : value === 12
                  ? "1 year"
                  : `${value} ${value === 1 ? "month" : "months"}`}
            </button>
          ))}
        </div>
        <div className="chart-navigation">
          <button
            type="button"
            aria-label={`Previous period for ${title}`}
            disabled={selectedRange === "full" || start <= fullStart}
            onClick={() => {
              if (selectedRange !== "full")
                setAnchor(addMonths(start, -selectedRange));
              setInspected(undefined);
            }}
          >
            ← Previous
          </button>
          <button
            type="button"
            onClick={() => {
              setAnchor(undefined);
              setInspected(undefined);
            }}
          >
            Today
          </button>
          <button
            type="button"
            aria-label={`Next period for ${title}`}
            disabled={selectedRange === "full" || end >= fullEnd}
            onClick={() => {
              if (selectedRange !== "full")
                setAnchor(addMonths(start, selectedRange));
              setInspected(undefined);
            }}
          >
            Next →
          </button>
        </div>
        <p className="chart-visible-dates">
          {dateLabel(start)} – {dateLabel(end)}
        </p>
      </div>
      <div className="chart-summary">
        <span className={difference < -1 ? "behind-text" : ""}>
          Main plan: <strong>{pace(difference)}</strong>
        </span>
        {goalId
          ? stretchMilestones.map((m) => (
              <span key={m.id}>
                {m.name}:{" "}
                <strong>
                  {pace(
                    current -
                      (now < m.baseline_date
                        ? 0
                        : periodPlan(m, 0, now, data.settings).expected),
                  )}
                </strong>
              </span>
            ))
          : hasStretch && (
              <span>
                Stretch plan: <strong>{pace(stretchDifference)}</strong>
              </span>
            )}
      </div>
      {paySchedule(data.settings).cadence !== "daily" && (
        <p className="chart-period-note">
          Status through the latest payday,{" "}
          {dateLabel(latestPayday(now, paySchedule(data.settings)), true)}.
          Lines show the continuous daily plan; deadlines still apply.
        </p>
      )}
      <div className="chart-legend">
        <span>
          <i />
          Saved
        </span>
        <span className={goalId ? "individual-main-legend" : undefined}>
          <i />
          {goalId
            ? `${main[0].name} · ${money(main[0].target, data.settings.currency, true)}`
            : "Main plan"}
        </span>
        {goalId
          ? individualStretchPaths.map(({ milestone: m, color }) => (
              <span className="individual-stretch-legend" key={m.id}>
                <i style={{ borderColor: color }} />
                {m.name} · {money(m.target, data.settings.currency, true)}
              </span>
            ))
          : hasStretch && (
              <span className="stretch-legend">
                <i />
                With stretch targets
              </span>
            )}
      </div>
      <svg
        className="savings-chart"
        onPointerMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const position = Math.max(
            0,
            Math.min(
              1,
              (((event.clientX - rect.left) / rect.width) * 790 - plotLeft) /
                plotWidth,
            ),
          );
          setInspected(addDays(start, Math.round(days * position)));
        }}
        onPointerDown={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const position = Math.max(
            0,
            Math.min(
              1,
              (((event.clientX - rect.left) / rect.width) * 790 - plotLeft) /
                plotWidth,
            ),
          );
          setInspected(addDays(start, Math.round(days * position)));
        }}
        viewBox="0 0 790 258"
        role="img"
        aria-label={`${goalId ? active[0]?.name : "Savings plan for your active goals"}. Currently saved ${money(current, data.settings.currency)}. ${goalId ? "Solid blue is the main target; each dotted line is a separate stretch milestone; green is recorded savings." : "Solid green is recorded savings; gray dashed is the main plan; purple dashed includes stretch targets."} Main plan: ${pace(difference)}.`}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#388a70" stopOpacity=".19" />
            <stop offset="100%" stopColor="#388a70" stopOpacity=".01" />
          </linearGradient>
        </defs>
        {[0, 0.33, 0.66, 1].map((t) => (
          <g key={t}>
            <line
              x1={plotLeft}
              x2="756"
              y1={y(t * max)}
              y2={y(t * max)}
              stroke="#e8ebe5"
              strokeDasharray="3 5"
            />
            <text x="84" y={y(t * max) + 4} textAnchor="end">
              {new Intl.NumberFormat("en-US", {
                style: "currency",
                currency: data.settings.currency,
                notation: "compact",
                maximumFractionDigits: 1,
              }).format((t * max) / 100)}
            </text>
          </g>
        ))}
        {goalId
          ? individualStretchPaths.map(({ milestone: m, color, path }) => (
              <path
                key={m.id}
                d={path}
                fill="none"
                stroke={color}
                strokeWidth="2.2"
                strokeDasharray="2 5"
                strokeLinecap="round"
              >
                <title>
                  {m.name}: {money(m.target, data.settings.currency)} by{" "}
                  {dateLabel(m.due_date)}
                </title>
              </path>
            ))
          : hasStretch && (
              <path
                d={stretchPath}
                fill="none"
                stroke="#8a72a0"
                strokeWidth="2"
                strokeDasharray="3 5"
              />
            )}
        <path
          d={plannedPath}
          fill="none"
          stroke={goalId ? "#43688b" : "#afb7a6"}
          strokeWidth={goalId ? "2.5" : "2"}
          strokeDasharray={goalId ? undefined : "6 6"}
        >
          <title>
            {goalId
              ? `${main[0].name}: ${money(main[0].target, data.settings.currency)} by ${dateLabel(main[0].due_date)}`
              : "Combined main savings plan"}
          </title>
        </path>
        {actual.length > 0 && (
          <>
            <path
              d={`${actualPath} L${x(actual[actual.length - 1].date)},212 L${x(actual[0].date)},212 Z`}
              fill={`url(#${gradientId})`}
            />
            <path
              d={actualPath}
              fill="none"
              stroke="#25715b"
              strokeWidth="3"
              strokeLinejoin="round"
            />
          </>
        )}
        {now >= start && now <= end && (
          <>
            <circle
              cx={x(now)}
              cy={y(current)}
              r="5"
              fill="#25715b"
              stroke="white"
              strokeWidth="3"
            />
            <line
              x1={x(now)}
              x2={x(now)}
              y1="20"
              y2="212"
              stroke="#25715b"
              opacity=".18"
            />
            <text
              x={Math.max(86, Math.min(730, x(now)))}
              y="15"
              textAnchor="middle"
              className="today-label"
            >
              TODAY
            </text>
          </>
        )}
        <line
          x1={x(inspectDate)}
          x2={x(inspectDate)}
          y1="26"
          y2="212"
          stroke="#43688b"
          opacity=".35"
          strokeDasharray="3 4"
        />
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const date = addDays(start, Math.round(days * t));
          return (
            <text key={t} x={x(date)} y="242" textAnchor="middle">
              {new Date(date + "T12:00:00Z").toLocaleDateString("en-US", {
                timeZone: "UTC",
                month: "short",
                ...(days <= 190
                  ? { day: "numeric" as const }
                  : { year: "2-digit" as const }),
              })}
            </text>
          );
        })}
      </svg>
      <div className="chart-inspector">
        <label>
          <span>Inspect a date · {dateLabel(inspectDate)}</span>
          <input
            type="range"
            aria-label={`Inspect ${title} chart date`}
            min={0}
            max={days}
            value={day(inspectDate) - day(start)}
            onChange={(e) =>
              setInspected(addDays(start, Number(e.target.value)))
            }
            aria-valuetext={dateLabel(inspectDate)}
          />
        </label>
        <div className="chart-readout" aria-live="polite">
          <span>
            Saved{" "}
            <strong>
              {inspectDate <= now
                ? money(inspectActual, data.settings.currency)
                : "Future date"}
            </strong>
          </span>
          <span>
            Main plan{" "}
            <strong>
              {money(
                expectedSavings(data, inspectDate),
                data.settings.currency,
              )}
            </strong>
          </span>
          {goalId
            ? stretchMilestones.map((m) => (
                <span key={m.id}>
                  {m.name}{" "}
                  <strong>
                    {money(
                      inspectDate < m.baseline_date
                        ? 0
                        : plan(m, 0, inspectDate).expected,
                      data.settings.currency,
                    )}
                  </strong>
                </span>
              ))
            : hasStretch && (
                <span>
                  With stretch{" "}
                  <strong>
                    {money(
                      expectedSavings(data, inspectDate, true),
                      data.settings.currency,
                    )}
                  </strong>
                </span>
              )}
        </div>
      </div>
      {goalId && active[0] && (
        <GoalPaces data={data} goal={active[0]} compact />
      )}
      {hasStretch && (
        <p className="fine-print">
          {goalId
            ? "Solid blue shows the main target. Each dotted line follows a stretch milestone’s own target and date. Green shows recorded savings; all milestones share this goal’s balance."
            : "Stretch targets share each goal’s balance. The purple line tracks the combined pace needed for all milestones."}
        </p>
      )}
    </>
  );
}
