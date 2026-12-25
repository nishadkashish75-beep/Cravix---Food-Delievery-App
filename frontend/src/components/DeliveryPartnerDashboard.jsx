import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bike,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCheck2,
  History,
  KeyRound,
  LocateFixed,
  MapPin,
  Navigation,
  PackageCheck,
  Phone,
  Power,
  Radar,
  Store,
  X,
  XCircle
} from "lucide-react";
import { CITIES_CONFIG } from "../data/seedCatalog";
import {
  estimatePickupAndDropDistances,
  formatDistanceKm,
  resolveOrderPickupAndDropCoords
} from "../utils/dispatchHelpers";
import { getOrderStatusMeta } from "../utils/orderStatus";
import {
  calculatePaymentSplit,
  DEFAULT_COMMISSION_CONFIG,
  formatExactCurrency
} from "../utils/paymentSplit";
import { extractReadableError, formatCurrency } from "../utils/validation";
import { AssignmentLogsList } from "./AssignmentLogsDrawer";
import { DeliveryEarningsChart } from "./DeliveryEarningsChart";
import { EarningsSettlementTab } from "./EarningsSettlementTab";
import { PartnerApprovalGate } from "./PartnerApprovalGate";
import { SupportTicketsPanel } from "./SupportTicketsPanel";
import { VegBadge } from "./VegBadge";

const ACTIVE_RIDER_STATUSES = new Set([
  "partner_assigned",
  "partner_reached",
  "preparing",
  "ready_for_pickup",
  "picked_up",
  "out_for_delivery"
]);

const OPEN_CLAIMABLE_STATUSES = new Set([
  "confirmed",
  "finding_partner",
  "preparing",
  "ready_for_pickup"
]);

const RIDER_PROGRESS_STEPS = [
  { key: "partner_assigned", label: "Accepted", sublabel: "Heading to kitchen" },
  { key: "partner_reached", label: "At Kitchen", sublabel: "Arrived at counter" },
  { key: "picked_up", label: "Order Picked Up", sublabel: "Parcel collected" },
  { key: "out_for_delivery", label: "On the Way", sublabel: "En route to drop" },
  { key: "delivered", label: "Delivered", sublabel: "Completed" }
];

function getRiderStepIndex(status) {
  const idx = RIDER_PROGRESS_STEPS.findIndex((s) => s.key === status);
  if (idx !== -1) return idx;
  if (status === "preparing" || status === "ready_for_pickup") return 1;
  return 0;
}

