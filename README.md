# Finance Tracker

A personal savings planner built with React, TypeScript, Vite, and Supabase PostgreSQL. Cloudflare hosting is a separate step.

## Run locally

Use Node 22+ (see .nvmrc). A project-local Node 22 runtime is also installed as a dev dependency, so npm scripts work on this machine's older default runtime.

    npm ci
    cp .env.example .env.local
    # Set VITE_SUPABASE_PUBLISHABLE_KEY in .env.local
    npm run dev

Open http://127.0.0.1:5173. The local environment file is already configured in the original working directory and is ignored by Git.

| Variable                      | Value                                    |
| ----------------------------- | ---------------------------------------- |
| VITE_SUPABASE_URL             | https://bravhgfuufazqhkymtrs.supabase.co |
| VITE_SUPABASE_PUBLISHABLE_KEY | Your project's publishable key           |

These VITE\_ values are included in the browser bundle. Use only a publishable key. The app needs no service-role key, secret key, database password, or management token.

The development sign-in page includes a **read-only sample-data demo**. Demo data stays in memory and never writes to Supabase. The demo button is omitted from production builds.

## Database

The initial migration is [supabase/migrations/20261112213024_initial_finance_tracker.sql](supabase/migrations/20261112213024_initial_finance_tracker.sql). It was applied to the linked Supabase project through the SQL Editor on November 12, 2026. **Do not run it a second time on that project.**

The additive `20261116165156_income_purchases_and_scheduled_goals.sql` migration adds income settings, owner-only purchases, payment links and scheduled-goal rules. It was applied to the live project on November 16, 2026. **Do not replay it there.** It preserves existing savings and transaction records.

For a new empty project, run each migration in filename order once in its SQL Editor as postgres. It runs in one transaction and creates:

- Profiles/settings, goals, milestones, previous plans, accounts, transaction headers, and signed ledger entries.
- Owner-only SELECT policies with RLS on every exposed table.
- Explicit SELECT grants for authenticated users; no anonymous reads or direct client writes.
- A public finance_command RPC with a private implementation, plus a read-only finance_snapshot RPC.
- Ownership checks, integer currency amounts, per-user transaction locking, idempotency keys, and dated overdraft validation.

The private command function uses SECURITY DEFINER with an empty search_path, checks auth.uid(), and is callable only by authenticated users. Public API wrappers use SECURITY INVOKER. Keep finance_private out of the Data API's exposed schemas.

The API settings should be Data API **on**, automatically expose new tables **off**, and automatic RLS **on**. Future migrations must explicitly include grants and RLS.

SQL Editor runs do not register CLI migration history. Before a future CLI deployment, verify the schema and reconcile the initial version as applied using the installed CLI's migration repair command. Do not blindly replay the initial migration.

## First sign-in

The app has no public registration screen. In the Supabase project:

The owner account has now been created, public signups are disabled, and live sign-in was verified. The following steps are retained for reference or adding future users.

1. Go to **Authentication → Users → Add user → Create new user**.
2. Enter your email and choose your own password. Enable **Auto Confirm User** for this manually created account when offered.
3. Disable **Allow new users to sign up** in **Authentication → Sign In / Providers** for the personal version.
4. Sign in locally. Your empty profile and Bank are created automatically.

Do not share your password in chat. Additional users can later be provisioned the same way; each has independent data.

Password reset uses Supabase email delivery. Allow the local URL http://127.0.0.1:5173 in Auth redirect settings before testing resets. When deploying, set the final HTTPS site URL and redirect allowlist. Normal password sign-in does not require redirects.

## Behavior

- Goals have one main milestone and optional intermediate/stretch milestones, all sharing one balance. Cumulative targets and dates increase together.
- All starting goal savings and later goal contributions come from Bank. Deposit new money into Bank first; allocations never increase total tracked cash.
- Original weekly/monthly plans stay fixed. Catch-up schedules recalculate from today. Calendar months, partial periods, and exact-cent installment rounding are supported.
- Status compares saved money with the original baseline. Past deadlines show overdue. Charts compare main and stretch schedules separately; cumulative milestones share a balance.
- Future-start goals are scheduled with zero opening savings. Deposits/transfers are blocked until their start date, and they do not reduce the current income forecast. Scheduled plans can be edited or archived.
- Settings include hourly rate, gross/take-home designation, optional weekly hours, and an optional weekly savings budget.
- Combined feasibility checks count cumulative milestones once and evaluate requirements at each deadline.
- Bank holds unallocated money. Unassigned spending reduces Bank.
- Purchases record the item, amount, optional card label, purchase date and payment due date. Unpaid balances due by the next week/month, including overdue balances, reduce the income forecast. Recording partial/full payments reduces Bank and the outstanding balance atomically; reversing the payment restores both. No actual bank/card payments are sent. Interest and fees must be entered manually.
- Acquisition requires a funded main milestone. The actual cost leaves the tracker, surplus returns to Bank, and a shortfall comes from Bank. Negative balances are blocked.
- Acquisition closes the whole goal, including stretch milestones, while preserving history.
- Editing a plan creates a new baseline at today's balance and preserves the previous plan in the export.
- Corrections append reversals on the original date. Dated overdrafts are rejected. Transactions involving closed goals and acquisitions cannot be reversed through the UI.
- Empty goals can be archived and restored from **My goals → Archived**. Restoring returns the same goal, milestones, and deadlines to Active without moving money. JSON export includes transactions, goals, milestones, settings, and previous plans.

