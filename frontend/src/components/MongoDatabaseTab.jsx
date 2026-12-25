import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Database,
  RefreshCw,
  Search,
  Server,
  UploadCloud
} from "lucide-react";
import { isAbortError } from "../firebase";
import { getOrderStatusMeta, ORDER_STATUS_ORDER } from "../utils/orderStatus";
import { formatExactCurrency } from "../utils/paymentSplit";

function formatBytes(bytes) {
  const num = Number(bytes) || 0;
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateCompact(val) {
  if (!val) return "—";
  const parsed = new Date(val);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  });
}

const COLLECTION_LABELS = [
  { key: "orders", label: "Orders" },
  { key: "restaurants", label: "Restaurants" },
  { key: "menuItems", label: "Menu Items" },
  { key: "coupons", label: "Promo Coupons" },
  { key: "paymentDistributions", label: "Payment Splits" },
  { key: "paymentTransactions", label: "Payout Ledger" },
  { key: "reviews", label: "Reviews" }
];

const MongoDatabaseTab = ({
  user,
  restaurants = [],
  menuMap = {},
  orders = [],
  coupons = [],
  distributions = [],
  transactions = []
}) => {
  const [statusData, setStatusData] = useState(null);
  const [mongoOrders, setMongoOrders] = useState([]);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [testingConn, setTestingConn] = useState(false);
  const [syncingBulk, setSyncingBulk] = useState(false);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  const loadMongoStatus = useCallback(async (signal) => {
    if (!user) return;
    setLoadingStatus(true);
    setErrorMsg(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch("/api/mongodb/status", {
        headers: { Authorization: `Bearer ${idToken}` },
        signal
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Unable to load MongoDB status.");
      }
      setStatusData(data);
    } catch (err) {
      if (isAbortError(err)) return;
      setErrorMsg(err instanceof Error ? err.message : "Failed to load MongoDB diagnostics.");
    } finally {
      setLoadingStatus(false);
    }
  }, [user]);

  const loadMongoOrders = useCallback(async (signal = undefined) => {
    if (!user || !statusData?.connected) {
      setMongoOrders([]);
      return;
    }
    setLoadingOrders(true);
    try {
      const idToken = await user.getIdToken();
      const params = new URLSearchParams();
      if (statusFilter && statusFilter !== "all") params.set("status", statusFilter);
      if (searchQuery.trim()) params.set("search", searchQuery.trim());
      params.set("limit", "40");
      const res = await fetch(`/api/mongodb/orders?${params.toString()}`, {
        headers: { Authorization: `Bearer ${idToken}` },
        signal
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data?.orders)) {
        setMongoOrders(data.orders);
      }
    } catch (err) {
      if (isAbortError(err)) return;
    } finally {
      setLoadingOrders(false);
    }
  }, [user, statusData?.connected, statusFilter, searchQuery]);

  useEffect(() => {
    const controller = new AbortController();
    loadMongoStatus(controller.signal);
    return () => controller.abort();
  }, [loadMongoStatus]);

  useEffect(() => {
    const controller = new AbortController();
    loadMongoOrders(controller.signal);
    return () => controller.abort();
  }, [loadMongoOrders]);

  const handleTestConnection = async () => {
    if (!user || testingConn) return;
    setTestingConn(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch("/api/mongodb/test", {
        method: "POST",
        headers: { Authorization: `Bearer ${idToken}` }
      });
      const data = await res.json();
      setStatusData((prev) => ({ ...(prev || {}), ...data }));
      if (!data.configured) {
        setErrorMsg("MONGODB_URI is not set in server secrets yet.");
      } else if (!data.connected) {
        setErrorMsg(data.error || "MongoDB connection test failed.");
      } else {
        setFeedback(`Connected to ${data.dbName} in ${data.latencyMs} ms.`);
      }
    } catch (err) {
      if (!isAbortError(err)) {
        setErrorMsg(err instanceof Error ? err.message : "Failed to test MongoDB connection.");
      }
    } finally {
      setTestingConn(false);
    }
  };

  const flattenedMenuItems = useMemo(() => {
    const items = [];
    for (const [restId, list] of Object.entries(menuMap || {})) {
      if (!Array.isArray(list)) continue;
      for (const dish of list) {
        items.push({
          ...dish,
          restaurantId: dish.restaurantId || restId,
          itemId: dish.itemId || dish.id
        });
      }
    }
    return items;
  }, [menuMap]);

  const handleBulkSync = async () => {
    if (!user || syncingBulk) return;
    setSyncingBulk(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch("/api/mongodb/sync-bulk", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`
        },
        body: JSON.stringify({
          restaurants,
          menuItems: flattenedMenuItems,
          orders,
          coupons,
          distributions,
          transactions
        })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Bulk MongoDB synchronization failed.");
      }
      if (data.summary) {
        setStatusData(data.summary);
      }
      const s = data.synced || {};
      setFeedback(
        `Synced ${s.restaurants || 0} restaurants, ${s.menuItems || 0} dishes, ${s.orders || 0} orders, and ${s.coupons || 0} coupons to MongoDB.`
      );
      await loadMongoOrders();
    } catch (err) {
      if (!isAbortError(err)) {
        setErrorMsg(err instanceof Error ? err.message : "Failed to sync data to MongoDB.");
      }
    } finally {
      setSyncingBulk(false);
    }
  };

  const configured = Boolean(statusData?.configured);
  const connected = Boolean(statusData?.connected);
  const collections = statusData?.collections || {};
  const rev = statusData?.revenueSummary || null;

  return (
    <div className="space-y-6">
      <div className="p-6 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Database className="w-5 h-5 text-brand" />
              <h2 className="font-display text-lg font-bold text-[#1C1C1C] dark:text-neutral-100">
                MongoDB Database Mirror & Analytics
              </h2>
            </div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              {loadingStatus
                ? "Checking server connection to MongoDB..."
                : connected
                  ? `Connected · Database "${statusData?.dbName || "cravix"}" · ${statusData?.sanitizedHost || "cluster"} · ${statusData?.latencyMs ?? 0} ms ping`
                  : configured
                    ? `Disconnected · Database "${statusData?.dbName || "cravix"}"`
                    : "Awaiting MONGODB_URI configuration in Settings → Secrets"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testingConn || loadingStatus}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1F2229] hover:bg-neutral-50 dark:hover:bg-neutral-800 text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testingConn ? "animate-spin" : ""}`} />
              {testingConn ? "Testing..." : "Test Connection"}
            </button>
            <button
              type="button"
              onClick={handleBulkSync}
              disabled={syncingBulk || !connected}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand hover:bg-brand-dark disabled:opacity-50 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              {syncingBulk ? "Syncing..." : "Sync Store Data to MongoDB"}
            </button>
          </div>
        </div>

        {feedback && (
          <div className="flex items-center gap-2 px-4 py-3 rounded-xl border border-[#24963F]/30 bg-[#24963F]/10 text-xs font-semibold text-[#24963F]">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}

        {errorMsg && (
          <div className="flex items-center gap-2 px-4 py-3 rounded-xl border border-brand/30 bg-brand/10 text-xs font-semibold text-brand">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {!loadingStatus && !connected && (
          <div className="p-4 rounded-xl bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200 dark:border-neutral-800 space-y-2">
            <p className="text-xs font-bold text-[#1C1C1C] dark:text-neutral-100">
              How to connect your MongoDB cluster
            </p>
            <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
              Add <span className="font-mono font-semibold text-[#1C1C1C] dark:text-neutral-200">MONGODB_URI</span> (your MongoDB Atlas or server connection string starting with <span className="font-mono">mongodb+srv://</span> or <span className="font-mono">mongodb://</span>) and optional <span className="font-mono font-semibold text-[#1C1C1C] dark:text-neutral-200">MONGODB_DB_NAME</span> in the Secrets panel, then click Test Connection. New orders, menu edits, coupons, reviews, and payment splits sync automatically once connected.
            </p>
          </div>
        )}

        {connected && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 border-t border-neutral-100 dark:border-neutral-800">
            <div>
              <p className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                Gross Revenue (MongoDB)
              </p>
              <p className="font-display text-xl font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums mt-0.5">
                {formatExactCurrency(rev?.grossRevenue || 0)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                Active Orders Indexed
              </p>
              <p className="font-display text-xl font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums mt-0.5">
                {rev?.completedOrders ?? 0}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                Average Order Value
              </p>
              <p className="font-display text-xl font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums mt-0.5">
                {formatExactCurrency(rev?.avgOrderValue || 0)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                Data / Index Size
              </p>
              <p className="font-display text-xl font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums mt-0.5">
                {statusData?.dbStats ? formatBytes(statusData.dbStats.dataBytes) : "—"}
              </p>
            </div>
          </div>
        )}
      </div>

      {connected && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="p-5 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
                MongoDB Collections
              </h3>
              <Server className="w-4 h-4 text-neutral-400" />
            </div>
            <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {COLLECTION_LABELS.map((col) => (
                <div key={col.key} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-[#1C1C1C] dark:text-neutral-100">{col.label}</p>
                    <p className="font-mono text-[11px] text-neutral-400 dark:text-neutral-500">{col.key}</p>
                  </div>
                  <span className="font-mono font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
                    {collections[col.key] ?? 0}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-2 p-5 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
                  Live MongoDB Orders Inspector
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Queried directly from the MongoDB orders collection
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Order ID, kitchen, city..."
                    className="pl-8 pr-3 py-1.5 text-xs rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:border-brand"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
                >
                  <option value="all">All Statuses</option>
                  {ORDER_STATUS_ORDER.map((st) => (
                    <option key={st} value={st}>
                      {getOrderStatusMeta(st).label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {loadingOrders ? (
              <div className="py-10 text-center text-xs text-neutral-500 dark:text-neutral-400">
                Querying MongoDB orders...
              </div>
            ) : mongoOrders.length === 0 ? (
              <div className="py-10 text-center space-y-2 border-t border-neutral-100 dark:border-neutral-800">
                <p className="text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100">
                  No matching documents in MongoDB orders yet
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Click "Sync Store Data to MongoDB" above or place a new order to populate records.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto border-t border-neutral-100 dark:border-neutral-800">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-neutral-100 dark:border-neutral-800 text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                      <th className="py-2.5 pr-3">Order</th>
                      <th className="py-2.5 pr-3">Kitchen</th>
                      <th className="py-2.5 pr-3">Customer</th>
                      <th className="py-2.5 pr-3">Status</th>
                      <th className="py-2.5 pr-3 text-right">Total</th>
                      <th className="py-2.5 text-right">Synced</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                    {mongoOrders.map((ord) => {
                      const meta = getOrderStatusMeta(ord.status);
                      return (
                        <tr key={ord.orderId} className="hover:bg-neutral-50/70 dark:hover:bg-neutral-800/40">
                          <td className="py-2.5 pr-3 font-mono font-semibold text-[#1C1C1C] dark:text-neutral-100 whitespace-nowrap">
                            #{String(ord.orderId || "").slice(-6).toUpperCase()}
                          </td>
                          <td className="py-2.5 pr-3 text-neutral-700 dark:text-neutral-200 truncate max-w-[160px]">
                            {ord.restaurantName || "Cravix Kitchen"}
                          </td>
                          <td className="py-2.5 pr-3 text-neutral-600 dark:text-neutral-400 truncate max-w-[130px]">
                            {ord.customerName || "Customer"}
                          </td>
                          <td className={`py-2.5 pr-3 font-semibold whitespace-nowrap ${meta.colorClass}`}>
                            {meta.label}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-semibold text-[#1C1C1C] dark:text-neutral-100 tabular-nums whitespace-nowrap">
                            {formatExactCurrency(ord.totalAmount || 0)}
                          </td>
                          <td className="py-2.5 text-right text-neutral-500 dark:text-neutral-400 tabular-nums whitespace-nowrap">
                            {formatDateCompact(ord.mongoUpdatedAt || ord.createdAtIso)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export { MongoDatabaseTab };
