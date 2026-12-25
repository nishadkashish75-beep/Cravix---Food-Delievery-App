import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowDownUp,
  BadgeIndianRupee,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Landmark,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Wallet
} from "lucide-react";
import {
  calculatePaymentSplit,
  DEFAULT_COMMISSION_CONFIG,
  formatExactCurrency,
  normalizeCommissionConfig,
  SETTLEMENT_STATUS_META
} from "../utils/paymentSplit";

function formatTimestampShort(val) {
  if (!val) return "Just now";
  let date = null;
  if (typeof val === "object" && val !== null && typeof val.toDate === "function") {
    date = val.toDate();
  } else if (typeof val === "object" && val !== null && "seconds" in val) {
    const sec = Number(val.seconds);
    if (Number.isFinite(sec) && sec > 0) date = new Date(sec * 1000);
  } else if (typeof val === "string" || typeof val === "number") {
    const parsed = new Date(val);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  }
  if (!date) return "Just now";
  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function getTimestampSortMs(val) {
  if (!val) return 0;
  if (typeof val === "object" && val !== null && typeof val.toMillis === "function") {
    return val.toMillis();
  }
  if (typeof val === "object" && val !== null && "seconds" in val) {
    return (Number(val.seconds) || 0) * 1000;
  }
  if (typeof val === "string" || typeof val === "number") {
    const ms = new Date(val).getTime();
    return Number.isFinite(ms) ? ms : 0;
  }
  return 0;
}

function recipientLabel(type) {
  if (type === "restaurant") return "Restaurant";
  if (type === "delivery_partner") return "Delivery Partner";
  return "Cravix Admin";
}

const EarningsSettlementTab = ({
  mode = "admin",
  user,
  commissionConfig = DEFAULT_COMMISSION_CONFIG,
  distributions = [],
  transactions = [],
  orders = [],
  loading = false,
  onSaveCommissionConfig,
  onSettleTransaction,
  onUpdateSettlement,
  onBatchSettleTransactions,
  onBatchSettle,
  onDistributeEligibleOrders,
  onDistributeOrder
}) => {
  const settleHandler = onSettleTransaction || onUpdateSettlement;
  const batchSettleHandler = onBatchSettleTransactions || onBatchSettle;
  const distributeOrdersHandler =
    onDistributeEligibleOrders ||
    (onDistributeOrder
      ? async (eligibleOrders) => {
          let succeeded = 0;
          const failures = [];
          for (const ord of eligibleOrders) {
            try {
              await onDistributeOrder(ord);
              succeeded += 1;
            } catch (err) {
              failures.push({
                orderId: ord.id,
                message: err instanceof Error ? err.message : "Failed to distribute order."
              });
            }
          }
          return { succeeded, failed: failures.length, failures };
        }
      : null);
  const activeConfig = useMemo(
    () => normalizeCommissionConfig(commissionConfig),
    [commissionConfig]
  );

  // Admin commission config form state
  const [draftRestPct, setDraftRestPct] = useState(activeConfig.restaurantCommissionPct);
  const [draftDeliveryPct, setDraftDeliveryPct] = useState(activeConfig.deliveryPlatformFeePct);
  const [draftAutoSettle, setDraftAutoSettle] = useState(activeConfig.autoSettleOnlineOrders);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configFeedback, setConfigFeedback] = useState(null);

  // Live preview simulator state (Admin)
  const [previewSubtotal, setPreviewSubtotal] = useState(500);
  const [previewDeliveryFee, setPreviewDeliveryFee] = useState(35);
  const [previewTaxes, setPreviewTaxes] = useState(25);

  // Ledger filters & state
  const [recipientFilter, setRecipientFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState("ledger");
  const [expandedOrderId, setExpandedOrderId] = useState(null);
  const [busyTxId, setBusyTxId] = useState(null);
  const [batchSettling, setBatchSettling] = useState(false);
  const [syncingEligible, setSyncingEligible] = useState(false);
  const [ledgerError, setLedgerError] = useState(null);
  const [ledgerSuccess, setLedgerSuccess] = useState(null);

  // Sync draft form when Firestore config changes
  useEffect(() => {
    setDraftRestPct(activeConfig.restaurantCommissionPct);
    setDraftDeliveryPct(activeConfig.deliveryPlatformFeePct);
    setDraftAutoSettle(activeConfig.autoSettleOnlineOrders);
  }, [
    activeConfig.restaurantCommissionPct,
    activeConfig.deliveryPlatformFeePct,
    activeConfig.autoSettleOnlineOrders
  ]);

  const previewSplit = useMemo(() => {
    const sub = Math.max(1, Number(previewSubtotal) || 0);
    const del = Math.max(0, Number(previewDeliveryFee) || 0);
    const tax = Math.max(0, Number(previewTaxes) || 0);
    return calculatePaymentSplit({
      subtotal: sub,
      discount: 0,
      deliveryFee: del,
      taxes: tax,
      totalAmount: sub + del + tax,
      commissionConfig: {
        restaurantCommissionPct: draftRestPct,
        deliveryPlatformFeePct: draftDeliveryPct,
        autoSettleOnlineOrders: draftAutoSettle
      }
    });
  }, [previewSubtotal, previewDeliveryFee, previewTaxes, draftRestPct, draftDeliveryPct, draftAutoSettle]);

  // Scope transactions by role safely on client as well
  const scopedTransactions = useMemo(() => {
    const list = transactions.filter((tx) => {
      if (mode === "restaurant") {
        if (tx.recipientType !== "restaurant") return false;
        if (!user) return true;
        return tx.recipientUid === user.uid || tx.recipientUid === "platform_catalog";
      }
      if (mode === "delivery") {
        if (tx.recipientType !== "delivery_partner") return false;
        if (!user) return true;
        return tx.recipientUid === user.uid;
      }
      return true;
    });
    return [...list].sort(
      (a, b) => getTimestampSortMs(b.createdAt) - getTimestampSortMs(a.createdAt)
    );
  }, [transactions, mode, user]);

  const sortedDistributions = useMemo(
    () =>
      [...distributions].sort(
        (a, b) => getTimestampSortMs(b.createdAt) - getTimestampSortMs(a.createdAt)
      ),
    [distributions]
  );

  const distributedOrderIds = useMemo(
    () => new Set(distributions.map((d) => d.orderId || d.id)),
    [distributions]
  );

  // Orders eligible for payment distribution that have not yet been split
  const eligibleUndistributedOrders = useMemo(() => {
    if (mode !== "admin") return [];
    return orders.filter((ord) => {
      if (!ord || ord.status === "cancelled") return false;
      if (ord.distributionId || distributedOrderIds.has(ord.id)) return false;
      if (ord.paymentMethod === "Cash on Delivery") {
        return ord.status === "delivered";
      }
      return ord.paymentStatus === "paid";
    });
  }, [mode, orders, distributedOrderIds]);

  // Role-specific KPI summaries
  const summaryStats = useMemo(() => {
    const activeDist = sortedDistributions.filter(
      (d) =>
        d.restaurantSettlementStatus !== "voided" &&
        d.deliverySettlementStatus !== "voided"
    );
    const activeTxs = scopedTransactions.filter((t) => t.settlementStatus !== "voided");

    if (mode === "admin") {
      const totalDistributedVolume = activeDist.reduce(
        (sum, d) => sum + Number(d.totalOrderAmount || 0),
        0
      );
      const restTotal = activeDist.reduce((sum, d) => sum + Number(d.restaurantAmount || 0), 0);
      const restSettled = activeDist
        .filter((d) => d.restaurantSettlementStatus === "settled")
        .reduce((sum, d) => sum + Number(d.restaurantAmount || 0), 0);
      const delTotal = activeDist.reduce(
        (sum, d) => sum + Number(d.deliveryPartnerAmount || 0),
        0
      );
      const delSettled = activeDist
        .filter((d) => d.deliverySettlementStatus === "settled")
        .reduce((sum, d) => sum + Number(d.deliveryPartnerAmount || 0), 0);
      const adminTotal = activeDist.reduce((sum, d) => sum + Number(d.adminAmount || 0), 0);
      const adminCommissionTotal = activeDist.reduce(
        (sum, d) => sum + Number(d.adminCommissionAmount || 0),
        0
      );
      return {
        totalDistributedVolume,
        restTotal,
        restSettled,
        restPending: Math.max(0, restTotal - restSettled),
        delTotal,
        delSettled,
        delPending: Math.max(0, delTotal - delSettled),
        adminTotal,
        adminCommissionTotal,
        adminChargesTotal: Math.max(0, adminTotal - adminCommissionTotal),
        distributionCount: activeDist.length
      };
    }

    const grossAmount = activeTxs.reduce((sum, t) => sum + Number(t.grossAmount || 0), 0);
    const commissionDeducted = activeTxs.reduce(
      (sum, t) => sum + Number(t.commissionDeducted || 0),
      0
    );
    const netAmount = activeTxs.reduce((sum, t) => sum + Number(t.netAmount || 0), 0);
    const settledAmount = activeTxs
      .filter((t) => t.settlementStatus === "settled")
      .reduce((sum, t) => sum + Number(t.netAmount || 0), 0);
    const pendingAmount = Math.max(0, netAmount - settledAmount);

    return {
      grossAmount,
      commissionDeducted,
      netAmount,
      settledAmount,
      pendingAmount,
      txCount: activeTxs.length
    };
  }, [mode, sortedDistributions, scopedTransactions]);

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedTransactions.filter((tx) => {
      if (mode === "admin" && recipientFilter !== "all" && tx.recipientType !== recipientFilter) {
        return false;
      }
      if (statusFilter !== "all" && tx.settlementStatus !== statusFilter) {
        return false;
      }
      if (q) {
        const haystack = [
          tx.orderId,
          tx.paymentId,
          tx.recipientName,
          tx.restaurantName,
          tx.settlementRef
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [scopedTransactions, mode, recipientFilter, statusFilter, searchQuery]);

  const filteredDistributions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedDistributions.filter((dist) => {
      if (q) {
        const haystack = [
          dist.orderId,
          dist.paymentId,
          dist.restaurantName,
          dist.riderName,
          dist.restaurantSettlementRef,
          dist.deliverySettlementRef
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [sortedDistributions, searchQuery]);

  const pendingSettleableTxs = useMemo(
    () =>
      mode === "admin"
        ? scopedTransactions.filter(
            (tx) =>
              tx.recipientType !== "admin" &&
              (tx.settlementStatus === "pending" || tx.settlementStatus === "processing")
          )
        : [],
    [mode, scopedTransactions]
  );

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    if (!onSaveCommissionConfig) return;
    setConfigFeedback(null);
    setSavingConfig(true);
    try {
      await onSaveCommissionConfig({
        restaurantCommissionPct: Number(draftRestPct),
        deliveryPlatformFeePct: Number(draftDeliveryPct),
        autoSettleOnlineOrders: Boolean(draftAutoSettle)
      });
      setConfigFeedback({
        type: "success",
        message: "Commission & split settings saved. Applies immediately to new paid orders."
      });
    } catch (err) {
      setConfigFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to save commission rules."
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSingleSettle = async (tx, targetStatus) => {
    if (!settleHandler) return;
    setLedgerError(null);
    setLedgerSuccess(null);
    setBusyTxId(tx.id);
    try {
      await settleHandler(tx, targetStatus);
      setLedgerSuccess(
        `${recipientLabel(tx.recipientType)} payout for #${String(tx.orderId || "").slice(-6).toUpperCase()} marked ${targetStatus}.`
      );
    } catch (err) {
      setLedgerError(err instanceof Error ? err.message : "Failed to update settlement status.");
    } finally {
      setBusyTxId((curr) => (curr === tx.id ? null : curr));
    }
  };

  const handleBatchSettle = async () => {
    if (!batchSettleHandler || pendingSettleableTxs.length === 0) return;
    setLedgerError(null);
    setLedgerSuccess(null);
    setBatchSettling(true);
    try {
      const settledCount = await batchSettleHandler(pendingSettleableTxs);
      const countText = typeof settledCount === "number" ? settledCount : pendingSettleableTxs.length;
      setLedgerSuccess(`Settled ${countText} pending payout${countText === 1 ? "" : "s"}.`);
    } catch (err) {
      setLedgerError(err instanceof Error ? err.message : "Failed to settle pending payouts.");
    } finally {
      setBatchSettling(false);
    }
  };

  const handleSyncEligible = async () => {
    if (!distributeOrdersHandler || eligibleUndistributedOrders.length === 0) return;
    setLedgerError(null);
    setLedgerSuccess(null);
    setSyncingEligible(true);
    try {
      const result = await distributeOrdersHandler(eligibleUndistributedOrders);
      if (result && typeof result === "object" && "succeeded" in result) {
        if (result.succeeded > 0) {
          setLedgerSuccess(
            `Distributed payment split for ${result.succeeded} order${result.succeeded === 1 ? "" : "s"}.`
          );
        }
        if (result.failed > 0) {
          const sample = result.failures?.[0];
          setLedgerError(
            `${result.failed} order${result.failed === 1 ? "" : "s"} could not be distributed${sample ? ` (#${String(sample.orderId || "").slice(-6).toUpperCase()}: ${sample.message})` : ""}.`
          );
        }
      } else {
        setLedgerSuccess(`Distributed ${eligibleUndistributedOrders.length} eligible orders.`);
      }
    } catch (err) {
      setLedgerError(err instanceof Error ? err.message : "Failed to distribute eligible orders.");
    } finally {
      setSyncingEligible(false);
    }
  };

  return (
    <div className="space-y-6">
      {ledgerError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-brand/10 border border-brand/30 text-xs font-semibold text-brand flex items-center justify-between gap-2"
        >
          <span>{ledgerError}</span>
          <button type="button" onClick={() => setLedgerError(null)} className="underline cursor-pointer shrink-0">
            Dismiss
          </button>
        </div>
      )}
      {ledgerSuccess && (
        <div
          role="status"
          className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-[#24963F] flex items-center justify-between gap-2"
        >
          <span>{ledgerSuccess}</span>
          <button type="button" onClick={() => setLedgerSuccess(null)} className="underline cursor-pointer shrink-0">
            Dismiss
          </button>
        </div>
      )}
      {/* Header Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-[#1C1C1C] dark:text-neutral-100">
            {mode === "admin"
              ? "Automated Payment Splitting & Settlement Ledger"
              : mode === "restaurant"
                ? "Restaurant Earnings & Payout Tracking"
                : "Delivery Partner Earnings & Settlements"}
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            {mode === "admin"
              ? "Every verified customer payment splits automatically into Restaurant Net, Delivery Partner Fee, and Cravix Commission + Taxes with zero duplicate payouts."
              : mode === "restaurant"
                ? `Active Cravix platform commission: ${activeConfig.restaurantCommissionPct}% on food subtotal after discounts. Online orders credit immediately on payment; COD credits on delivery.`
                : activeConfig.deliveryPlatformFeePct === 0
                  ? "You keep 100% of the customer delivery fee per completed order. Online trips credit on order confirmation; COD trips credit upon drop-off."
                  : `You receive ${100 - activeConfig.deliveryPlatformFeePct}% of each trip delivery fee (${activeConfig.deliveryPlatformFeePct}% platform dispatch fee).`}
          </p>
        </div>

        {mode === "admin" && (
          <div className="flex items-center gap-1 p-1 bg-neutral-200/70 dark:bg-neutral-800/80 rounded-xl w-fit shrink-0">
            {[
              { id: "ledger", label: `Payout Ledger (${scopedTransactions.length})` },
              { id: "splits", label: `Order Splits (${sortedDistributions.length})` }
            ].map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setViewMode(v.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === v.id
                    ? "bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 shadow-sm"
                    : "text-neutral-600 dark:text-neutral-400 hover:text-[#1C1C1C] dark:hover:text-neutral-200"
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Admin Sync Eligible Orders Banner */}
      {mode === "admin" && eligibleUndistributedOrders.length > 0 && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="text-xs sm:text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
                {eligibleUndistributedOrders.length} completed/paid{" "}
                {eligibleUndistributedOrders.length === 1 ? "order is" : "orders are"} ready for
                payment distribution
              </div>
              <p className="text-xs text-neutral-600 dark:text-neutral-300">
                Run verified backend splitting to record payout ledgers for previously placed paid
                or delivered COD orders.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={syncingEligible}
            onClick={handleSyncEligible}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1C1C1C] dark:bg-neutral-100 text-white dark:text-[#111318] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingEligible ? "animate-spin" : ""}`} />
            {syncingEligible
              ? "Distributing..."
              : `Distribute ${eligibleUndistributedOrders.length} Orders`}
          </button>
        </div>
      )}

      {/* Role-Aware Financial KPI Strip */}
      {mode === "admin" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-1">
            <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400 font-medium">
              <span>Distributed Order Volume</span>
              <BadgeIndianRupee className="w-4 h-4 text-brand" />
            </div>
            <div className="text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
              {formatExactCurrency(summaryStats.totalDistributedVolume)}
            </div>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
              Across {summaryStats.distributionCount} split{" "}
              {summaryStats.distributionCount === 1 ? "order" : "orders"}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-1">
            <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400 font-medium">
              <span>Restaurant Net Share</span>
              <Landmark className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            </div>
            <div className="text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
              {formatExactCurrency(summaryStats.restTotal)}
            </div>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
              Settled {formatExactCurrency(summaryStats.restSettled)} · Pending{" "}
              {formatExactCurrency(summaryStats.restPending)}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-1">
            <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400 font-medium">
              <span>Delivery Partner Pool</span>
              <Wallet className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            </div>
            <div className="text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
              {formatExactCurrency(summaryStats.delTotal)}
            </div>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
              Settled {formatExactCurrency(summaryStats.delSettled)} · Pending{" "}
              {formatExactCurrency(summaryStats.delPending)}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-1">
            <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400 font-medium">
              <span>Cravix Commission &amp; Taxes</span>
              <ShieldCheck className="w-4 h-4 text-[#24963F]" />
            </div>
            <div className="text-2xl font-bold text-[#24963F] tabular-nums">
              {formatExactCurrency(summaryStats.adminTotal)}
            </div>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
              Commissions {formatExactCurrency(summaryStats.adminCommissionTotal)} · Charges{" "}
              {formatExactCurrency(summaryStats.adminChargesTotal)}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-1">
            <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">
              {mode === "restaurant" ? "Gross Food Revenue" : "Gross Trip Fees"}
            </div>
            <div className="text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
              {formatExactCurrency(summaryStats.grossAmount)}
            </div>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
              {summaryStats.txCount} distributed {summaryStats.txCount === 1 ? "order" : "orders"}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-1">
            <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">
              {mode === "restaurant"
                ? `Cravix Commission (${activeConfig.restaurantCommissionPct}%)`
                : `Platform Dispatch Fee (${activeConfig.deliveryPlatformFeePct}%)`}
            </div>
            <div className="text-2xl font-bold text-brand tabular-nums">
              -{formatExactCurrency(summaryStats.commissionDeducted)}
            </div>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
              Deducted per verified split
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-1">
            <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">
              Net Earnings
            </div>
            <div className="text-2xl font-bold text-[#24963F] tabular-nums">
              {formatExactCurrency(summaryStats.netAmount)}
            </div>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
              Verified payable earnings
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-1">
            <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">
              Settlement Balance
            </div>
            <div className="text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
              {formatExactCurrency(summaryStats.pendingAmount)}
            </div>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
              Pending · Settled {formatExactCurrency(summaryStats.settledAmount)}
            </div>
          </div>
        </div>
      )}

      {/* Admin Commission Config + Live Split Simulator */}
      {mode === "admin" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <form
            onSubmit={handleSaveConfig}
            className="lg:col-span-7 p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Settings2 className="w-4 h-4 text-brand" />
                <h3 className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
                  Configurable Commission Rules
                </h3>
              </div>
              <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                Server-validated on every split
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Cravix Restaurant Commission (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step={0.5}
                  value={draftRestPct}
                  onChange={(e) => setDraftRestPct(Number(e.target.value))}
                  className="w-full px-3.5 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 tabular-nums focus:outline-none focus:border-brand"
                />
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  Allowed 0% – 50% of food order amount (subtotal minus discount).
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Delivery Fee Platform Share (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  step={0.5}
                  value={draftDeliveryPct}
                  onChange={(e) => setDraftDeliveryPct(Number(e.target.value))}
                  className="w-full px-3.5 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 tabular-nums focus:outline-none focus:border-brand"
                />
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  Default 0% (delivery partner receives 100% of delivery fee). Max 30%.
                </p>
              </div>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-neutral-700 dark:text-neutral-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={draftAutoSettle}
                onChange={(e) => setDraftAutoSettle(e.target.checked)}
                className="accent-[#24963F] mt-0.5"
              />
              <span>
                <span className="font-semibold text-[#1C1C1C] dark:text-neutral-100">
                  Auto-mark verified Razorpay online splits as Settled immediately
                </span>
                <span className="block text-[11px] text-neutral-500 dark:text-neutral-400">
                  Leave unchecked to review and settle partner payouts manually or in batches.
                </span>
              </span>
            </label>

            {configFeedback && (
              <div
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${
                  configFeedback.type === "success"
                    ? "bg-[#24963F]/10 text-[#24963F]"
                    : "bg-brand/10 text-brand"
                }`}
              >
                {configFeedback.message}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingConfig}
                className="px-4 py-2 rounded-xl bg-brand hover:bg-brand-dark disabled:opacity-60 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                {savingConfig ? "Saving Rules..." : "Save Commission Settings"}
              </button>
            </div>
          </form>

          {/* Live Split Simulator */}
          <div className="lg:col-span-5 p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calculator className="w-4 h-4 text-brand" />
                <h3 className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
                  Live Split Calculator
                </h3>
              </div>
              <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 tabular-nums">
                Order Total: {formatExactCurrency(previewSplit.totalOrderAmount)}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                  Food (₹)
                </label>
                <input
                  type="number"
                  min={1}
                  value={previewSubtotal}
                  onChange={(e) => setPreviewSubtotal(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-xs border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                  Delivery (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={previewDeliveryFee}
                  onChange={(e) => setPreviewDeliveryFee(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-xs border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                  Taxes (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={previewTaxes}
                  onChange={(e) => setPreviewTaxes(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-xs border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 tabular-nums"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-neutral-600 dark:text-neutral-300">
                  Restaurant ({100 - previewSplit.restaurantCommissionPct}% of food)
                </span>
                <span className="font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
                  {formatExactCurrency(previewSplit.restaurantAmount)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-neutral-600 dark:text-neutral-300">
                  Delivery Partner ({100 - previewSplit.deliveryPlatformFeePct}% of delivery fee)
                </span>
                <span className="font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
                  {formatExactCurrency(previewSplit.deliveryPartnerAmount)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-neutral-600 dark:text-neutral-300">
                  Cravix Admin (Commission + Taxes)
                </span>
                <span className="font-bold text-[#24963F] tabular-nums">
                  {formatExactCurrency(previewSplit.adminAmount)}
                </span>
              </div>
              <div className="pt-1.5 border-t border-dashed border-neutral-200 dark:border-neutral-700 flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
                <span>Split Reconciliation Sum</span>
                <span className="font-semibold text-[#1C1C1C] dark:text-neutral-200">
                  {formatExactCurrency(
                    previewSplit.restaurantAmount +
                      previewSplit.deliveryPartnerAmount +
                      previewSplit.adminAmount
                  )}{" "}
                  = {formatExactCurrency(previewSplit.totalOrderAmount)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Search, Filters & Batch Settlement Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-neutral-400 dark:text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search order ID, restaurant, partner, or settlement ref..."
              className="w-full pl-10 pr-4 py-2 text-xs sm:text-sm bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 rounded-xl text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-brand"
            />
          </div>

          {mode === "admin" && viewMode === "ledger" && (
            <select
              value={recipientFilter}
              onChange={(e) => setRecipientFilter(e.target.value)}
              aria-label="Filter by recipient role"
              className="px-3 py-2 text-xs font-semibold bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 rounded-xl text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
            >
              <option value="all">All Recipients</option>
              <option value="restaurant">Restaurants</option>
              <option value="delivery_partner">Delivery Partners</option>
              <option value="admin">Cravix Admin</option>
            </select>
          )}

          {viewMode === "ledger" && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by settlement status"
              className="px-3 py-2 text-xs font-semibold bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 rounded-xl text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-brand"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="processing">Processing</option>
              <option value="settled">Settled</option>
              <option value="voided">Voided</option>
            </select>
          )}
        </div>

        {mode === "admin" && viewMode === "ledger" && pendingSettleableTxs.length > 0 && (
          <button
            type="button"
            disabled={batchSettling}
            onClick={handleBatchSettle}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#24963F] hover:bg-[#1e7f34] disabled:opacity-60 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {batchSettling
              ? "Settling All Pending..."
              : `Settle All Pending (${pendingSettleableTxs.length})`}
          </button>
        )}
      </div>

      {/* VIEW A: ORDER SPLITS AUDIT (ADMIN ONLY) */}
      {mode === "admin" && viewMode === "splits" ? (
        <div className="space-y-3">
          {filteredDistributions.length === 0 ? (
            <div className="p-10 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 text-center space-y-2">
              <ArrowDownUp className="w-7 h-7 text-neutral-300 dark:text-neutral-600 mx-auto" />
              <p className="text-sm font-semibold text-[#1C1C1C] dark:text-neutral-100">
                No payment splits recorded yet
              </p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Splits appear automatically when customers pay online or when COD orders are
                delivered.
              </p>
            </div>
          ) : (
            filteredDistributions.map((dist) => {
              const distId = dist.orderId || dist.id;
              const isExpanded = expandedOrderId === distId;
              return (
                <div
                  key={distId}
                  className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-[#1C1C1C] dark:text-neutral-100">
                          #{distId.slice(-8).toUpperCase()}
                        </span>
                        <span className="text-neutral-400 dark:text-neutral-500">·</span>
                        <span className="font-semibold text-[#1C1C1C] dark:text-neutral-100">
                          {dist.restaurantName}
                        </span>
                        <span className="text-neutral-400 dark:text-neutral-500">·</span>
                        <span className="text-neutral-600 dark:text-neutral-400">
                          {dist.paymentMethod} ({dist.paymentStatus === "paid" ? "Paid Online" : "COD Collected"})
                        </span>
                        <span className="text-neutral-400 dark:text-neutral-500">·</span>
                        <span className="text-neutral-500 dark:text-neutral-400">
                          {formatTimestampShort(dist.createdAt)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
                        <span>
                          Total:{" "}
                          <strong className="text-[#1C1C1C] dark:text-neutral-100">
                            {formatExactCurrency(dist.totalOrderAmount)}
                          </strong>
                        </span>
                        <span>
                          Restaurant:{" "}
                          <strong className="text-blue-700 dark:text-blue-400">
                            {formatExactCurrency(dist.restaurantAmount)}
                          </strong>
                        </span>
                        <span>
                          Delivery:{" "}
                          <strong className="text-amber-700 dark:text-amber-400">
                            {formatExactCurrency(dist.deliveryPartnerAmount)}
                          </strong>
                        </span>
                        <span>
                          Cravix:{" "}
                          <strong className="text-[#24963F]">
                            {formatExactCurrency(dist.adminAmount)}
                          </strong>
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setExpandedOrderId(isExpanded ? null : distId)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-[#1C1C1C] dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isExpanded ? "Hide Split Details" : "Inspect Split"}
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-neutral-50 dark:bg-[#1F2229] space-y-1">
                        <div className="font-bold text-[#1C1C1C] dark:text-neutral-100">
                          Restaurant Leg
                        </div>
                        <div className="text-neutral-500 dark:text-neutral-400 tabular-nums">
                          Food Gross: {formatExactCurrency(dist.grossFoodAmount)}
                        </div>
                        <div className="text-brand tabular-nums">
                          Commission ({dist.restaurantCommissionPct}%): -
                          {formatExactCurrency(dist.restaurantCommissionAmount)}
                        </div>
                        <div className="font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
                          Net: {formatExactCurrency(dist.restaurantAmount)} (
                          {dist.restaurantSettlementStatus})
                        </div>
                      </div>

                      <div className="p-3 rounded-xl bg-neutral-50 dark:bg-[#1F2229] space-y-1">
                        <div className="font-bold text-[#1C1C1C] dark:text-neutral-100">
                          Delivery Partner Leg
                        </div>
                        <div className="text-neutral-500 dark:text-neutral-400 truncate">
                          Rider: {dist.riderName || "Unassigned"}
                        </div>
                        <div className="text-neutral-500 dark:text-neutral-400 tabular-nums">
                          Delivery Fee: {formatExactCurrency(dist.deliveryFee)} (Fee{" "}
                          {dist.deliveryPlatformFeePct}%)
                        </div>
                        <div className="font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
                          Net: {formatExactCurrency(dist.deliveryPartnerAmount)} (
                          {dist.deliverySettlementStatus})
                        </div>
                      </div>

                      <div className="p-3 rounded-xl bg-neutral-50 dark:bg-[#1F2229] space-y-1">
                        <div className="font-bold text-[#1C1C1C] dark:text-neutral-100">
                          Cravix Platform Leg
                        </div>
                        <div className="text-neutral-500 dark:text-neutral-400 tabular-nums">
                          Commissions: {formatExactCurrency(dist.adminCommissionAmount)}
                        </div>
                        <div className="text-neutral-500 dark:text-neutral-400 tabular-nums">
                          Taxes &amp; Charges: {formatExactCurrency(dist.applicableCharges)}
                        </div>
                        <div className="font-bold text-[#24963F] tabular-nums">
                          Net: {formatExactCurrency(dist.adminAmount)} ({dist.adminSettlementStatus})
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      ) : (
        /* VIEW B: TRANSACTION & SETTLEMENT LEDGER TABLE */
        <div className="bg-white dark:bg-[#17191E] rounded-2xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
          {loading ? (
            <div className="p-8 space-y-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-12 rounded-xl bg-neutral-100 dark:bg-neutral-800 animate-pulse"
                />
              ))}
            </div>
          ) : filteredTransactions.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Clock className="w-7 h-7 text-neutral-300 dark:text-neutral-600 mx-auto" />
              <p className="text-sm font-semibold text-[#1C1C1C] dark:text-neutral-100">
                No payout transactions match this filter
              </p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                {mode === "delivery"
                  ? "Pick up and deliver orders to earn delivery fee payouts tracked here."
                  : mode === "restaurant"
                    ? "Verified customer orders for your kitchen automatically create payout ledger rows here."
                    : "Adjust filters or place/deliver an order to generate automated split transactions."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#1F2229] text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                    <th className="py-3 px-4">Order &amp; Method</th>
                    <th className="py-3 px-4">Recipient</th>
                    <th className="py-3 px-4 text-right">Gross</th>
                    <th className="py-3 px-4 text-right">Commission</th>
                    <th className="py-3 px-4 text-right">Net Payout</th>
                    <th className="py-3 px-4">Settlement</th>
                    {mode === "admin" && <th className="py-3 px-4 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 text-xs sm:text-sm">
                  {filteredTransactions.map((tx) => {
                    const statusMeta =
                      SETTLEMENT_STATUS_META[tx.settlementStatus] || SETTLEMENT_STATUS_META.pending;
                    const isBusy = busyTxId === tx.id;
                    const canProcess =
                      mode === "admin" &&
                      tx.recipientType !== "admin" &&
                      tx.settlementStatus === "pending";
                    const canSettle =
                      mode === "admin" &&
                      tx.recipientType !== "admin" &&
                      (tx.settlementStatus === "pending" || tx.settlementStatus === "processing");
                    return (
                      <tr
                        key={tx.id}
                        className="hover:bg-neutral-50/60 dark:hover:bg-neutral-800/40"
                      >
                        <td className="py-3 px-4">
                          <div className="font-mono text-xs font-bold text-[#1C1C1C] dark:text-neutral-100">
                            #{String(tx.orderId || "").slice(-8).toUpperCase()}
                          </div>
                          <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                            {tx.paymentMethod} · {formatTimestampShort(tx.createdAt)}
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <div className="font-semibold text-xs text-[#1C1C1C] dark:text-neutral-100">
                            {tx.recipientName}
                          </div>
                          <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                            {recipientLabel(tx.recipientType)}
                            {tx.recipientType === "delivery_partner" && !tx.recipientUid
                              ? " · Unclaimed Pickup"
                              : ""}
                          </div>
                        </td>

                        <td className="py-3 px-4 text-right text-xs text-neutral-700 dark:text-neutral-300 tabular-nums whitespace-nowrap">
                          {formatExactCurrency(tx.grossAmount)}
                        </td>

                        <td className="py-3 px-4 text-right text-xs tabular-nums whitespace-nowrap">
                          {tx.recipientType === "admin" ? (
                            <span className="text-neutral-500 dark:text-neutral-400">
                              +{formatExactCurrency(tx.commissionDeducted)} fee
                              {Number(tx.applicableCharges || 0) > 0
                                ? ` + ${formatExactCurrency(tx.applicableCharges)} tax`
                                : ""}
                            </span>
                          ) : Number(tx.commissionDeducted || 0) > 0 ? (
                            <span className="text-brand font-medium">
                              -{formatExactCurrency(tx.commissionDeducted)} ({tx.commissionPct}%)
                            </span>
                          ) : (
                            <span className="text-neutral-400 dark:text-neutral-500">₹0.00</span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right text-xs font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums whitespace-nowrap">
                          {formatExactCurrency(tx.netAmount)}
                        </td>

                        <td className="py-3 px-4">
                          <div className="space-y-1">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-semibold ${statusMeta.badgeClass}`}
                            >
                              {statusMeta.label}
                            </span>
                            {tx.settlementRef && (
                              <div className="font-mono text-[10px] text-neutral-500 dark:text-neutral-400 truncate max-w-[140px]">
                                {tx.settlementRef}
                              </div>
                            )}
                          </div>
                        </td>

                        {mode === "admin" && (
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-end gap-1.5">
                              {canProcess && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleSingleSettle(tx, "processing")}
                                  className="px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-[11px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
                                >
                                  Process
                                </button>
                              )}
                              {canSettle && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleSingleSettle(tx, "settled")}
                                  className="px-2.5 py-1 rounded-lg bg-[#24963F] hover:bg-[#1e7f34] text-white text-[11px] font-bold whitespace-nowrap cursor-pointer disabled:opacity-50"
                                >
                                  {isBusy ? "Settling..." : "Settle"}
                                </button>
                              )}
                              {!canProcess && !canSettle && (
                                <span className="text-[11px] text-neutral-400 dark:text-neutral-500">
                                  Finalized
                                </span>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export { EarningsSettlementTab };