The overview separates goal savings, Bank, and total tracked cash. Acquired purchases are not current savings. Currency stays fixed after recording money. The app does not perform currency conversion or estimate living expenses, interest, or investment returns.

The overview shows estimated take-home minus required contributions to all current main milestones minus upcoming unpaid purchases. Monthly income is annual income / 12; monthly goal pace is daily catch-up × 7 × 52 / 12, capped at remaining savings. Overdue targets reserve their full remainder. Stretch targets are optional. This is an income forecast before living expenses, not the Bank balance. Paid purchase obligations are no longer reserved in the forecast; their cash outflow remains in Bank.

Settings default to **US / Georgia, single, tax year 2026**. The wage estimator includes progressive federal tax and standard deductions, Georgia’s 4.99% income tax with a $15,000 single/head-of-household or $30,000 joint standard deduction, employee Social Security (6.2%, $184,500 wage base), Medicare and Additional Medicare. Traditional workplace retirement reduces income taxes; Section 125 health benefits also reduce FICA. Other post-tax deductions reduce net pay. Users may instead enter actual monthly take-home; hourly take-home rates are not taxed again. Other household income, credits, dependents, itemizing, special deductions and self-employment are excluded. The explicitly labeled 2026 tables need annual review; no future-year accuracy is implied.