function getOrderMs(o) {
  const raw = o?.deliveredAt ?? o?.updatedAt ?? o?.createdAt;
  if (!raw) return 0;
  if (typeof raw?.toDate === "function") return raw.toDate().getTime();
  if (typeof raw?.seconds === "number") return raw.seconds * 1000;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

function canPartnerClaimOrder(order, userUid) {
  if (!order || !userUid) return false;
  if (order.riderUid && order.riderUid !== "") return false;
  if (!OPEN_CLAIMABLE_STATUSES.has(order.status)) return false;
  const offerUid = String(order.pendingOfferRiderUid || "");
  if (!offerUid || offerUid === userUid || offerUid.startsWith("dp_seed_")) {
    return true;
  }
  if (order.assignmentStatus === "no_partner_available") {
    return true;
  }
  if (Number(order.offerExpiresAtMs) > 0 && Date.now() >= Number(order.offerExpiresAtMs)) {
    return true;
  }
  return false;
}

const DeliveryPartnerDashboard = ({
  user,
  profile,
  partnerApprovalStatus = "pending",
  isAdmin = false,
  location,
  partnerPresence = null,
  gpsStatus = "",
  orders = [],
  distributions = [],
  transactions = [],
  payoutsLoading = false,
  commissionConfig = DEFAULT_COMMISSION_CONFIG,
  tickets = [],
  loading,
  onToggleOnline,
  onRefreshGps,
  onAcceptOffer,
  onClaimOrder,
  onRejectOffer,
  onMarkReachedRestaurant,
  onAcceptPickup,
  onStartDelivery,
  onMarkDelivered,
  onUpdatePartnerProfile,
  onBrowseDiscover,
  onSignOut
}) => {
  const [activeTab, setActiveTab] = useState("active");
  const [openCityScope, setOpenCityScope] = useState("my_city");
  const [busyOrderId, setBusyOrderId] = useState(null);
  const [togglingOnline, setTogglingOnline] = useState(false);
  const [switchingZone, setSwitchingZone] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState(null);
  const [expandedLogsOrderId, setExpandedLogsOrderId] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // 4-digit OTP Handoff Modal State
  const [otpOrder, setOtpOrder] = useState(null);
  const [otpInput, setOtpInput] = useState("");
  const [otpError, setOtpError] = useState("");
  const [otpBusy, setOtpBusy] = useState(false);

  // Zone / Hub Quick Selection
  const activeCity = partnerPresence?.city || profile?.savedCity || location?.city || "Bengaluru";
  const activeLocality = partnerPresence?.locality || profile?.savedLocality || location?.locality || "Indiranagar";

  // Profile, Base Hub & KYC Form State
  const [docPhone, setDocPhone] = useState(profile?.phone || "");
  const [docVehicle, setDocVehicle] = useState(profile?.vehicleType || "Motorcycle / Scooter");
  const [docCity, setDocCity] = useState(activeCity);
  const [docLocality, setDocLocality] = useState(activeLocality);
  const [docLicense, setDocLicense] = useState(profile?.licenseNumber || "");
  const [docBank, setDocBank] = useState(profile?.bankDetails || "");
  const [savingDocs, setSavingDocs] = useState(false);
  const [docsFeedback, setDocsFeedback] = useState(null);

  useEffect(() => {
    setDocPhone(profile?.phone || "");
    setDocVehicle(profile?.vehicleType || "Motorcycle / Scooter");
    setDocCity(profile?.savedCity || partnerPresence?.city || location?.city || "Bengaluru");
    setDocLocality(profile?.savedLocality || partnerPresence?.locality || location?.locality || "Indiranagar");
    setDocLicense(profile?.licenseNumber || "");
    setDocBank(profile?.bankDetails || "");
  }, [profile, partnerPresence?.city, partnerPresence?.locality, location?.city, location?.locality]);

  const localityOptionsForDocCity = useMemo(() => {
    const match = CITIES_CONFIG.find((c) => c.city === docCity);
    return match ? match.localities.map((l) => l.name) : ["Central"];
  }, [docCity]);

  const localityOptionsForActiveCity = useMemo(() => {
    const match = CITIES_CONFIG.find((c) => c.city === activeCity);
    return match ? match.localities.map((l) => l.name) : ["Central"];
  }, [activeCity]);

  const incomingRequests = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status === "finding_partner" &&
          o.pendingOfferRiderUid === user?.uid &&
          (!o.riderUid || o.riderUid === "")
      ),
    [orders, user?.uid]
  );

  useEffect(() => {
    if (incomingRequests.length === 0) return undefined;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [incomingRequests.length]);

  const myActiveDeliveries = useMemo(
    () =>
      orders.filter(
        (o) =>
          ACTIVE_RIDER_STATUSES.has(o.status) &&
          o.riderUid === user?.uid
      ),
    [orders, user?.uid]
  );

  const openClaimableOrdersAll = useMemo(
    () =>
      orders.filter(
        (o) =>
          canPartnerClaimOrder(o, user?.uid) &&
          o.pendingOfferRiderUid !== user?.uid
      ),
    [orders, user?.uid]
  );

  const openClaimableInMyCity = useMemo(
    () =>
      openClaimableOrdersAll.filter(
        (o) => String(o.deliveryCity || "").toLowerCase() === String(activeCity).toLowerCase()
      ),
    [openClaimableOrdersAll, activeCity]
  );

  const openClaimableFiltered =
    openCityScope === "all_cities" ? openClaimableOrdersAll : openClaimableInMyCity;

  const myCompletedDeliveries = useMemo(
    () => orders.filter((o) => o.status === "delivered" && o.riderUid === user?.uid),
    [orders, user?.uid]
  );

  const hasConflictingActiveOrder = myActiveDeliveries.length > 0;
  const isOnline = partnerPresence ? Boolean(partnerPresence.isOnline) : true;
  const isAvailable = partnerPresence ? Boolean(partnerPresence.isAvailable) : !hasConflictingActiveOrder;

  const distributionByOrderId = useMemo(() => {
    const map = new Map();
    for (const d of distributions) {
      map.set(d.orderId || d.id, d);
    }
    return map;
  }, [distributions]);

  const myDeliveryTransactions = useMemo(
    () =>
      transactions.filter(
        (t) => t.recipientType === "delivery_partner" && t.settlementStatus !== "voided"
      ),
    [transactions]
  );

  const earningsSummary = useMemo(() => {
    const now = Date.now();
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const dayStartMs = startOfDay.getTime();
    const weekAgoMs = now - 7 * 86400000;
    const monthAgoMs = now - 30 * 86400000;

    let total = 0;
    let settled = 0;
    let pending = 0;
    let todayEarnings = 0;
    let weeklyEarnings = 0;
    let monthlyEarnings = 0;
    let todayDeliveries = 0;

    for (const o of myCompletedDeliveries) {
      const ms = getOrderMs(o);
      const dist = distributionByOrderId.get(o.id);
      const amt = Number(dist?.deliveryPartnerAmount ?? o.deliveryFee ?? 0);
      if (ms >= dayStartMs) {
        todayDeliveries += 1;
        todayEarnings += amt;
      }
      if (ms >= weekAgoMs) weeklyEarnings += amt;
      if (ms >= monthAgoMs) monthlyEarnings += amt;
    }

    for (const tx of myDeliveryTransactions) {
      const amt = Number(tx.netAmount || 0);
      total += amt;
      if (tx.settlementStatus === "settled") settled += amt;
      else if (tx.settlementStatus === "pending" || tx.settlementStatus === "processing") pending += amt;
    }

    const totalCompleted = myCompletedDeliveries.length;
    const incentiveBonus = Math.floor(totalCompleted / 5) * 100;

    return {
      totalDeliveryEarnings: total,
      settledDeliveryEarnings: settled,
      pendingDeliveryEarnings: pending,
      todayEarnings,
      weeklyEarnings,
      monthlyEarnings,
      todayDeliveries,
      incentiveBonus
    };
  }, [myCompletedDeliveries, myDeliveryTransactions, distributionByOrderId]);

  const displayedOrders =
    activeTab === "active"
      ? myActiveDeliveries
      : activeTab === "open_orders"
        ? openClaimableFiltered
        : activeTab === "requests"
          ? incomingRequests
          : myCompletedDeliveries;

  const handleAction = async (orderId, fn) => {
    setStatusFeedback(null);
    setBusyOrderId(orderId);
    try {
      await fn();
    } catch (err) {
      setStatusFeedback({
        type: "error",
        message: extractReadableError(err, "Unable to update delivery status.")
      });
    } finally {
      setBusyOrderId((curr) => (curr === orderId ? null : curr));
    }
  };

  const handleOnlineToggle = async () => {
    if (!onToggleOnline) return;
    if (isOnline && hasConflictingActiveOrder) {
      setStatusFeedback({
        type: "error",
        message: "Complete your active delivery before going offline."
      });
      return;
    }
    setStatusFeedback(null);
    setTogglingOnline(true);
    try {
      await onToggleOnline(!isOnline);
    } catch (err) {
      setStatusFeedback({
        type: "error",
        message: extractReadableError(err, "Failed to update online status.")
      });
    } finally {
      setTogglingOnline(false);
    }
  };

  const handleQuickZoneChange = async (nextCity, nextLocality) => {
    if (!onUpdatePartnerProfile || !user?.uid) return;
    setSwitchingZone(true);
    setStatusFeedback(null);
    try {
      const cityObj = CITIES_CONFIG.find((c) => c.city === nextCity);
      const resolvedLocality =
        nextLocality || cityObj?.localities?.[0]?.name || "Central";
      await onUpdatePartnerProfile(user.uid, {
        savedCity: nextCity,
        savedLocality: resolvedLocality
      });
      setStatusFeedback({
        type: "success",
        message: `Delivery hub updated to ${resolvedLocality}, ${nextCity}.`
      });
    } catch (err) {
      setStatusFeedback({
        type: "error",
        message: extractReadableError(err, "Unable to switch delivery hub.")
      });
    } finally {
      setSwitchingZone(false);
    }
  };

  const getOrderEarning = (order) => {
    const dist = distributionByOrderId.get(order.id);
    if (dist) return dist.deliveryPartnerAmount;
    return calculatePaymentSplit({
      subtotal: order.subtotal,
      discount: order.discount,
      deliveryFee: order.deliveryFee,
      taxes: order.taxes,
      totalAmount: order.totalAmount,
      commissionConfig
    }).deliveryPartnerAmount;
  };

  const initiateMarkDelivered = (order) => {
    if (order?.deliveryOtp && String(order.deliveryOtp).trim().length === 4) {
      setOtpOrder(order);
      setOtpInput("");
      setOtpError("");
      return;
    }
    void handleAction(order.id, () => onMarkDelivered(order));
  };

  const handleConfirmOtpDelivery = async (e) => {
    e.preventDefault();
    if (!otpOrder) return;
    const expected = String(otpOrder.deliveryOtp || "").trim();
    if (otpInput.trim() !== expected) {
      setOtpError("Incorrect 4-digit Delivery PIN. Ask the customer for the PIN shown in Order Tracking.");
      return;
    }
    setOtpBusy(true);
    setOtpError("");
    try {
      await onMarkDelivered(otpOrder);
      setOtpOrder(null);
      setOtpInput("");
    } catch (err) {
      setOtpError(extractReadableError(err, "Failed to complete delivery."));
    } finally {
      setOtpBusy(false);
    }
  };

  const handleSaveDocs = async (e) => {
    e.preventDefault();
    if (!onUpdatePartnerProfile || !user?.uid) return;
    setSavingDocs(true);
    setDocsFeedback(null);
    try {
      await onUpdatePartnerProfile(user.uid, {
        phone: docPhone.trim(),
        vehicleType: docVehicle.trim(),
        savedCity: docCity,
        savedLocality: docLocality,
        licenseNumber: docLicense.trim(),
        bankDetails: docBank.trim(),
        ...(docLicense.trim().length >= 5 ? { verificationDocStatus: "pending" } : {})
      });
      setDocsFeedback({ type: "success", text: "Partner profile, base hub & KYC documents saved." });
    } catch (err) {
      setDocsFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to update partner profile."
      });
    } finally {
      setSavingDocs(false);
    }
  };

  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <Bike className="w-10 h-10 text-brand mx-auto" />
        <h1 className="font-display text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100">
          Delivery Partner Desk
        </h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          Sign in with your approved delivery partner account to manage pickups and live deliveries.
        </p>
      </div>
    );
  }

  if (!isAdmin && partnerApprovalStatus !== "approved") {
    return (
      <PartnerApprovalGate
        user={user}
        profile={profile}
        accountRole="delivery_partner"
        partnerApprovalStatus={partnerApprovalStatus}
        onBrowseDiscover={onBrowseDiscover}
        onSignOut={onSignOut}
      />
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header + Duty / Zone / GPS Controls */}
      <header className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className={isOnline ? "text-[#24963F]" : "text-neutral-500 dark:text-neutral-400"}>
                {isOnline ? (isAvailable ? "Online · Ready for Orders" : "Online · Active Delivery") : "Offline"}
              </span>
              <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">·</span>
              <span className="text-neutral-600 dark:text-neutral-400">
                {profile?.vehicleType || "Motorcycle / Scooter"}
              </span>
              {partnerPresence &&
                Number.isFinite(Number(partnerPresence.lat)) &&
                Number.isFinite(Number(partnerPresence.lng)) && (
                <>
                  <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">·</span>
                  <span className="text-neutral-500 dark:text-neutral-400 tabular-nums">
                    GPS {Number(partnerPresence.lat).toFixed(4)}, {Number(partnerPresence.lng).toFixed(4)}
                  </span>
                </>
              )}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1C1C1C] dark:text-neutral-100">
              {profile?.displayName || user?.displayName || "Delivery Partner"} — Rider Desk
            </h1>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Operating Hub: <strong className="text-[#1C1C1C] dark:text-neutral-200">{activeLocality}, {activeCity}</strong>
              {gpsStatus ? ` · ${gpsStatus}` : ""}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {onRefreshGps && (
              <button
                type="button"
                onClick={onRefreshGps}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LocateFixed className="w-4 h-4 text-brand" />
                Sync GPS
              </button>
            )}

            {onToggleOnline && (
              <button
                type="button"
                disabled={togglingOnline || (isOnline && hasConflictingActiveOrder)}
                onClick={handleOnlineToggle}
                className={`inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                  isOnline
                    ? "bg-[#24963F] hover:bg-[#1e7f34] text-white"
                    : "bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700 text-[#1C1C1C] dark:text-neutral-100"
                }`}
              >
                <Power className="w-4 h-4" />
                {togglingOnline
                  ? "Updating..."
                  : isOnline
                    ? isAvailable
                      ? "Go Offline"
                      : "On Active Trip"
                    : "Go Online"}
              </button>
            )}
          </div>
        </div>

        {/* Operating Zone Quick Switcher */}
        {onUpdatePartnerProfile && (
          <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 flex flex-wrap items-center gap-2.5 text-xs">
            <span className="font-semibold text-neutral-600 dark:text-neutral-400 inline-flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-brand" />
              Switch Active Zone:
            </span>
            <select
              aria-label="Active delivery city"
              disabled={switchingZone}
              value={activeCity}
              onChange={(e) => void handleQuickZoneChange(e.target.value, "")}
              className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-xs font-medium text-[#1C1C1C] dark:text-neutral-100"
            >
              {CITIES_CONFIG.map((c) => (
                <option key={c.city} value={c.city}>
                  {c.city} ({c.state})
                </option>
              ))}
            </select>
            <select
              aria-label="Active delivery locality"
              disabled={switchingZone}
              value={activeLocality}
              onChange={(e) => void handleQuickZoneChange(activeCity, e.target.value)}
              className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-xs font-medium text-[#1C1C1C] dark:text-neutral-100"
            >
              {activeLocality && !localityOptionsForActiveCity.includes(activeLocality) && (
                <option value={activeLocality}>{activeLocality}</option>
              )}
              {localityOptionsForActiveCity.map((locName) => (
                <option key={locName} value={locName}>
                  {locName}
                </option>
              ))}
            </select>
          </div>
        )}
      </header>

      {statusFeedback && (
        <div
          role="status"
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            statusFeedback.type === "error"
              ? "bg-brand/10 border-brand/30 text-brand"
              : "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-[#24963F]"
          }`}
        >
          <span>{statusFeedback.message}</span>
          <button
            type="button"
            onClick={() => setStatusFeedback(null)}
            className="underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Prominent Live Incoming Delivery Request Banner (30s Window) */}
      {incomingRequests.length > 0 && (
        <section aria-label="Incoming delivery requests" className="space-y-3">
          {incomingRequests.map((reqOrder) => {
            const expiresMs = Number(reqOrder.offerExpiresAtMs || 0);
            const remainingSec = Math.max(0, Math.ceil((expiresMs - nowMs) / 1000));
            const pct = Math.min(100, Math.max(0, Math.round((remainingSec / 30) * 100)));
            const distInfo = estimatePickupAndDropDistances(reqOrder, partnerPresence);
            const earning = getOrderEarning(reqOrder);
            const isBusy = busyOrderId === reqOrder.id;

            return (
              <div
                key={`offer-${reqOrder.id}`}
                className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#17191E] border-2 border-brand shadow-lg space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-brand">
                      <Radar className="w-4 h-4" />
                      <span>New Delivery Offer</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">#{reqOrder.id.slice(-6).toUpperCase()}</span>
                    </div>
                    <h2 className="font-display text-xl font-bold text-[#1C1C1C] dark:text-neutral-100">
                      Pickup: {reqOrder.restaurantName} ({reqOrder.restaurantLocality})
                    </h2>
                  </div>

                  <div className="px-4 py-2 rounded-xl bg-brand/10 border border-brand/25 text-right shrink-0">
                    <div className="text-[11px] font-semibold text-brand">
                      Accept within
                    </div>
                    <div className="text-2xl font-extrabold text-brand tabular-nums leading-tight">
                      {remainingSec}s
                    </div>
                  </div>
                </div>

                <div className="h-1.5 w-full rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
                  <div
                    className="h-full bg-brand transition-all duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <div>
                    <div className="font-semibold text-neutral-500 dark:text-neutral-400">
                      Kitchen Pickup
                    </div>
                    <div className="font-bold text-[#1C1C1C] dark:text-neutral-100 mt-0.5">
                      {reqOrder.restaurantName}
                    </div>
                    <div className="text-neutral-600 dark:text-neutral-400">
                      {reqOrder.restaurantLocality}, {reqOrder.deliveryCity}
                    </div>
                  </div>

                  <div>
                    <div className="font-semibold text-neutral-500 dark:text-neutral-400">
                      Customer Drop
                    </div>
                    <div className="font-bold text-[#1C1C1C] dark:text-neutral-100 mt-0.5">
                      {reqOrder.customerName}
                    </div>
                    <div className="text-neutral-600 dark:text-neutral-400 line-clamp-2">
                      {reqOrder.deliveryAddress}
                    </div>
                  </div>

                  <div>
                    <div className="font-semibold text-neutral-500 dark:text-neutral-400">
                      Trip &amp; Rider Payout
                    </div>
                    <div className="text-base font-extrabold text-[#24963F] tabular-nums mt-0.5">
                      {formatExactCurrency(earning)}
                    </div>
                    <div className="text-neutral-600 dark:text-neutral-300 tabular-nums">
                      To kitchen: {formatDistanceKm(distInfo.riderToPickupKm)} · Drop: {formatDistanceKm(distInfo.pickupToDropKm)}
                    </div>
                  </div>
                </div>

                {hasConflictingActiveOrder && (
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs font-semibold text-amber-800 dark:text-amber-200 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    Finish your current active delivery before accepting a new request.
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleAction(reqOrder.id, () => onRejectOffer(reqOrder))}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-5 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#1F2229] hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-bold text-[#1C1C1C] dark:text-neutral-100 cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <XCircle className="w-4 h-4 text-brand" />
                    {isBusy ? "Updating..." : "Pass"}
                  </button>

                  <button
                    type="button"
                    disabled={isBusy || hasConflictingActiveOrder || remainingSec === 0}
                    onClick={() => handleAction(reqOrder.id, () => onAcceptOffer(reqOrder))}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-6 py-2.5 rounded-xl bg-[#24963F] hover:bg-[#1e7f34] disabled:opacity-50 text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {isBusy ? "Accepting..." : "Accept & Take Order"}
                  </button>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* 5-Column Operational KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800">
          <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">
            Open Orders in {activeCity}
          </div>
          <div className="text-2xl font-bold text-brand mt-1 tabular-nums">
            {openClaimableInMyCity.length}
          </div>
          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 tabular-nums">
            {openClaimableOrdersAll.length} pan-India · {incomingRequests.length} direct offer(s)
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800">
          <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">
            Active Trip
          </div>
          <div className="text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100 mt-1 tabular-nums">
            {myActiveDeliveries.length}
          </div>
          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 truncate">
            {myActiveDeliveries[0]
              ? getOrderStatusMeta(myActiveDeliveries[0].status).label
              : "Ready for next pickup"}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800">
          <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">
            Today&apos;s Drops
          </div>
          <div className="text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100 mt-1 tabular-nums">
            {earningsSummary.todayDeliveries}
          </div>
          <div className="text-[11px] text-[#24963F] mt-0.5 tabular-nums font-semibold">
            {formatExactCurrency(earningsSummary.todayEarnings)} today
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800">
          <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">
            Completed &amp; Bonus
          </div>
          <div className="text-2xl font-bold text-[#24963F] mt-1 tabular-nums">
            {myCompletedDeliveries.length} drops
          </div>
          <div className="text-[11px] text-amber-600 dark:text-amber-400 mt-0.5 tabular-nums font-semibold">
            Streak Bonus: {formatCurrency(earningsSummary.incentiveBonus)}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setActiveTab("earnings")}
          className="text-left p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700 transition-colors col-span-2 lg:col-span-1 cursor-pointer"
        >
          <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium flex items-center justify-between gap-2">
            <span>Wallet &amp; Payouts</span>
            <span className="text-[11px] font-semibold text-[#24963F] dark:text-emerald-400">
              View trends
            </span>
          </div>
          <div className="text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100 mt-1 tabular-nums">
            {formatExactCurrency(earningsSummary.totalDeliveryEarnings)}
          </div>
          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 tabular-nums">
            Settled {formatExactCurrency(earningsSummary.settledDeliveryEarnings)} · Pending {formatExactCurrency(earningsSummary.pendingDeliveryEarnings)}
          </div>
        </button>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-neutral-200/70 dark:bg-neutral-800/80 rounded-xl w-fit max-w-full overflow-x-auto">
        {[
          { id: "active", label: `Active Delivery (${myActiveDeliveries.length})` },
          { id: "open_orders", label: `Open Orders (${openClaimableOrdersAll.length})` },
          { id: "requests", label: `Incoming Offers (${incomingRequests.length})` },
          { id: "completed", label: `Completed (${myCompletedDeliveries.length})` },
          { id: "earnings", label: `Earnings & Payouts (${myDeliveryTransactions.length})` },
          { id: "profile", label: "Profile, Hub & KYC" },
          { id: "support", label: "Support" }
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === tab.id
                ? "bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 shadow-sm"
                : "text-neutral-600 dark:text-neutral-400 hover:text-[#1C1C1C] dark:hover:text-neutral-200"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "open_orders" && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-neutral-600 dark:text-neutral-400">
            Claim any unassigned kitchen order below to assign it to yourself and start pickup immediately.
          </div>
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-neutral-200/70 dark:bg-neutral-800/80">
            <button
              type="button"
              onClick={() => setOpenCityScope("my_city")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                openCityScope === "my_city"
                  ? "bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 shadow-xs"
                  : "text-neutral-600 dark:text-neutral-400"
              }`}
            >
              My City: {activeCity} ({openClaimableInMyCity.length})
            </button>
            <button
              type="button"
              onClick={() => setOpenCityScope("all_cities")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                openCityScope === "all_cities"
                  ? "bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 shadow-xs"
                  : "text-neutral-600 dark:text-neutral-400"
              }`}
            >
              All Locations ({openClaimableOrdersAll.length})
            </button>
          </div>
        </div>
      )}

      {activeTab === "earnings" ? (
        <div className="space-y-6">
          <DeliveryEarningsChart
            completedDeliveries={myCompletedDeliveries}
            distributions={distributions}
            transactions={myDeliveryTransactions}
            loading={payoutsLoading || loading}
            onBrowseOpenOrders={() => setActiveTab("open_orders")}
          />
          <EarningsSettlementTab
            mode="delivery"
            user={user}
            distributions={distributions}
            transactions={transactions}
            orders={orders}
            commissionConfig={commissionConfig}
            loading={payoutsLoading}
          />
        </div>
      ) : activeTab === "profile" ? (
        <form
          onSubmit={handleSaveDocs}
          className="p-6 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-5 max-w-2xl"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <FileCheck2 className="w-5 h-5 text-brand" />
              <div>
                <h2 className="font-display text-lg font-bold text-[#1C1C1C] dark:text-neutral-100">
                  Partner Profile, Operating Hub &amp; KYC
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Update your operating city/locality, phone, vehicle type, driving license, and UPI/bank payout details.
                </p>
              </div>
            </div>
            <span className="text-xs font-bold capitalize text-[#24963F]">
              KYC: {profile?.verificationDocStatus || "unverified"}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Registered Email
              </label>
              <input
                type="text"
                disabled
                value={user?.email || profile?.email || ""}
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800/70 text-sm text-neutral-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Phone Number
              </label>
              <input
                type="tel"
                required
                value={docPhone}
                onChange={(e) => setDocPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Operating City
              </label>
              <select
                value={docCity}
                onChange={(e) => {
                  const nextCity = e.target.value;
                  setDocCity(nextCity);
                  const found = CITIES_CONFIG.find((c) => c.city === nextCity);
                  setDocLocality(found?.localities?.[0]?.name || "Central");
                }}
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm"
              >
                {CITIES_CONFIG.map((c) => (
                  <option key={c.city} value={c.city}>
                    {c.city} ({c.state})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Operating Locality
              </label>
              <select
                value={docLocality}
                onChange={(e) => setDocLocality(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm"
              >
                {localityOptionsForDocCity.map((locName) => (
                  <option key={locName} value={locName}>
                    {locName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Vehicle Type
              </label>
              <select
                value={docVehicle}
                onChange={(e) => setDocVehicle(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm"
              >
                <option value="Motorcycle / Scooter">Motorcycle / Scooter</option>
                <option value="Electric Two-Wheeler">Electric Two-Wheeler</option>
                <option value="Bicycle">Bicycle</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Driving License / Govt ID
              </label>
              <input
                type="text"
                value={docLicense}
                onChange={(e) => setDocLicense(e.target.value)}
                placeholder="e.g., KA01-20220012345"
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Bank Account / UPI Payout Reference
              </label>
              <input
                type="text"
                value={docBank}
                onChange={(e) => setDocBank(e.target.value)}
                placeholder="e.g., ridername@okaxis or HDFC ****1234"
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm"
              />
            </div>
          </div>

          {docsFeedback && (
            <p className={`text-xs font-semibold ${docsFeedback.type === "error" ? "text-brand" : "text-[#24963F]"}`}>
              {docsFeedback.text}
            </p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingDocs}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-brand hover:bg-brand-dark disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
            >
              {savingDocs ? "Saving..." : "Save Profile, Hub & KYC"}
            </button>
          </div>
        </form>
      ) : activeTab === "support" ? (
        <SupportTicketsPanel
          user={user}
          userProfile={profile}
          accountRole="delivery_partner"
          isAdmin={false}
          tickets={tickets}
          orders={orders}
        />
      ) : loading ? (
        <div className="space-y-4">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="p-6 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 animate-pulse h-36"
            />
          ))}
        </div>
      ) : displayedOrders.length === 0 ? (
        <div className="p-10 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 text-center space-y-3">
          <Bike className="w-8 h-8 text-neutral-400 dark:text-neutral-500 mx-auto" />
          <h2 className="text-base font-bold text-[#1C1C1C] dark:text-neutral-100">
            {activeTab === "active"
              ? "No active delivery right now"
              : activeTab === "open_orders"
                ? openCityScope === "my_city"
                  ? `No open unassigned orders in ${activeCity}`
                  : "No open unassigned orders across locations right now"
                : activeTab === "requests"
                  ? "No direct 30s offer waiting right now"
                  : "No completed deliveries yet"}
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-md mx-auto">
            {activeTab === "active" && openClaimableOrdersAll.length > 0
              ? `There are ${openClaimableOrdersAll.length} unassigned order(s) ready to claim in Open Orders.`
              : isOnline
                ? "Stay Online with GPS synced. New nearby orders appear here automatically and can be claimed in one tap."
                : "You are currently Offline. Tap Go Online above to start receiving and accepting deliveries."}
          </p>
          {activeTab === "active" && openClaimableOrdersAll.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab("open_orders")}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-brand hover:bg-brand-dark text-white text-xs font-bold cursor-pointer"
            >
              Browse Open Orders ({openClaimableOrdersAll.length})
            </button>
          )}
          {activeTab === "open_orders" && openCityScope === "my_city" && openClaimableOrdersAll.length > 0 && (
            <button
              type="button"
              onClick={() => setOpenCityScope("all_cities")}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-brand hover:bg-brand-dark text-white text-xs font-bold cursor-pointer"
            >
              Show All {openClaimableOrdersAll.length} Orders Across Locations
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {displayedOrders.map((order) => {
            const isBusy = busyOrderId === order.id;
            const statusMeta = getOrderStatusMeta(order.status);
            const distInfo = estimatePickupAndDropDistances(order, partnerPresence);
            const { pickup, drop } = resolveOrderPickupAndDropCoords(order);
            const pickupMapUrl = `https://www.google.com/maps/dir/?api=1&destination=${pickup.lat},${pickup.lng}`;
            const dropMapUrl = `https://www.google.com/maps/dir/?api=1&destination=${drop.lat},${drop.lng}`;
            const earning = getOrderEarning(order);
            const dist = distributionByOrderId.get(order.id);
            const logsOpen = expandedLogsOrderId === order.id;
            const isMine = order.riderUid === user?.uid;
            const isClaimable = canPartnerClaimOrder(order, user?.uid);
            const stepIndex = getRiderStepIndex(order.status);
            const isCod = order.paymentMethod === "Cash on Delivery" && order.paymentStatus !== "paid";

            return (
              <article
                key={order.id}
                className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-5"
              >
                {/* Top Summary + Primary Status Controls */}
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                      <span className="font-mono font-bold text-[#1C1C1C] dark:text-neutral-100">
                        #{order.id.slice(-6).toUpperCase()}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-bold ${statusMeta.colorClass}`}>
                        {statusMeta.label}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-semibold tabular-nums ${isCod ? "text-amber-700 dark:text-amber-400" : "text-[#24963F]"}`}>
                        {isCod
                          ? `Collect Cash: ${formatCurrency(order.totalAmount)}`
                          : `Prepaid Online (${formatCurrency(order.totalAmount)})`}
                      </span>
                      {order.deliveryType === "scheduled" && order.scheduledSlotLabel && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                            <CalendarClock className="w-3.5 h-3.5" />
                            Scheduled: {order.scheduledSlotLabel}
                          </span>
                        </>
                      )}
                    </div>

                    <h3 className="font-display text-lg sm:text-xl font-bold text-[#1C1C1C] dark:text-neutral-100 flex items-center gap-2">
                      <Store className="w-4 h-4 text-brand shrink-0" />
                      <span className="truncate">{order.restaurantName}</span>
                    </h3>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-600 dark:text-neutral-400 tabular-nums">
                      <span>
                        {order.restaurantLocality}, {order.deliveryCity}
                      </span>
                      {distInfo.riderToPickupKm !== null && (
                        <span>To kitchen: {formatDistanceKm(distInfo.riderToPickupKm)}</span>
                      )}
                      {distInfo.pickupToDropKm && (
                        <span>Drop trip: {formatDistanceKm(distInfo.pickupToDropKm)}</span>
                      )}
                      <span className="font-bold text-[#24963F]">
                        Your Payout: {formatExactCurrency(earning)}
                        {dist ? ` (${dist.deliverySettlementStatus})` : ""}
                      </span>
                    </div>
                  </div>

                  {/* Action CTA Cluster */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isClaimable && onClaimOrder && (
                      <button
                        type="button"
                        disabled={isBusy || hasConflictingActiveOrder}
                        onClick={() => handleAction(order.id, () => onClaimOrder(order))}
                        className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#24963F] hover:bg-[#1e7f34] disabled:opacity-50 text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        {isBusy ? "Accepting..." : hasConflictingActiveOrder ? "Finish Active Trip First" : "Accept & Take Order"}
                      </button>
                    )}

                    {(order.status === "partner_assigned" || order.status === "preparing") && isMine && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleAction(order.id, () => onMarkReachedRestaurant(order))}
                          className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl border border-blue-600/30 bg-blue-50 dark:bg-blue-950/30 hover:bg-blue-100 dark:hover:bg-blue-950/60 disabled:opacity-60 text-blue-700 dark:text-blue-300 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <MapPin className="w-4 h-4" />
                          {isBusy ? "Updating..." : "Reached Kitchen"}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleAction(order.id, () => onAcceptPickup(order))}
                          className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-brand hover:bg-brand-dark disabled:opacity-60 text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Navigation className="w-4 h-4" />
                          {isBusy ? "Updating..." : "Order Picked Up"}
                        </button>
                      </>
                    )}

                    {(order.status === "partner_reached" || (order.status === "ready_for_pickup" && isMine)) && (
                      <>
                        {order.status === "ready_for_pickup" && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAction(order.id, () => onMarkReachedRestaurant(order))}
                            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl border border-blue-600/30 bg-blue-50 dark:bg-blue-950/30 hover:bg-blue-100 dark:hover:bg-blue-950/60 disabled:opacity-60 text-blue-700 dark:text-blue-300 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <MapPin className="w-4 h-4" />
                            {isBusy ? "Updating..." : "Reached Kitchen"}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleAction(order.id, () => onAcceptPickup(order))}
                          className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-brand hover:bg-brand-dark disabled:opacity-60 text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Navigation className="w-4 h-4" />
                          {isBusy ? "Updating..." : "Confirm Order Picked Up"}
                        </button>
                      </>
                    )}

                    {order.status === "picked_up" && isMine && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleAction(order.id, () => onStartDelivery(order))}
                          className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1C1C1C] dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-neutral-200 disabled:opacity-60 text-white dark:text-[#111318] text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Bike className="w-4 h-4" />
                          {isBusy ? "Starting..." : "Start Out for Delivery"}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => initiateMarkDelivered(order)}
                          className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#24963F] hover:bg-[#1e7f34] disabled:opacity-60 text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          {isBusy ? "Updating..." : order.deliveryOtp ? "Verify PIN & Deliver" : "Mark Delivered"}
                        </button>
                      </>
                    )}

                    {order.status === "out_for_delivery" && isMine && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => initiateMarkDelivered(order)}
                        className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#24963F] hover:bg-[#1e7f34] disabled:opacity-60 text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        {isBusy ? "Completing..." : order.deliveryOtp ? "Verify PIN & Mark Delivered" : "Mark as Delivered"}
                      </button>
                    )}

                    {order.status === "delivered" && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#24963F]">
                        <PackageCheck className="w-4 h-4" />
                        Delivered
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => setExpandedLogsOrderId(logsOpen ? null : order.id)}
                      className="inline-flex items-center gap-1 min-h-[44px] px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer shrink-0"
                    >
                      <History className="w-3.5 h-3.5" />
                      Logs
                    </button>
                  </div>
                </div>

                {/* 5-Stage Visual Delivery Progress Stepper for Assigned/Active Orders */}
                {(isMine || order.status === "delivered") && order.status !== "cancelled" && (
                  <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800">
                    <div className="grid grid-cols-5 gap-2">
                      {RIDER_PROGRESS_STEPS.map((step, idx) => {
                        const completed = order.status === "delivered" ? true : idx < stepIndex;
                        const current = order.status !== "delivered" && idx === stepIndex;
                        return (
                          <div key={step.key} className="space-y-1.5 min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${
                                  completed
                                    ? "bg-[#24963F] text-white"
                                    : current
                                      ? "bg-brand text-white"
                                      : "bg-neutral-200 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400"
                                }`}
                              >
                                {completed ? <Check className="w-3 h-3" /> : idx + 1}
                              </span>
                              <div
                                className={`h-1 flex-1 rounded-full ${
                                  completed
                                    ? "bg-[#24963F]"
                                    : current
                                      ? "bg-brand/40"
                                      : "bg-neutral-200 dark:bg-neutral-800"
                                }`}
                              />
                            </div>
                            <div className="min-w-0">
                              <div
                                className={`text-[11px] font-bold truncate ${
                                  completed
                                    ? "text-[#24963F]"
                                    : current
                                      ? "text-[#1C1C1C] dark:text-neutral-100"
                                      : "text-neutral-400 dark:text-neutral-500"
                                }`}
                              >
                                {step.label}
                              </div>
                              <div className="text-[10px] text-neutral-500 dark:text-neutral-400 truncate hidden sm:block">
                                {step.sublabel}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Navigation & Contact Bar */}
                {order.status !== "delivered" && order.status !== "cancelled" && (
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={pickupMapUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] hover:border-brand text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100 whitespace-nowrap"
                    >
                      <Navigation className="w-3.5 h-3.5 text-brand" />
                      Navigate to Kitchen
                      <ExternalLink className="w-3 h-3 opacity-60" />
                    </a>
                    <a
                      href={dropMapUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] hover:border-[#24963F] text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100 whitespace-nowrap"
                    >
                      <MapPin className="w-3.5 h-3.5 text-[#24963F]" />
                      Navigate to Customer
                      <ExternalLink className="w-3 h-3 opacity-60" />
                    </a>
                    {order.customerPhone && (
                      <a
                        href={`tel:${order.customerPhone}`}
                        className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] hover:border-blue-500 text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100 tabular-nums whitespace-nowrap"
                      >
                        <Phone className="w-3.5 h-3.5 text-blue-600" />
                        Call {order.customerPhone}
                      </a>
                    )}
                  </div>
                )}

                {/* Drop Address & Package Items */}
                <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="space-y-1">
                    <div className="font-semibold text-neutral-700 dark:text-neutral-200 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-brand" />
                      Drop-off: {order.customerName}
                    </div>
                    <p className="text-neutral-600 dark:text-neutral-400">{order.deliveryAddress}</p>
                    <p className="text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5 tabular-nums">
                      <Phone className="w-3 h-3" />
                      {order.customerPhone}
                      <span aria-hidden="true">·</span>
                      <Clock className="w-3 h-3" />
                      ETA {order.etaMinutes} mins
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <div className="font-semibold text-neutral-700 dark:text-neutral-200">
                      Package Items ({(order.items || []).reduce((acc, i) => acc + Number(i.quantity || 0), 0)})
                    </div>
                    {(order.items || []).map((item, idx) => (
                      <div
                        key={`${order.id}-${idx}`}
                        className="flex items-center gap-2 text-neutral-700 dark:text-neutral-300"
                      >
                        <VegBadge isVeg={item.isVeg} size="sm" />
                        <span className="tabular-nums font-semibold">{item.quantity} ×</span>
                        <span className="truncate">{item.name}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {logsOpen && <AssignmentLogsList orderId={order.id} />}
              </article>
            );
          })}
        </div>
      )}

      {/* 4-Digit Delivery Handoff PIN Modal */}
      {otpOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Verify delivery PIN"
        >
          <form
            onSubmit={handleConfirmOtpDelivery}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-[#24963F]" />
                <h3 className="font-display text-lg font-bold text-[#1C1C1C] dark:text-neutral-100">
                  Enter Customer Delivery PIN
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setOtpOrder(null)}
                aria-label="Close PIN modal"
                className="p-1.5 rounded-lg text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
              Ask <strong>{otpOrder.customerName}</strong> for the 4-digit Delivery Handoff PIN shown on their Live Order Tracker for order{" "}
              <span className="font-mono font-bold">#{otpOrder.id.slice(-6).toUpperCase()}</span>.
            </p>

            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                4-Digit Delivery PIN
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                required
                autoFocus
                value={otpInput}
                onChange={(e) => {
                  setOtpInput(e.target.value.replace(/\D/g, "").slice(0, 4));
                  setOtpError("");
                }}
                placeholder="e.g., 4829"
                className="w-full px-4 py-3 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-center font-mono text-2xl tracking-[0.45em] font-bold text-[#1C1C1C] dark:text-neutral-100 focus:outline-none focus:border-[#24963F]"
              />
            </div>

            {otpError && (
              <p className="text-xs font-semibold text-brand bg-brand/10 px-3 py-2 rounded-lg">
                {otpError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setOtpOrder(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={otpBusy || otpInput.length !== 4}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#24963F] hover:bg-[#1e7f34] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {otpBusy ? "Verifying..." : "Confirm & Mark Delivered"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export { DeliveryPartnerDashboard };
