import { useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Bike, TrendingUp } from "lucide-react";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import { formatExactCurrency } from "../utils/paymentSplit";

function toMillis(val) {
  if (!val) return 0;
  if (typeof val === "object" && val !== null) {
    if (typeof val.toMillis === "function") return val.toMillis();
    if (typeof val.toDate === "function") return val.toDate().getTime();
    if ("seconds" in val) {
      const sec = Number(val.seconds);
      return Number.isFinite(sec) ? sec * 1000 : 0;
    }
  }
  if (typeof val === "string" || typeof val === "number") {
    const ms = new Date(val).getTime();
    return Number.isFinite(ms) ? ms : 0;
  }
  return 0;
}

function getLocalDayKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getLocalMonthKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function startOfLocalDay(date) {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function startOfMondayWeek(date) {
  const copy = startOfLocalDay(date);
  const day = copy.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diffToMonday);
  return copy;
}

function formatAxisRupee(value) {
  const num = Number(value || 0);
  if (num >= 100000) return `₹${(num / 100000).toFixed(1)}L`;
  if (num >= 1000) return `₹${(num / 1000).toFixed(num >= 10000 ? 0 : 1)}k`;
  return `₹${Math.round(num)}`;
}

const SHORT_DATE_FMT = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short"
});

const FULL_DATE_FMT = new Intl.DateTimeFormat("en-IN", {
  weekday: "short",
  day: "numeric",
  month: "short"
});

const MONTH_SHORT_FMT = new Intl.DateTimeFormat("en-IN", {
  month: "short"
});

const MONTH_LONG_FMT = new Intl.DateTimeFormat("en-IN", {
  month: "long",
  year: "numeric"
});

function EarningsTooltip({ active, payload }) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="rounded-xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-700 shadow-lg px-3.5 py-2.5 text-xs min-w-[195px]">
      <div className="font-semibold text-[#1C1C1C] dark:text-neutral-100 mb-1.5">
        {row.tooltipLabel}
      </div>
      <div className="space-y-1 tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="text-neutral-500 dark:text-neutral-400">Total Earned</span>
          <span className="font-bold text-[#24963F] dark:text-emerald-400">
            {formatExactCurrency(row.totalEarnings)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-neutral-500 dark:text-neutral-400">Settled / Pending</span>
          <span className="font-medium text-[#1C1C1C] dark:text-neutral-200">
            {formatExactCurrency(row.settledEarnings)} · {formatExactCurrency(row.pendingEarnings)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 pt-1 border-t border-neutral-100 dark:border-neutral-800">
          <span className="text-neutral-500 dark:text-neutral-400">Completed Drops</span>
          <span className="font-semibold text-[#1C1C1C] dark:text-neutral-100">
            {row.drops} {row.drops === 1 ? "drop" : "drops"}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-neutral-500 dark:text-neutral-400">Avg / Drop</span>
          <span className="font-medium text-neutral-700 dark:text-neutral-300">
            {row.drops > 0 ? formatExactCurrency(row.totalEarnings / row.drops) : "₹0.00"}
          </span>
        </div>
      </div>
    </div>
  );
}