Sources checked November 16, 2026: [IRS 2026 brackets and standard deductions](https://www.irs.gov/pub/irs-drop/rp-25-32.pdf), [Georgia DOR tax updates](https://dor.georgia.gov/taxes/important-tax-updates), [SSA wage base](https://www.ssa.gov/OACT/COLA/cbb.html), [IRS Additional Medicare](https://www.irs.gov/taxtopics/tc560).

## Verification

    npm test
    npm run build

Tests apply all actual migrations to embedded PostgreSQL (PGlite), using two simulated authenticated identities. They cover transfers, acquisitions above/below savings, overdrafts, retries, reversals, owner isolation, direct-write restrictions, plan history, calendar boundaries, shared milestones, tax cases, future starts and purchase payment reconciliation.

Live checks:

- [supabase/verify.sql](supabase/verify.sql) inspects grants, RLS, and function permissions.
- [supabase/smoke-test.sql](supabase/smoke-test.sql) exercises real auth helpers and ledger operations with synthetic records that roll back. No credentials or lasting test users are created.
- Check that the public key cannot read private data:

      ./node_modules/.bin/node --env-file=.env.local scripts/check-connection.mjs

The expanded live rollback smoke test passed on November 16, 2026, including income settings, future goal restrictions, purchase payments/reversals and owner isolation. Tests validate sequential operations and SQL locking is present; a true simultaneous multi-connection load test has not been performed.

## Hosting later

Cloudflare Workers configuration is included in wrangler.jsonc. For the existing financetracker Worker, connect GeranTate/FinanceTracker on branch main with the repository root as the root directory, set the build command to npm run build, and set the deploy command to npx wrangler deploy.

The selected production domain is mypersonalfinancetracker.com, declared as a Worker Custom Domain in wrangler.jsonc. In Supabase Authentication → URL Configuration, set the Site URL to https://mypersonalfinancetracker.com and add that exact address to the redirect allowlist. Preserve the local redirect entry for local development.

Under **Settings → Builds → Build variables and secrets**, configure VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY before building. These must be available during the Vite build, rather than only as Worker runtime variables. The .nvmrc pins the Node version; an explicit NODE_VERSION override is optional.

After publishing, add the chosen HTTPS application URL to Supabase Auth's Site URL and redirect allowlist for password reset. Keep Cloudflare Access enabled for this Worker. No Cloudflare D1, KV, R2, or Supabase service-role binding is needed.

Production output is dist/, created by npm run build. Configure Node 22+ and both VITE\_ variables when deploying. No Cloudflare resources or deployments are changed by the repository's scripts.

Supabase sign-in and RLS remain necessary when the frontend is behind Cloudflare Access.

## Subscriptions and credit reserves

The subscriptions migration adds owner-only recurring schedules, a configurable credit due day (1–31), and links each automatic purchase to its schedule and charge date. The migration and `supabase/subscriptions-cron.sql` were applied to the live project on November 16, 2026; do not replay the migration there. For a new project, apply this migration after the prior migrations, then run the cron setup. This uses Supabase pg_cron; no actual credit-card charge or payment is sent. Initializing/refreshing the app also catches up missed charges. A per-owner lock and unique subscription/date constraint prevent duplicates.

Choose **Credit payment due day** in Settings before adding subscriptions. New purchases default to that day in the following calendar month; shorter months use their last day. Existing purchase dates stay fixed. Weekly, monthly and yearly subscriptions create credit purchases on renewal, using the original calendar anchor. Pausing stops future charges; editing applies to future charges, leaving issued purchases intact. Resume with an explicit next charge date.

Bank shows total cash, cash minus all unpaid credit purchases (including issued subscription charges), and cash minus that credit plus unissued subscription renewals through the next calendar month. These buckets are disjoint: a generated purchase replaces its projected renewal. Partial payments decrease cash and the matching obligation equally. Income forecasting reserves subscription renewals by charge date during the selected week/month, even if the card payment is due later. Issued subscription purchases in that charge window remain reserved at their unpaid balance; anything already counted as due credit is not added again. The renewal window excludes its ending day so a monthly boundary does not reserve two monthly renewals.

Optional Bank minimum/maximum amounts are advisory, compared against cash after commitments. Purchase and spending forms flag crossing the minimum; ledger actions remain allowed as long as actual Bank cash is sufficient.

The overview retains the combined savings chart and also shows a chart for each active goal. Individual charts use a solid blue main-target plan, a separately labeled dotted line for each secondary/stretch milestone, and green recorded savings. The same individual milestone lines appear in goal details.

Goal cards, individual overview charts, and goal details show all milestone contribution amounts without opening a milestone tab. Amounts recalculate from the remaining balance and time, alongside the original plan. Weekly and average monthly views are always available; a configured pay schedule adds per-paycheck amounts based on actual paydays remaining, including today when it is a payday. When no payday remains before a deadline, the remainder must be reserved now. Stretch amounts are cumulative totals that retain the pace required by earlier deadlines, with the extra over the main pace shown separately. Do not add milestone totals together. The overview highlights current main contributions separately from the minimum steady pace across deadlines and future starts.

Charts offer 1 month, 3 months, 6 months, 1 year, and full-time ranges, showing only intervals that fit the planned timeline. Short views show recent history and the near-term plan by default, with previous/next navigation and a Today shortcut. Axes rescale to the visible dates; hover, tap, or use the keyboard-accessible date slider to inspect savings and each plan. Future dates never display projected amounts as recorded savings.

Goal details estimate completion using the last 28 days of net savings, shortened to the goal's age with at least 7 days of history. Opening-day balances are excluded from the observed rate; transfers out and reversals reduce it. No completion date is projected without positive recent savings, or beyond 100 years. These estimates do not change deadlines. Funding forms preview the before/after contribution amounts for the main and all optional milestones before saving.

## Pay periods and Emergency Fund

Settings support weekly (weekday), every two weeks (known payday anchor), twice monthly (two days), or monthly (day) comparisons, with daily comparison retained until a schedule is chosen. Status and ahead/behind amounts compare saved balances with the original linear plan at the latest payday on or before today, bounded by the plan’s starting baseline. On payday the contribution is due; between paydays the expected amount stays fixed. Month-end dates clamp to shorter months. A goal’s final deadline still requires its full target even between paydays. Chart paths and catch-up contribution calculations remain linear/daily.

Emergency Fund is its own ledger account, excluded from Bank spending capacity, goal totals, charts and required main-milestone savings. Total tracked cash includes Bank + goals + Emergency Fund. The Emergency Fund page supports allocations from Bank, transfers to/from Bank, an optional reserve target, and emergency expenses with a reason and confirmation. Cash and dated-overdraft protections apply. History supports corrections.

Use **Emergency Fund → Move an existing goal** to transfer a goal’s entire balance into the reserve and archive that goal. No cash is created or spent; the former goal’s transactions and milestones remain in history/export. If no reserve target is set, its main target is copied. This is a deliberate one-time action; existing goals are not automatically reclassified.

The additive `20261117215821_pay_periods_and_emergency_fund.sql` migration extends existing owner-only profiles/accounts and the command function. It does not introduce new data access grants. It was applied to the live project on November 17, 2026; do not replay it there. The rollback smoke test passed for pay settings, Emergency Fund accounting, goal conversion, cash preservation and owner isolation. For a new project, apply once after earlier migrations.

## Bank is the funding source

New money enters through Bank deposits only. Goal Add savings, starting allocations when creating a goal, and Emergency Fund Add savings all transfer tracked Bank cash. The database also enforces this for older clients still sending goal/ Emergency Fund deposit commands or an opening_source of new. Insufficient funds and dated overdrafts roll back the whole request. Existing ledger entries are preserved. Initial goal allocations use the goal start date, so Bank must have held that cash on that date.

The `20261124033701_bank_is_only_funding_source.sql` migration was applied to the live project on November 23, 2026. The focused live rollback smoke test passed for goal funding, Emergency Fund allocations, legacy starting allocations, retry idempotency, and insufficient-funds rollback; all synthetic records were rolled back. Do not replay the migration there.
