import { useMemo, useState } from "react";
import {
  ArrowRight,
  Bike,
  ClipboardList,
  IndianRupee,
  Store
} from "lucide-react";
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
import { getOrderStatusMeta, isOrderTerminal } from "../utils/orderStatus";
import { formatExactCurrency } from "../utils/paymentSplit";
import { formatCurrency } from "../utils/validation";

function getOrderDateMs(order) {
  if (!order?.createdAt) return 0;
  if (typeof order.createdAt.toDate === "function") {
    return order.createdAt.toDate().getTime();
  }
  if (typeof order.createdAt.seconds === "number") {
    return order.createdAt.seconds * 1000;
  }
  if (typeof order.createdAt === "string" || typeof order.createdAt === "number") {
    const parsed = new Date(order.createdAt).getTime();
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

const OverviewChartTooltip = ({ active, payload, label }) => {
  if (!active || !payload || payload.length === 0) return null;
  const gmvEntry = payload.find((p) => p.dataKey === "revenue");
  const ordersEntry = payload.find((p) => p.dataKey === "orders");
  return (
    <div className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-700 shadow-lg text-xs space-y-1">
      <div className="font-bold text-[#1C1C1C] dark:text-neutral-100">{label}</div>
      <div className="flex items-center justify-between gap-4 text-neutral-600 dark:text-neutral-300 tabular-nums">
        <span>Revenue</span>
        <span className="font-bold text-brand">
          {formatCurrency(Number(gmvEntry?.value || 0))}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 text-neutral-600 dark:text-neutral-300 tabular-nums">
        <span>Orders</span>
        <span className="font-bold text-[#1C1C1C] dark:text-neutral-100">
          {Number(ordersEntry?.value || 0)}
        </span>
      </div>
    </div>
  );
};

export const AdminOverviewTab = ({
  restaurants = [],
  orders = [],
  deliveryPartners = [],
  partnerUsers = [],
  distributions = [],
  transactions = [],
  onSelectTab,
  onJumpToOrderStatus
}) => {
  const [chartRange, setChartRange] = useState("7d");

  const stats = useMemo(() => {
    const todayKey = new Date().toDateString();
    let grossRevenue = 0;
    let todayRevenue = 0;
    let liveOrders = 0;
    let deliveredOrders = 0;
    let cancelledOrders = 0;
    let todayOrders = 0;
    let unassignedOrders = 0;
    let noPartnerAlerts = 0;

    for (const o of orders) {
      const ms = getOrderDateMs(o);
      const isToday = ms > 0 && new Date(ms).toDateString() === todayKey;
      const amt = Number(o.totalAmount || 0);

      if (isToday) todayOrders += 1;

      if (o.status === "delivered") {
        deliveredOrders += 1;
      } else if (o.status === "cancelled") {
        cancelledOrders += 1;
      } else {
        liveOrders += 1;
        if (!o.riderUid) unassignedOrders += 1;
        if (o.assignmentStatus === "no_partner_available") noPartnerAlerts += 1;
      }

      if (o.status !== "cancelled") {
        grossRevenue += amt;
        if (isToday) todayRevenue += amt;
      }
    }

    const nonCancelledCount = orders.length - cancelledOrders;
    const avgOrderValue = nonCancelledCount > 0 ? grossRevenue / nonCancelledCount : 0;
    const fulfillmentRate =
      orders.length > 0 ? Math.round((deliveredOrders / Math.max(1, orders.length - liveOrders)) * 100) : 0;

    const openRestaurants = restaurants.filter((r) => r.isOpen !== false).length;
    const linkedRestaurantAccounts = restaurants.filter((r) => Boolean(r.ownerId)).length;
    const pendingApprovals = partnerUsers.filter(
      (u) =>
        (u.accountRole === "restaurant" || u.accountRole === "delivery_partner") &&
        u.partnerApprovalStatus !== "approved" &&
        u.partnerApprovalStatus !== "rejected"
    ).length;

    const availableRiders = deliveryPartners.filter(
      (p) => p.isOnline === true && p.isAvailable === true && !p.activeOrderId
    ).length;
    const busyRiders = deliveryPartners.filter(
      (p) => p.isOnline === true && (p.isAvailable === false || Boolean(p.activeOrderId))
    ).length;

    const activeDists = distributions.filter((d) => d.status !== "voided");
    const restaurantShareTotal = activeDists.reduce((s, d) => s + Number(d.restaurantAmount || 0), 0);
    const riderShareTotal = activeDists.reduce((s, d) => s + Number(d.deliveryPartnerAmount || 0), 0);
    const platformCommissionTotal = activeDists.reduce((s, d) => s + Number(d.adminAmount || 0), 0);

    const pendingPayoutTotal = transactions
      .filter((t) => t.recipientType !== "admin" && t.settlementStatus === "pending")
      .reduce((s, t) => s + Number(t.netAmount || 0), 0);

    return {
      grossRevenue,
      todayRevenue,
      liveOrders,
      deliveredOrders,
      cancelledOrders,
      todayOrders,
      unassignedOrders,
      noPartnerAlerts,
      avgOrderValue,
      fulfillmentRate,
      openRestaurants,
      linkedRestaurantAccounts,
      pendingApprovals,
      availableRiders,
      busyRiders,
      restaurantShareTotal,
      riderShareTotal,
      platformCommissionTotal,
      pendingPayoutTotal
    };
  }, [orders, restaurants, partnerUsers, deliveryPartners, distributions, transactions]);

  const chartSeries = useMemo(() => {
    if (chartRange === "cities") {
      const cityMap = new Map();
      for (const o of orders) {
        if (o.status === "cancelled") continue;
        const city = o.deliveryCity || "Other";
        const curr = cityMap.get(city) || { label: city, revenue: 0, orders: 0 };
        curr.revenue += Number(o.totalAmount || 0);
        curr.orders += 1;
        cityMap.set(city, curr);
      }
      return Array.from(cityMap.values())
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 7);
    }

    const days = chartRange === "14d" ? 14 : 7;
    const dayBuckets = [];
    const bucketByKey = new Map();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    for (let offset = days - 1; offset >= 0; offset -= 1) {
      const d = new Date(today);
      d.setDate(today.getDate() - offset);
      const key = d.toISOString().slice(0, 10);
      const label = new Intl.DateTimeFormat("en-IN", {
        day: "numeric",
        month: "short"
      }).format(d);
      const entry = { key, label, revenue: 0, orders: 0 };
      dayBuckets.push(entry);
      bucketByKey.set(key, entry);
    }

    for (const o of orders) {
      if (o.status === "cancelled") continue;
      const ms = getOrderDateMs(o);
      if (!ms) continue;
      const d = new Date(ms);
      d.setHours(0, 0, 0, 0);
      const key = d.toISOString().slice(0, 10);
      const target = bucketByKey.get(key);
      if (target) {
        target.revenue += Number(o.totalAmount || 0);
        target.orders += 1;
      }
    }

    return dayBuckets;
  }, [orders, chartRange]);

  const pipelineStages = useMemo(() => {
    const total = Math.max(1, orders.length);
    const countPlaced = orders.filter((o) => o.status === "placed").length;
    const countMatching = orders.filter(
      (o) => o.status === "confirmed" || o.status === "finding_partner"
    ).length;
    const countKitchenAndAssigned = orders.filter(
      (o) =>
        o.status === "partner_assigned" ||
        o.status === "partner_reached" ||
        o.status === "preparing" ||
        o.status === "ready_for_pickup"
    ).length;
    const countTransit = orders.filter(
      (o) => o.status === "picked_up" || o.status === "out_for_delivery"
    ).length;
    const countDelivered = orders.filter((o) => o.status === "delivered").length;
    const countCancelled = orders.filter((o) => o.status === "cancelled").length;

    return [
      {
        id: "placed",
        filterStatus: "placed",
        label: "Order Placed",
        count: countPlaced,
        pct: Math.round((countPlaced / total) * 100),
        barClass: "bg-amber-500"
      },
      {
        id: "matching",
        filterStatus: "finding_partner",
        label: "Accepted / Finding Rider",
        count: countMatching,
        pct: Math.round((countMatching / total) * 100),
        barClass: "bg-sky-500"
      },
      {
        id: "kitchen",
        filterStatus: "partner_assigned",
        label: "Rider Assigned / Preparing",
        count: countKitchenAndAssigned,
        pct: Math.round((countKitchenAndAssigned / total) * 100),
        barClass: "bg-indigo-500"
      },
      {
        id: "transit",
        filterStatus: "out_for_delivery",
        label: "Out for Delivery",
        count: countTransit,
        pct: Math.round((countTransit / total) * 100),
        barClass: "bg-brand"
      },
      {
        id: "delivered",
        filterStatus: "delivered",
        label: "Delivered",
        count: countDelivered,
        pct: Math.round((countDelivered / total) * 100),
        barClass: "bg-[#24963F]"
      },
      {
        id: "cancelled",
        filterStatus: "cancelled",
        label: "Cancelled",
        count: countCancelled,
        pct: Math.round((countCancelled / total) * 100),
        barClass: "bg-neutral-400"
      }
    ];
  }, [orders]);

  const topRestaurants = useMemo(() => {
    const perfMap = new Map();
    for (const r of restaurants) {
      perfMap.set(r.id, {
        id: r.id,
        name: r.name,
        city: r.city,
        locality: r.locality,
        isOpen: r.isOpen !== false,
        rating: Number(r.rating || 4.4),
        orderCount: 0,
        revenue: 0
      });
    }
    for (const o of orders) {
      if (o.status === "cancelled") continue;
      const existing = perfMap.get(o.restaurantId) || {
        id: o.restaurantId,
        name: o.restaurantName || "Partner Kitchen",
        city: o.deliveryCity || "",
        locality: o.restaurantLocality || "",
        isOpen: true,
        rating: 4.5,
        orderCount: 0,
        revenue: 0
      };
      existing.orderCount += 1;
      existing.revenue += Number(o.totalAmount || 0);
      perfMap.set(o.restaurantId, existing);
    }
    return Array.from(perfMap.values())
      .sort((a, b) => {
        if (b.revenue !== a.revenue) return b.revenue - a.revenue;
        if (b.orderCount !== a.orderCount) return b.orderCount - a.orderCount;
        return b.rating - a.rating;
      })
      .slice(0, 5);
  }, [restaurants, orders]);

  const recentOrders = useMemo(() => {
    return [...orders]
      .sort((a, b) => {
        const aActive = !isOrderTerminal(a.status);
        const bActive = !isOrderTerminal(b.status);
        if (aActive !== bActive) return aActive ? -1 : 1;
        return getOrderDateMs(b) - getOrderDateMs(a);
      })
      .slice(0, 5);
  }, [orders]);

  const fleetSnapshot = useMemo(() => {
    return [...deliveryPartners]
      .sort((a, b) => {
        const score = (p) =>
          p.isOnline === true && p.isAvailable === true && !p.activeOrderId
            ? 0
            : p.isOnline === true
              ? 1
              : 2;
        return score(a) - score(b);
      })
      .slice(0, 5);
  }, [deliveryPartners]);

  return (
    <div className="space-y-6">
      {/* Row 1: 4 Executive Business KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onSelectTab("payouts")}
          className="text-left p-5 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700 transition-colors space-y-2 cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-medium text-neutral-500 dark:text-neutral-400">
            <span>Gross Revenue (GMV)</span>
            <IndianRupee className="w-4 h-4 text-brand" />
          </div>
          <div className="font-display text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
            {formatCurrency(stats.grossRevenue)}
          </div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums truncate">
            Today {formatCurrency(stats.todayRevenue)} · Commission {formatExactCurrency(stats.platformCommissionTotal)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab("orders")}
          className="text-left p-5 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700 transition-colors space-y-2 cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-medium text-neutral-500 dark:text-neutral-400">
            <span>Platform Orders</span>
            <ClipboardList className="w-4 h-4 text-brand" />
          </div>
          <div className="font-display text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
            {orders.length}{" "}
            <span className="text-sm font-semibold text-[#24963F]">
              ({stats.liveOrders} live)
            </span>
          </div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums truncate">
            Avg {formatCurrency(stats.avgOrderValue)} · {stats.fulfillmentRate}% fulfillment rate
          </div>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab("restaurants")}
          className="text-left p-5 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700 transition-colors space-y-2 cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-medium text-neutral-500 dark:text-neutral-400">
            <span>Restaurant Partners</span>
            <Store className="w-4 h-4 text-brand" />
          </div>
          <div className="font-display text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
            {stats.openRestaurants}{" "}
            <span className="text-sm font-normal text-neutral-500 dark:text-neutral-400">
              / {restaurants.length} open
            </span>
          </div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums truncate">
            {stats.linkedRestaurantAccounts} portal accounts · {stats.pendingApprovals} pending approval
          </div>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab("dispatch")}
          className="text-left p-5 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700 transition-colors space-y-2 cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-medium text-neutral-500 dark:text-neutral-400">
            <span>Delivery Fleet</span>
            <Bike className="w-4 h-4 text-brand" />
          </div>
          <div className="font-display text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
            {stats.availableRiders}{" "}
            <span className="text-sm font-normal text-neutral-500 dark:text-neutral-400">
              / {deliveryPartners.length} online
            </span>
          </div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums truncate">
            {stats.busyRiders} on trip · {stats.unassignedOrders} unassigned orders
          </div>
        </button>
      </div>

      {/* Row 2: Revenue Analytics Chart + Order Pipeline Funnel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-8 p-6 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#1C1C1C] dark:text-neutral-100">
                  Revenue &amp; Order Performance
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {chartRange === "cities"
                    ? "Top cities ranked by non-cancelled order GMV"
                    : `Daily GMV and completed/active orders over the last ${chartRange === "14d" ? "14" : "7"} days`}
                </p>
              </div>

              <div className="flex items-center gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-neutral-800 w-fit shrink-0">
                {[
                  { id: "7d", label: "7 Days" },
                  { id: "14d", label: "14 Days" },
                  { id: "cities", label: "By City" }
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setChartRange(opt.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      chartRange === opt.id
                        ? "bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 shadow-sm"
                        : "text-neutral-600 dark:text-neutral-400 hover:text-[#1C1C1C] dark:hover:text-neutral-100"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="h-[240px] w-full min-w-0">
              {chartSeries.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-neutral-500 dark:text-neutral-400">
                  Place or sync orders to see revenue trends by day and city.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chartSeries} margin={{ top: 8, right: 10, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="cravixRevFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#E23744" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#E23744" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: "#737373" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      yAxisId="rev"
                      tick={{ fontSize: 11, fill: "#737373" }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => (v >= 1000 ? `₹${(v / 1000).toFixed(0)}k` : `₹${v}`)}
                    />
                    <YAxis
                      yAxisId="ord"
                      orientation="right"
                      hide
                    />
                    <Tooltip content={<OverviewChartTooltip />} />
                    <Bar
                      yAxisId="ord"
                      dataKey="orders"
                      barSize={18}
                      radius={[4, 4, 0, 0]}
                      fill="rgba(36, 150, 63, 0.28)"
                    />
                    <Area
                      yAxisId="rev"
                      type="monotone"
                      dataKey="revenue"
                      stroke="#E23744"
                      strokeWidth={2.25}
                      fill="url(#cravixRevFill)"
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="pt-4 mt-4 border-t border-neutral-100 dark:border-neutral-800 grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">Restaurant Payouts</div>
              <div className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums mt-0.5">
                {formatExactCurrency(stats.restaurantShareTotal)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">Rider Payouts</div>
              <div className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums mt-0.5">
                {formatExactCurrency(stats.riderShareTotal)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">Cravix Commission</div>
              <div className="text-sm font-bold text-[#24963F] tabular-nums mt-0.5">
                {formatExactCurrency(stats.platformCommissionTotal)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">Pending Settlement</div>
              <div className="text-sm font-bold text-amber-600 dark:text-amber-400 tabular-nums mt-0.5">
                {formatExactCurrency(stats.pendingPayoutTotal)}
              </div>
            </div>
          </div>
        </section>

        {/* Order Pipeline Funnel */}
        <section className="lg:col-span-4 p-6 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#1C1C1C] dark:text-neutral-100">
                Order Pipeline
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Click any stage to filter queue
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectTab("orders")}
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline whitespace-nowrap cursor-pointer"
            >
              <span>Queue</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-3.5 flex-1 flex flex-col justify-center">
            {pipelineStages.map((stage) => (
              <button
                key={stage.id}
                type="button"
                onClick={() =>
                  onJumpToOrderStatus
                    ? onJumpToOrderStatus(stage.filterStatus)
                    : onSelectTab("orders")
                }
                className="w-full text-left group space-y-1.5 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-neutral-700 dark:text-neutral-300 group-hover:text-brand transition-colors truncate">
                    {stage.label}
                  </span>
                  <span className="font-mono font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums shrink-0">
                    {stage.count} ({stage.pct}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${stage.barClass}`}
                    style={{ width: `${Math.max(stage.count > 0 ? 4 : 0, stage.pct)}%` }}
                  />
                </div>
              </button>
            ))}
          </div>

          <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
            <span>Today&apos;s Orders: {stats.todayOrders}</span>
            <span>Delivered: {stats.deliveredOrders}</span>
          </div>
        </section>
      </div>

      {/* Row 3: 3-Column Live Snapshot — Restaurants, Orders, Delivery Partners */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Top Performing Restaurants */}
        <section className="rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
                Restaurants Overview
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Top kitchens by revenue &amp; volume
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectTab("restaurants")}
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Manage</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-neutral-100 dark:divide-neutral-800 flex-1">
            {topRestaurants.length === 0 ? (
              <div className="p-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
                No restaurants available yet.
              </div>
            ) : (
              topRestaurants.map((rest) => (
                <div key={rest.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#1C1C1C] dark:text-neutral-100 truncate">
                      {rest.name}
                    </div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                      {rest.locality}, {rest.city} ·{" "}
                      <span className={rest.isOpen ? "text-[#24963F] font-medium" : "text-neutral-500"}>
                        {rest.isOpen ? "Open" : "Closed"}
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <div className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
                      {formatCurrency(rest.revenue)}
                    </div>
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      {rest.orderCount} {rest.orderCount === 1 ? "order" : "orders"}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Live Orders Feed */}
        <section className="rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
                Live &amp; Recent Orders
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Real-time order stream across cities
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectTab("orders")}
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>All Orders</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-neutral-100 dark:divide-neutral-800 flex-1">
            {recentOrders.length === 0 ? (
              <div className="p-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
                No customer orders placed yet.
              </div>
            ) : (
              recentOrders.map((ord) => {
                const meta = getOrderStatusMeta(ord.status);
                return (
                  <div key={ord.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="font-mono font-bold text-[#1C1C1C] dark:text-neutral-100">
                          #{ord.id.slice(-6).toUpperCase()}
                        </span>
                        <span className="text-neutral-400">·</span>
                        <span className="font-semibold text-[#1C1C1C] dark:text-neutral-100 truncate">
                          {ord.customerName}
                        </span>
                      </div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                        {ord.restaurantName} ·{" "}
                        <span className={`font-medium ${meta.colorClass}`}>{meta.label}</span>
                      </div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <div className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
                        {formatCurrency(ord.totalAmount)}
                      </div>
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                        {ord.riderName || (ord.status === "delivered" ? "Completed" : "Unassigned")}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Delivery Partners Fleet Snapshot */}
        <section className="rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
                Delivery Partners
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Live GPS availability &amp; active trips
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectTab("dispatch")}
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Dispatch Map</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-neutral-100 dark:divide-neutral-800 flex-1">
            {fleetSnapshot.length === 0 ? (
              <div className="p-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
                No registered delivery partners online or recorded yet.
              </div>
            ) : (
              fleetSnapshot.map((partner) => {
                const isReady =
                  partner.isOnline === true &&
                  partner.isAvailable === true &&
                  !partner.activeOrderId;
                const isBusy =
                  partner.isOnline === true &&
                  (partner.isAvailable === false || Boolean(partner.activeOrderId));
                return (
                  <div
                    key={partner.uid || partner.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#1C1C1C] dark:text-neutral-100 truncate">
                        {partner.displayName || "Delivery Partner"}
                      </div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                        {partner.locality || "Zone"}
                        {partner.city ? `, ${partner.city}` : ""}
                        {partner.vehicleType ? ` · ${partner.vehicleType}` : ""}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className={`text-xs font-semibold ${
                          isReady
                            ? "text-[#24963F]"
                            : isBusy
                              ? "text-sky-600 dark:text-sky-400"
                              : "text-neutral-500 dark:text-neutral-400"
                        }`}
                      >
                        {isReady ? "Online · Ready" : isBusy ? "On Active Trip" : "Offline"}
                      </div>
                      {partner.activeOrderId && (
                        <div className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 mt-0.5">
                          #{String(partner.activeOrderId).slice(-6).toUpperCase()}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