export const DeliveryEarningsChart = ({
  completedDeliveries = [],
  distributions = [],
  transactions = [],
  loading = false,
  onBrowseOpenOrders
}) => {
  // Primary mode: "weekly" or "monthly"
  const [periodMode, setPeriodMode] = useState("weekly");
  // Sub-granularity per mode:
  // weekly -> "8w" (Last 8 Weeks) | "7d" (Last 7 Days)
  // monthly -> "6m" (Last 6 Months) | "30d" (Last 30 Days)
  const [weeklyView, setWeeklyView] = useState("8w");
  const [monthlyView, setMonthlyView] = useState("6m");

  const activeRange = periodMode === "weekly" ? weeklyView : monthlyView;

  const earningEvents = useMemo(() => {
    const distByOrderId = new Map();
    for (const d of distributions) {
      distByOrderId.set(d.orderId || d.id, d);
    }

    const txByOrderId = new Map();
    for (const tx of transactions) {
      if (tx.recipientType !== "delivery_partner" || tx.settlementStatus === "voided") continue;
      if (tx.orderId) {
        const existing = txByOrderId.get(tx.orderId);
        const amt = Number(tx.netAmount || 0);
        if (!existing) {
          txByOrderId.set(tx.orderId, {
            amount: amt,
            isSettled: tx.settlementStatus === "settled",
            ms: toMillis(tx.settledAt ?? tx.updatedAt ?? tx.createdAt)
          });
        } else {
          existing.amount += amt;
          existing.isSettled = existing.isSettled && tx.settlementStatus === "settled";
        }
      }
    }

    const seenOrderIds = new Set();
    const events = [];

    for (const order of completedDeliveries) {
      if (!order?.id) continue;
      seenOrderIds.add(order.id);
      const dist = distByOrderId.get(order.id);
      const txInfo = txByOrderId.get(order.id);
      const ms =
        toMillis(order.deliveredAt ?? order.updatedAt ?? order.createdAt) ||
        txInfo?.ms ||
        0;
      if (!ms) continue;

      const amount = txInfo
        ? txInfo.amount
        : Number(dist?.deliveryPartnerAmount ?? order.deliveryFee ?? 0);
      const isSettled = txInfo
        ? txInfo.isSettled
        : dist?.deliverySettlementStatus === "settled";

      events.push({
        id: order.id,
        ms,
        amount: Number.isFinite(amount) ? amount : 0,
        isSettled,
        drops: 1
      });
    }

    // Include any standalone/unmatched delivery partner payout transactions
    for (const tx of transactions) {
      if (tx.recipientType !== "delivery_partner" || tx.settlementStatus === "voided") continue;
      if (tx.orderId && seenOrderIds.has(tx.orderId)) continue;
      const ms = toMillis(tx.settledAt ?? tx.updatedAt ?? tx.createdAt);
      if (!ms) continue;
      const amount = Number(tx.netAmount || 0);
      events.push({
        id: tx.id,
        ms,
        amount: Number.isFinite(amount) ? amount : 0,
        isSettled: tx.settlementStatus === "settled",
        drops: tx.orderId ? 1 : 0
      });
    }

    return events;
  }, [completedDeliveries, distributions, transactions]);

  const { buckets, summary } = useMemo(() => {
    const now = new Date();
    const todayStart = startOfLocalDay(now);
    const builtBuckets = [];
    const bucketMap = new Map();

    if (activeRange === "7d" || activeRange === "30d") {
      const days = activeRange === "7d" ? 7 : 30;
      for (let offset = days - 1; offset >= 0; offset -= 1) {
        const d = new Date(todayStart);
        d.setDate(todayStart.getDate() - offset);
        const key = getLocalDayKey(d);
        const entry = {
          key,
          label:
            days === 7
              ? d.toLocaleDateString("en-IN", { weekday: "short" })
              : SHORT_DATE_FMT.format(d),
          shortLabel: SHORT_DATE_FMT.format(d),
          tooltipLabel: offset === 0 ? `Today · ${FULL_DATE_FMT.format(d)}` : FULL_DATE_FMT.format(d),
          totalEarnings: 0,
          settledEarnings: 0,
          pendingEarnings: 0,
          drops: 0
        };
        builtBuckets.push(entry);
        bucketMap.set(key, entry);
      }

      for (const ev of earningEvents) {
        const key = getLocalDayKey(new Date(ev.ms));
        const target = bucketMap.get(key);
        if (!target) continue;
        target.totalEarnings += ev.amount;
        if (ev.isSettled) target.settledEarnings += ev.amount;
        else target.pendingEarnings += ev.amount;
        target.drops += ev.drops;
      }
    } else if (activeRange === "8w") {
      const currentWeekStart = startOfMondayWeek(now);
      for (let offset = 7; offset >= 0; offset -= 1) {
        const weekStart = new Date(currentWeekStart);
        weekStart.setDate(currentWeekStart.getDate() - offset * 7);
        const weekEnd = new Date(weekStart);
        weekEnd.setDate(weekStart.getDate() + 6);
        const key = getLocalDayKey(weekStart);
        const label = offset === 0 ? "This Wk" : SHORT_DATE_FMT.format(weekStart);
        const entry = {
          key,
          label,
          shortLabel: label,
          tooltipLabel:
            offset === 0
              ? `This Week (${SHORT_DATE_FMT.format(weekStart)} – ${SHORT_DATE_FMT.format(weekEnd)})`
              : `${SHORT_DATE_FMT.format(weekStart)} – ${SHORT_DATE_FMT.format(weekEnd)}`,
          totalEarnings: 0,
          settledEarnings: 0,
          pendingEarnings: 0,
          drops: 0
        };
        builtBuckets.push(entry);
        bucketMap.set(key, entry);
      }

      for (const ev of earningEvents) {
        const weekStart = startOfMondayWeek(new Date(ev.ms));
        const key = getLocalDayKey(weekStart);
        const target = bucketMap.get(key);
        if (!target) continue;
        target.totalEarnings += ev.amount;
        if (ev.isSettled) target.settledEarnings += ev.amount;
        else target.pendingEarnings += ev.amount;
        target.drops += ev.drops;
      }
    } else {
      // "6m" — Last 6 calendar months
      const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      for (let offset = 5; offset >= 0; offset -= 1) {
        const mDate = new Date(
          currentMonthStart.getFullYear(),
          currentMonthStart.getMonth() - offset,
          1
        );
        const key = getLocalMonthKey(mDate);
        const shortMonth = MONTH_SHORT_FMT.format(mDate);
        const entry = {
          key,
          label: offset === 0 ? `${shortMonth} (Now)` : shortMonth,
          shortLabel: shortMonth,
          tooltipLabel: MONTH_LONG_FMT.format(mDate),
          totalEarnings: 0,
          settledEarnings: 0,
          pendingEarnings: 0,
          drops: 0
        };
        builtBuckets.push(entry);
        bucketMap.set(key, entry);
      }

      for (const ev of earningEvents) {
        const key = getLocalMonthKey(new Date(ev.ms));
        const target = bucketMap.get(key);
        if (!target) continue;
        target.totalEarnings += ev.amount;
        if (ev.isSettled) target.settledEarnings += ev.amount;
        else target.pendingEarnings += ev.amount;
        target.drops += ev.drops;
      }
    }

    let periodTotal = 0;
    let periodSettled = 0;
    let periodPending = 0;
    let periodDrops = 0;
    let bestBucket = null;

    for (const b of builtBuckets) {
      b.totalEarnings = Math.round(b.totalEarnings * 100) / 100;
      b.settledEarnings = Math.round(b.settledEarnings * 100) / 100;
      b.pendingEarnings = Math.round(b.pendingEarnings * 100) / 100;
      periodTotal += b.totalEarnings;
      periodSettled += b.settledEarnings;
      periodPending += b.pendingEarnings;
      periodDrops += b.drops;
      if (!bestBucket || b.totalEarnings > bestBucket.totalEarnings) {
        bestBucket = b;
      }
    }

    const latestBucket = builtBuckets[builtBuckets.length - 1];
    const prevBucket = builtBuckets[builtBuckets.length - 2];
    let deltaPct = null;
    if (latestBucket && prevBucket && prevBucket.totalEarnings > 0) {
      deltaPct = Math.round(
        ((latestBucket.totalEarnings - prevBucket.totalEarnings) / prevBucket.totalEarnings) * 100
      );
    }

    return {
      buckets: builtBuckets,
      summary: {
        periodTotal,
        periodSettled,
        periodPending,
        periodDrops,
        avgPerDrop: periodDrops > 0 ? periodTotal / periodDrops : 0,
        bestBucket,
        latestBucket,
        deltaPct
      }
    };
  }, [activeRange, earningEvents]);

  const hasAnyDataInRange = summary.periodTotal > 0 || summary.periodDrops > 0;

  const rangeSubtitle =
    activeRange === "8w"
      ? "Week-by-week payout and delivery volume over the last 8 weeks"
      : activeRange === "7d"
        ? "Day-by-day earnings and drop count over the last 7 days"
        : activeRange === "6m"
          ? "Month-by-month earnings progression over the last 6 months"
          : "Rolling 30-day daily payout and delivery performance";

  const bestPeriodTitle =
    activeRange === "8w"
      ? "Best Week"
      : activeRange === "6m"
        ? "Best Month"
        : "Best Day";

  return (
    <section
      aria-label="Weekly and Monthly Earnings Performance Trends"
      className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-5"
    >
      {/* Header + Segmented Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-[#24963F] dark:text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
            <TrendingUp className="w-4 h-4" />
          </div>
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold text-[#1C1C1C] dark:text-neutral-100">
              Earnings Performance Trends
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              {rangeSubtitle}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Primary Weekly vs Monthly Switch */}
          <div
            role="tablist"
            aria-label="Trend Timeframe"
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-neutral-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={periodMode === "weekly"}
              onClick={() => setPeriodMode("weekly")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                periodMode === "weekly"
                  ? "bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 shadow-xs"
                  : "text-neutral-600 dark:text-neutral-400 hover:text-[#1C1C1C] dark:hover:text-neutral-100"
              }`}
            >
              Weekly
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={periodMode === "monthly"}
              onClick={() => setPeriodMode("monthly")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                periodMode === "monthly"
                  ? "bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 shadow-xs"
                  : "text-neutral-600 dark:text-neutral-400 hover:text-[#1C1C1C] dark:hover:text-neutral-100"
              }`}
            >
              Monthly
            </button>
          </div>

          {/* Granularity Switch */}
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-neutral-800">
            {periodMode === "weekly" ? (
              <>
                <button
                  type="button"
                  onClick={() => setWeeklyView("8w")}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    weeklyView === "8w"
                      ? "bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 shadow-xs"
                      : "text-neutral-600 dark:text-neutral-400 hover:text-[#1C1C1C] dark:hover:text-neutral-100"
                  }`}
                >
                  8 Weeks
                </button>
                <button
                  type="button"
                  onClick={() => setWeeklyView("7d")}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    weeklyView === "7d"
                      ? "bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 shadow-xs"
                      : "text-neutral-600 dark:text-neutral-400 hover:text-[#1C1C1C] dark:hover:text-neutral-100"
                  }`}
                >
                  7 Days
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setMonthlyView("6m")}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    monthlyView === "6m"
                      ? "bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 shadow-xs"
                      : "text-neutral-600 dark:text-neutral-400 hover:text-[#1C1C1C] dark:hover:text-neutral-100"
                  }`}
                >
                  6 Months
                </button>
                <button
                  type="button"
                  onClick={() => setMonthlyView("30d")}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    monthlyView === "30d"
                      ? "bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 shadow-xs"
                      : "text-neutral-600 dark:text-neutral-400 hover:text-[#1C1C1C] dark:hover:text-neutral-100"
                  }`}
                >
                  30 Days
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Period Summary Strip (flat hairline dividers, tabular numbers, zero nested cards) */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pb-4 border-b border-neutral-100 dark:border-neutral-800">
        <div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">
            {activeRange === "8w"
              ? "8-Week Earnings"
              : activeRange === "7d"
                ? "7-Day Earnings"
                : activeRange === "6m"
                  ? "6-Month Earnings"
                  : "30-Day Earnings"}
          </div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="font-display text-xl font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
              {formatExactCurrency(summary.periodTotal)}
            </span>
            {summary.deltaPct !== null && (
              <span
                className={`inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums ${
                  summary.deltaPct >= 0
                    ? "text-[#24963F] dark:text-emerald-400"
                    : "text-brand"
                }`}
              >
                {summary.deltaPct >= 0 ? (
                  <ArrowUpRight className="w-3 h-3" />
                ) : (
                  <ArrowDownRight className="w-3 h-3" />
                )}
                {Math.abs(summary.deltaPct)}% vs prior
              </span>
            )}
          </div>
        </div>

        <div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">
            Completed Drops
          </div>
          <div className="font-display text-xl font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums mt-1">
            {summary.periodDrops}
          </div>
          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
            Settled {formatExactCurrency(summary.periodSettled)}
          </div>
        </div>

        <div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">
            Avg Earning / Drop
          </div>
          <div className="font-display text-xl font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums mt-1">
            {formatExactCurrency(summary.avgPerDrop)}
          </div>
          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
            Pending {formatExactCurrency(summary.periodPending)}
          </div>
        </div>

        <div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">
            {bestPeriodTitle}
          </div>
          <div className="font-display text-xl font-bold text-[#24963F] dark:text-emerald-400 tabular-nums mt-1 truncate">
            {summary.bestBucket && summary.bestBucket.totalEarnings > 0
              ? formatExactCurrency(summary.bestBucket.totalEarnings)
              : "₹0.00"}
          </div>
          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums truncate">
            {summary.bestBucket && summary.bestBucket.totalEarnings > 0
              ? `${summary.bestBucket.shortLabel} · ${summary.bestBucket.drops} ${summary.bestBucket.drops === 1 ? "drop" : "drops"}`
              : "Awaiting first drop"}
          </div>
        </div>
      </div>

      {/* Chart Area */}
      <div className="h-72 sm:h-80 w-full min-w-0">
        {loading && !hasAnyDataInRange ? (
          <div className="h-full w-full rounded-xl bg-neutral-100 dark:bg-neutral-800/60 animate-pulse" />
        ) : !hasAnyDataInRange ? (
          <div className="h-full w-full rounded-xl border border-dashed border-neutral-200 dark:border-neutral-800 flex flex-col items-center justify-center text-center px-6 gap-2.5">
            <Bike className="w-8 h-8 text-neutral-300 dark:text-neutral-600" />
            <div className="text-sm font-semibold text-[#1C1C1C] dark:text-neutral-200">
              No completed deliveries in this timeframe yet
            </div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-sm">
              Complete pickups and drops to track your {periodMode} earnings growth, payout settlements, and trip volume here.
            </p>
            {onBrowseOpenOrders && (
              <button
                type="button"
                onClick={onBrowseOpenOrders}
                className="mt-1 px-3.5 py-2 rounded-xl bg-brand hover:bg-[#c92d39] text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                Browse Open Orders
              </button>
            )}
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={buckets}
              margin={{ top: 10, right: 6, left: -8, bottom: 0 }}
            >
              <defs>
                <linearGradient id="cravixRiderEarningsFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#24963F" stopOpacity={0.24} />
                  <stop offset="95%" stopColor="#24963F" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="rgba(148,163,184,0.2)"
                vertical={false}
              />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: "#737373" }}
                axisLine={false}
                tickLine={false}
                interval={activeRange === "30d" ? 4 : 0}
              />
              <YAxis
                yAxisId="earnings"
                tick={{ fontSize: 11, fill: "#737373" }}
                axisLine={false}
                tickLine={false}
                tickFormatter={formatAxisRupee}
              />
              <YAxis
                yAxisId="drops"
                orientation="right"
                allowDecimals={false}
                tick={{ fontSize: 11, fill: "#737373" }}
                axisLine={false}
                tickLine={false}
                width={28}
              />
              <Tooltip content={<EarningsTooltip />} />
              <Bar
                yAxisId="drops"
                dataKey="drops"
                name="Completed Drops"
                barSize={activeRange === "30d" ? 8 : 20}
                radius={[4, 4, 0, 0]}
                fill="rgba(226, 55, 68, 0.25)"
              />
              <Area
                yAxisId="earnings"
                type="monotone"
                dataKey="totalEarnings"
                name="Total Earnings"
                stroke="#24963F"
                strokeWidth={2.4}
                fill="url(#cravixRiderEarningsFill)"
                dot={{ r: 3, fill: "#24963F", strokeWidth: 1.5, stroke: "#ffffff" }}
                activeDot={{ r: 5, fill: "#24963F", strokeWidth: 2, stroke: "#ffffff" }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Minimal Legend Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-neutral-500 dark:text-neutral-400">
        <div className="flex items-center gap-5">
          <span className="inline-flex items-center gap-2">
            <span className="w-3 h-0.5 rounded-full bg-[#24963F]" />
            <span>Total Earnings (₹, left axis)</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-xs bg-brand/35" />
            <span>Completed Drops (right axis)</span>
          </span>
        </div>
        {summary.latestBucket && hasAnyDataInRange && (
          <span className="tabular-nums">
            Latest ({summary.latestBucket.shortLabel}):{" "}
            <strong className="text-[#1C1C1C] dark:text-neutral-200 font-semibold">
              {formatExactCurrency(summary.latestBucket.totalEarnings)}
            </strong>{" "}
            · {summary.latestBucket.drops}{" "}
            {summary.latestBucket.drops === 1 ? "drop" : "drops"}
          </span>
        )}
      </div>
    </section>
  );
};
