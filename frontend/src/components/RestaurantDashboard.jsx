import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ClipboardList,
  Edit3,
  IndianRupee,
  LifeBuoy,
  Phone,
  Plus,
  Search,
  Settings,
  Store,
  Trash2,
  Utensils,
  X,
  XCircle
} from "lucide-react";
import { FOOD_IMAGES, IMAGE_GALLERY_OPTIONS } from "../data/seedCatalog";
import { normalizeCustomizationGroups } from "../utils/customizationHelpers";
import { getOrderStatusMeta } from "../utils/orderStatus";
import { DEFAULT_COMMISSION_CONFIG } from "../utils/paymentSplit";
import { extractReadableError, formatCurrency, validateMenuItemInput } from "../utils/validation";
import { AssignmentLogsList } from "./AssignmentLogsDrawer";
import { CustomizationGroupBuilder } from "./CustomizationGroupBuilder";
import { EarningsSettlementTab } from "./EarningsSettlementTab";
import { FoodImage } from "./FoodImage";
import { SupportTicketsPanel } from "./SupportTicketsPanel";
import { VegBadge } from "./VegBadge";

const NAV_ITEMS = [
  { id: "orders", label: "Live Orders", icon: ClipboardList },
  { id: "menu", label: "Menu Manager", icon: Utensils },
  { id: "profile", label: "Kitchen & Hours", icon: Settings },
  { id: "earnings", label: "Earnings & Splits", icon: IndianRupee },
  { id: "support", label: "Support", icon: LifeBuoy }
];

export const RestaurantDashboard = ({
  user,
  restaurants = [],
  menuMap = {},
  orders = [],
  distributions = [],
  transactions = [],
  payoutsLoading = false,
  commissionConfig = DEFAULT_COMMISSION_CONFIG,
  tickets = [],
  onLoadMenuForRestaurant,
  onUpdateRestaurant,
  onCreateMenuItem,
  onUpdateMenuItem,
  onDeleteMenuItem,
  onUpdateOrderStatus
}) => {
  const [activeTab, setActiveTab] = useState("orders");

  // Strict tenant isolation: only restaurants owned by user.uid
  const myRestaurants = useMemo(
    () => restaurants.filter((r) => r.ownerId === user?.uid),
    [restaurants, user?.uid]
  );

  const [selectedRestId, setSelectedRestId] = useState(() => myRestaurants[0]?.id || "");
  useEffect(() => {
    if ((!selectedRestId || !myRestaurants.some((r) => r.id === selectedRestId)) && myRestaurants.length > 0) {
      setSelectedRestId(myRestaurants[0].id);
    }
  }, [myRestaurants, selectedRestId]);

  const activeRestaurant = myRestaurants.find((r) => r.id === selectedRestId) || myRestaurants[0] || null;
  const myRestaurantIds = useMemo(() => new Set(myRestaurants.map((r) => r.id)), [myRestaurants]);

  useEffect(() => {
    if (activeRestaurant?.id && onLoadMenuForRestaurant) {
      onLoadMenuForRestaurant(activeRestaurant.id);
    }
  }, [activeRestaurant?.id, onLoadMenuForRestaurant]);

  const myOrders = useMemo(
    () => orders.filter((o) => o.restaurantOwnerId === user?.uid || myRestaurantIds.has(o.restaurantId)),
    [orders, user?.uid, myRestaurantIds]
  );

  const myMenuItems = activeRestaurant ? menuMap[activeRestaurant.id] || [] : [];

  // Order filters & accept/reject state
  const [orderFilter, setOrderFilter] = useState("active");
  const [busyOrderId, setBusyOrderId] = useState(null);
  const [orderActionError, setOrderActionError] = useState(null);
  const [prepTimeByOrderId, setPrepTimeByOrderId] = useState({});
  const [rejectModalOrder, setRejectModalOrder] = useState(null);
  const [rejectReason, setRejectReason] = useState("");
  const [expandedLogsOrderId, setExpandedLogsOrderId] = useState(null);

  // Menu state
  const [menuSearch, setMenuSearch] = useState("");
  const [menuCatFilter, setMenuCatFilter] = useState("all");
  const [showDishForm, setShowDishForm] = useState(false);
  const [editingDishId, setEditingDishId] = useState(null);
  const [dishName, setDishName] = useState("");
  const [dishCategory, setDishCategory] = useState("Main Course");
  const [dishDesc, setDishDesc] = useState("");
  const [dishPrice, setDishPrice] = useState(199);
  const [dishDiscountPct, setDishDiscountPct] = useState(0);
  const [dishVeg, setDishVeg] = useState(true);
  const [dishBestseller, setDishBestseller] = useState(false);
  const [dishFeatured, setDishFeatured] = useState(false);
  const [dishAvailable, setDishAvailable] = useState(true);
  const [dishImage, setDishImage] = useState(FOOD_IMAGES.paneerTikka);
  const [dishCustomizationGroups, setDishCustomizationGroups] = useState([]);
  const [dishError, setDishError] = useState(null);
  const [savingDish, setSavingDish] = useState(false);

  // Kitchen profile state
  const [profName, setProfName] = useState("");
  const [profDesc, setProfDesc] = useState("");
  const [profAddress, setProfAddress] = useState("");
  const [profPhone, setProfPhone] = useState("");
  const [profEmail, setProfEmail] = useState("");
  const [profHours, setProfHours] = useState("10:00 AM - 11:30 PM");
  const [profPrepTime, setProfPrepTime] = useState(25);
  const [profLogoUrl, setProfLogoUrl] = useState("");
  const [profCoverUrl, setProfCoverUrl] = useState("");
  const [profNotice, setProfNotice] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState(null);

  useEffect(() => {
    if (!activeRestaurant) return;
    setProfName(activeRestaurant.name || "");
    setProfDesc(activeRestaurant.description || "");
    setProfAddress(activeRestaurant.address || `${activeRestaurant.locality}, ${activeRestaurant.city}`);
    setProfPhone(activeRestaurant.phone || "");
    setProfEmail(activeRestaurant.accountEmail || activeRestaurant.email || user?.email || "");
    setProfHours(activeRestaurant.openingHours || "10:00 AM - 11:30 PM");
    setProfPrepTime(activeRestaurant.prepTimeMins ?? activeRestaurant.deliveryTimeMins ?? 25);
    setProfLogoUrl(activeRestaurant.logoUrl || activeRestaurant.imageUrl || "");
    setProfCoverUrl(activeRestaurant.coverImageUrl || activeRestaurant.imageUrl || "");
    setProfNotice(activeRestaurant.holidayNotice || "");
  }, [activeRestaurant?.id]);

  const metrics = useMemo(() => {
    const todayKey = new Date().toDateString();
    let todayOrders = 0;
    let pendingOrders = 0;
    let preparingOrders = 0;
    let readyOrders = 0;
    let completedOrders = 0;
    let totalGross = 0;
    let todayGross = 0;

    for (const o of myOrders) {
      const ms =
        typeof o.createdAt?.toDate === "function"
          ? o.createdAt.toDate().getTime()
          : typeof o.createdAt?.seconds === "number"
            ? o.createdAt.seconds * 1000
            : 0;
      const isToday = ms > 0 && new Date(ms).toDateString() === todayKey;
      if (isToday) todayOrders++;
      if (o.status === "placed") pendingOrders++;
      if (o.status === "confirmed" || o.status === "finding_partner" || o.status === "partner_assigned" || o.status === "partner_reached" || o.status === "preparing") {
        preparingOrders++;
      }
      if (o.status === "ready_for_pickup") readyOrders++;
      if (o.status === "delivered") completedOrders++;
      if (o.status !== "cancelled") {
        const amt = Number(o.totalAmount || 0);
        totalGross += amt;
        if (isToday) todayGross += amt;
      }
    }
    const restTxs = transactions.filter((t) => t.recipientType === "restaurant" && t.settlementStatus !== "voided");
    const netEarnings = restTxs.reduce((s, t) => s + Number(t.netAmount || 0), 0);
    const nonCancelledCount = myOrders.filter((o) => o.status !== "cancelled").length;
    const avgOrderValue = nonCancelledCount > 0 ? totalGross / nonCancelledCount : 0;

    return {
      todayOrders,
      pendingOrders,
      preparingOrders,
      readyOrders,
      completedOrders,
      todayGross,
      netEarnings,
      avgOrderValue
    };
  }, [myOrders, transactions]);

  const filteredOrders = useMemo(() => {
    if (orderFilter === "active") {
      return myOrders.filter((o) => o.status !== "delivered" && o.status !== "cancelled");
    }
    if (orderFilter === "pending") return myOrders.filter((o) => o.status === "placed");
    if (orderFilter === "completed") return myOrders.filter((o) => o.status === "delivered");
    if (orderFilter === "cancelled") return myOrders.filter((o) => o.status === "cancelled");
    return myOrders;
  }, [myOrders, orderFilter]);

  const menuCategories = useMemo(
    () => Array.from(new Set(myMenuItems.map((m) => m.category).filter(Boolean))),
    [myMenuItems]
  );

  const filteredMenu = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    return myMenuItems.filter((item) => {
      if (menuCatFilter !== "all" && item.category !== menuCatFilter) return false;
      if (q && !`${item.name} ${item.category} ${item.description}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [myMenuItems, menuSearch, menuCatFilter]);

  const handleTogglePause = async () => {
    if (!activeRestaurant) return;
    setOrderActionError(null);
    const nextPaused = !Boolean(activeRestaurant.isPaused);
    try {
      await onUpdateRestaurant(activeRestaurant.id, { isPaused: nextPaused });
    } catch (err) {
      setOrderActionError(extractReadableError(err, "Failed to update pause state."));
    }
  };

  const handleToggleOpen = async () => {
    if (!activeRestaurant) return;
    setOrderActionError(null);
    try {
      await onUpdateRestaurant(activeRestaurant.id, { isOpen: !(activeRestaurant.isOpen !== false) });
    } catch (err) {
      setOrderActionError(extractReadableError(err, "Failed to update kitchen status."));
    }
  };

  const handleAcceptOrder = async (order) => {
    const eta = Number(prepTimeByOrderId[order.id] || activeRestaurant?.prepTimeMins || 25);
    setBusyOrderId(order.id);
    setOrderActionError(null);
    try {
      await onUpdateOrderStatus(order, "confirmed", { prepTimeMins: eta, etaMinutes: eta + 12 });
    } catch (err) {
      setOrderActionError(extractReadableError(err, "Failed to accept order."));
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleConfirmReject = async (e) => {
    e.preventDefault();
    if (!rejectModalOrder) return;
    const reason = rejectReason.trim() || "Kitchen temporarily unable to fulfill order.";
    setBusyOrderId(rejectModalOrder.id);
    setOrderActionError(null);
    try {
      await onUpdateOrderStatus(rejectModalOrder, "cancelled", { rejectionReason: reason });
      setRejectModalOrder(null);
      setRejectReason("");
    } catch (err) {
      setOrderActionError(extractReadableError(err, "Failed to reject order."));
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleSaveDish = async (e) => {
    e.preventDefault();
    if (!activeRestaurant) return;
    setDishError(null);
    const err = validateMenuItemInput({
      name: dishName,
      category: dishCategory,
      description: dishDesc,
      price: Number(dishPrice)
    });
    if (err) {
      setDishError(err);
      return;
    }
    setSavingDish(true);
    try {
      const normalizedGroups = normalizeCustomizationGroups(dishCustomizationGroups);
      const payload = {
        name: dishName.trim(),
        category: dishCategory.trim(),
        description: dishDesc.trim(),
        price: Number(dishPrice),
        discountPct: Math.min(80, Math.max(0, Number(dishDiscountPct) || 0)),
        isVeg: dishVeg,
        isBestseller: dishBestseller,
        isFeatured: dishFeatured,
        isAvailable: dishAvailable,
        rating: 4.6,
        imageUrl: dishImage,
        customizationGroups: normalizedGroups
      };
      if (editingDishId) {
        await onUpdateMenuItem(activeRestaurant.id, editingDishId, payload);
      } else {
        await onCreateMenuItem(activeRestaurant.id, payload);
      }
      setShowDishForm(false);
      setEditingDishId(null);
      setDishName("");
      setDishDesc("");
      setDishPrice(199);
      setDishDiscountPct(0);
      setDishCustomizationGroups([]);
    } catch (e2) {
      setDishError(extractReadableError(e2, "Failed to save dish."));
    } finally {
      setSavingDish(false);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!activeRestaurant) return;
    setSavingProfile(true);
    setProfileFeedback(null);
    try {
      await onUpdateRestaurant(activeRestaurant.id, {
        name: profName.trim() || activeRestaurant.name,
        description: profDesc.trim().slice(0, 400),
        address: profAddress.trim().slice(0, 240),
        phone: profPhone.trim().slice(0, 24),
        email: profEmail.trim().slice(0, 150),
        openingHours: profHours.trim().slice(0, 120),
        prepTimeMins: Math.min(120, Math.max(5, Number(profPrepTime) || 25)),
        logoUrl: profLogoUrl.trim().slice(0, 500),
        coverImageUrl: profCoverUrl.trim().slice(0, 500),
        holidayNotice: profNotice.trim().slice(0, 200)
      });
      setProfileFeedback({ type: "success", text: "Kitchen profile & operating hours updated." });
    } catch (err) {
      setProfileFeedback({ type: "error", text: extractReadableError(err, "Failed to update kitchen profile.") });
    } finally {
      setSavingProfile(false);
    }
  };

  if (!activeRestaurant) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <Store className="w-10 h-10 text-brand mx-auto" />
        <h1 className="font-display text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100">
          Restaurant Dashboard
        </h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          No restaurant profile is linked to <span className="font-semibold">{user?.email}</span> yet. Contact Cravix Super Admin to link your kitchen ID.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100">
            {activeRestaurant.name}
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            Restaurant Partner Console · {activeRestaurant.locality}, {activeRestaurant.city} · {user.email}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {myRestaurants.length > 1 && (
            <select
              aria-label="Switch restaurant outlet"
              value={activeRestaurant.id}
              onChange={(e) => setSelectedRestId(e.target.value)}
              className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#17191E] text-xs font-semibold"
            >
              {myRestaurants.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={handleToggleOpen}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer ${
              activeRestaurant.isOpen !== false
                ? "bg-[#24963F] text-white"
                : "bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200"
            }`}
          >
            {activeRestaurant.isOpen !== false ? "Kitchen Open" : "Kitchen Closed"}
          </button>
          <button
            type="button"
            onClick={handleTogglePause}
            className="px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#17191E] text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            {activeRestaurant.isPaused ? "Resume Orders" : "Pause Orders"}
          </button>
        </div>
      </div>

      {/* Single Clean Horizontal Tab Bar */}
      <nav
        aria-label="Restaurant dashboard sections"
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? "bg-[#1C1C1C] dark:bg-neutral-100 text-white dark:text-[#111318]"
                  : "bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:border-neutral-300 dark:hover:border-neutral-700"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
              {item.id === "orders" && metrics.pendingOrders > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
                    active ? "bg-brand text-white" : "bg-brand/10 text-brand"
                  }`}
                >
                  {metrics.pendingOrders}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {orderActionError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-brand/10 border border-brand/30 text-xs font-semibold text-brand flex items-center justify-between gap-3"
        >
          <span>{orderActionError}</span>
          <button
            type="button"
            onClick={() => setOrderActionError(null)}
            className="underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: LIVE ORDERS */}
      {activeTab === "orders" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-neutral-200/70 dark:bg-neutral-800 w-fit">
              {[
                { id: "active", label: "Active Queue" },
                { id: "pending", label: `Pending (${metrics.pendingOrders})` },
                { id: "completed", label: `Completed (${metrics.completedOrders})` },
                { id: "cancelled", label: "Cancelled" },
                { id: "all", label: `All (${myOrders.length})` }
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setOrderFilter(t.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    orderFilter === t.id
                      ? "bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 shadow-sm"
                      : "text-neutral-600 dark:text-neutral-400"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {filteredOrders.length === 0 ? (
              <div className="p-10 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 text-center text-xs text-neutral-500">
                No orders in this filter right now.
              </div>
            ) : (
              <div className="space-y-4">
                {filteredOrders.map((order) => {
                  const statusMeta = getOrderStatusMeta(order.status);
                  const isBusy = busyOrderId === order.id;
                  const prepMinutes = prepTimeByOrderId[order.id] ?? order.prepTimeMins ?? activeRestaurant.prepTimeMins ?? 25;
                  const logsOpen = expandedLogsOrderId === order.id;

                  return (
                    <article
                      key={order.id}
                      className="p-5 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-4"
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                            <span className="font-mono font-bold text-[#1C1C1C] dark:text-neutral-100">
                              #{order.id.slice(-6).toUpperCase()}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className={`font-bold ${statusMeta.colorClass}`}>{statusMeta.label}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums font-semibold">{formatCurrency(order.totalAmount)}</span>
                            {order.deliveryOtp && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono font-bold text-[#24963F]">
                                  Handoff OTP: {order.deliveryOtp}
                                </span>
                              </>
                            )}
                          </div>
                          <div className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
                            {order.customerName} · {order.deliveryAddress}
                          </div>
                          {order.riderName ? (
                            <div className="text-xs text-neutral-600 dark:text-neutral-400 flex flex-wrap items-center gap-2">
                              <span>Rider: <strong>{order.riderName}</strong></span>
                              {order.riderPhone && (
                                <a href={`tel:${order.riderPhone}`} className="inline-flex items-center gap-1 text-[#24963F] font-semibold">
                                  <Phone className="w-3 h-3" /> {order.riderPhone}
                                </a>
                              )}
                            </div>
                          ) : ["confirmed", "finding_partner", "preparing", "ready_for_pickup"].includes(order.status) ? (
                            <div className="text-xs font-semibold text-sky-600 dark:text-sky-400">
                              {order.assignmentStatus === "no_partner_available"
                                ? "No online rider nearby — Admin alerted (retry dispatch or wait for rider claim)"
                                : order.pendingOfferRiderName
                                  ? `Dispatch: Offering pickup to ${order.pendingOfferRiderName}...`
                                  : "Dispatch: Scanning for nearest delivery partner..."}
                            </div>
                          ) : null}
                          {order.rejectionReason && (
                            <div className="text-xs text-brand font-semibold">
                              Rejection reason: {order.rejectionReason}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {order.status === "placed" && (
                            <>
                              <select
                                aria-label="Prep time ETA"
                                value={prepMinutes}
                                onChange={(e) =>
                                  setPrepTimeByOrderId((prev) => ({ ...prev, [order.id]: Number(e.target.value) }))
                                }
                                className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-xs font-semibold tabular-nums"
                              >
                                {[15, 20, 25, 35, 45].map((m) => (
                                  <option key={m} value={m}>Prep: {m} mins</option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleAcceptOrder(order)}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#24963F] hover:bg-[#1e7f34] disabled:opacity-50 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {isBusy ? "Accepting..." : "Accept & Dispatch Rider"}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => { setRejectModalOrder(order); setRejectReason(""); }}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-brand/40 text-brand hover:bg-brand hover:text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                Reject
                              </button>
                            </>
                          )}

                          {["confirmed", "finding_partner", "partner_assigned", "partner_reached"].includes(order.status) && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                setBusyOrderId(order.id);
                                setOrderActionError(null);
                                try {
                                  await onUpdateOrderStatus(order, "preparing");
                                } catch (err) {
                                  setOrderActionError(extractReadableError(err, "Failed to start preparing order."));
                                } finally {
                                  setBusyOrderId(null);
                                }
                              }}
                              className="px-4 py-2 rounded-xl bg-[#1C1C1C] dark:bg-neutral-100 text-white dark:text-[#111318] text-xs font-bold whitespace-nowrap cursor-pointer"
                            >
                              {isBusy ? "Updating..." : "Start Preparing"}
                            </button>
                          )}

                          {["confirmed", "finding_partner", "preparing"].includes(order.status) && !order.riderUid && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                setBusyOrderId(order.id);
                                setOrderActionError(null);
                                try {
                                  await onUpdateOrderStatus(order, "finding_partner");
                                } catch (err) {
                                  setOrderActionError(extractReadableError(err, "Failed to retry dispatch."));
                                } finally {
                                  setBusyOrderId(null);
                                }
                              }}
                              className="px-3.5 py-2 rounded-xl border border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50 text-xs font-bold whitespace-nowrap cursor-pointer"
                            >
                              {isBusy ? "Dispatching..." : "Retry Dispatch"}
                            </button>
                          )}

                          {order.status === "preparing" && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                setBusyOrderId(order.id);
                                setOrderActionError(null);
                                try {
                                  await onUpdateOrderStatus(order, "ready_for_pickup");
                                } catch (err) {
                                  setOrderActionError(extractReadableError(err, "Failed to mark order ready."));
                                } finally {
                                  setBusyOrderId(null);
                                }
                              }}
                              className="px-4 py-2 rounded-xl bg-[#24963F] text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                            >
                              {isBusy ? "Updating..." : "Mark Ready for Pickup"}
                            </button>
                          )}

                          {(order.status === "confirmed" || ((order.status === "finding_partner" || order.status === "preparing") && !order.riderUid)) && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => { setRejectModalOrder(order); setRejectReason(""); }}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-brand/40 text-brand hover:bg-brand hover:text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Cancel
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setExpandedLogsOrderId(logsOpen ? null : order.id)}
                            className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-semibold cursor-pointer"
                          >
                            Logs
                          </button>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 space-y-1.5 text-xs">
                        {(order.items || []).map((item, idx) => (
                          <div key={`${order.id}-${idx}`} className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <VegBadge isVeg={item.isVeg} size="sm" />
                              <span className="font-semibold tabular-nums">{item.quantity} ×</span>
                              <span className="truncate">{item.name}</span>
                              {item.customizationSummary && (
                                <span className="text-neutral-500 truncate">({item.customizationSummary})</span>
                              )}
                            </div>
                            <span className="tabular-nums font-semibold shrink-0">{formatCurrency(item.price * item.quantity)}</span>
                          </div>
                        ))}
                      </div>

                      {logsOpen && <AssignmentLogsList orderId={order.id} />}
                    </article>
                  );
                })}
              </div>
            )}

            {/* Reject Reason Modal */}
            {rejectModalOrder && (
              <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
                <form
                  onSubmit={handleConfirmReject}
                  className="w-full max-w-md p-6 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-lg font-bold">
                      Reject Order #{rejectModalOrder.id.slice(-6).toUpperCase()}
                    </h3>
                    <button type="button" onClick={() => setRejectModalOrder(null)} className="p-1 cursor-pointer">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Provide a reason so the customer is notified immediately.
                  </p>
                  <textarea
                    required
                    rows={3}
                    maxLength={240}
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="e.g., Key ingredient sold out / Kitchen closing early"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm resize-none"
                  />
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setRejectModalOrder(null)} className="px-4 py-2 rounded-xl border border-neutral-200 text-xs font-semibold cursor-pointer">
                      Cancel
                    </button>
                    <button type="submit" className="px-4 py-2 rounded-xl bg-brand text-white text-xs font-bold cursor-pointer">
                      Confirm Rejection
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: MENU MANAGER */}
        {activeTab === "menu" && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 flex-1">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={menuSearch}
                    onChange={(e) => setMenuSearch(e.target.value)}
                    placeholder="Search dishes..."
                    className="w-full pl-10 pr-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#17191E] text-xs"
                  />
                </div>
                <select
                  value={menuCatFilter}
                  onChange={(e) => setMenuCatFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#17191E] text-xs font-semibold"
                >
                  <option value="all">All Categories ({myMenuItems.length})</option>
                  {menuCategories.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => {
                  setEditingDishId(null);
                  setDishName("");
                  setDishCategory("Main Course");
                  setDishDesc("");
                  setDishPrice(199);
                  setDishDiscountPct(0);
                  setDishVeg(true);
                  setDishBestseller(false);
                  setDishFeatured(false);
                  setDishAvailable(true);
                  setDishCustomizationGroups([]);
                  setShowDishForm((s) => !s);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand hover:bg-brand-dark text-white text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {showDishForm && !editingDishId ? "Close Form" : "Add Menu Item"}
              </button>
            </div>

            {showDishForm && (
              <form
                onSubmit={handleSaveDish}
                className="p-5 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-4"
              >
                <h3 className="font-display text-base font-bold">
                  {editingDishId ? "Edit Dish" : "Add New Dish"}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <input
                    type="text"
                    required
                    value={dishName}
                    onChange={(e) => setDishName(e.target.value)}
                    placeholder="Dish Name"
                    className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm"
                  />
                  <input
                    type="text"
                    required
                    value={dishCategory}
                    onChange={(e) => setDishCategory(e.target.value)}
                    placeholder="Category"
                    className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm"
                  />
                  <input
                    type="number"
                    required
                    min={1}
                    max={50000}
                    value={dishPrice}
                    onChange={(e) => setDishPrice(e.target.value)}
                    placeholder="Price (₹)"
                    className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm tabular-nums"
                  />
                  <input
                    type="number"
                    min={0}
                    max={80}
                    value={dishDiscountPct}
                    onChange={(e) => setDishDiscountPct(e.target.value)}
                    placeholder="Discount %"
                    className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm tabular-nums"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <input
                    type="text"
                    value={dishDesc}
                    onChange={(e) => setDishDesc(e.target.value)}
                    placeholder="Short dish description"
                    className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm"
                  />
                  <select
                    value={dishImage}
                    onChange={(e) => setDishImage(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm"
                  >
                    {IMAGE_GALLERY_OPTIONS.map((opt) => (
                      <option key={opt.url} value={opt.url}>{opt.label}</option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-wrap items-center gap-6 text-xs font-semibold">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={dishVeg} onChange={(e) => setDishVeg(e.target.checked)} className="accent-[#24963F]" />
                    Vegetarian
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={dishBestseller} onChange={(e) => setDishBestseller(e.target.checked)} className="accent-brand" />
                    Bestseller
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={dishFeatured} onChange={(e) => setDishFeatured(e.target.checked)} className="accent-brand" />
                    Featured Dish
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={dishAvailable} onChange={(e) => setDishAvailable(e.target.checked)} className="accent-[#24963F]" />
                    In Stock
                  </label>
                </div>
                <CustomizationGroupBuilder
                  groups={dishCustomizationGroups}
                  dishContext={{ name: dishName, category: dishCategory, isVeg: dishVeg }}
                  onChange={setDishCustomizationGroups}
                />
                {dishError && <p className="text-xs font-semibold text-brand">{dishError}</p>}
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setShowDishForm(false)} className="px-4 py-2 rounded-xl border border-neutral-200 text-xs font-semibold cursor-pointer">
                    Cancel
                  </button>
                  <button type="submit" disabled={savingDish} className="px-5 py-2 rounded-xl bg-brand text-white text-xs font-bold cursor-pointer">
                    {savingDish ? "Saving..." : editingDishId ? "Update Dish" : "Publish Dish"}
                  </button>
                </div>
              </form>
            )}

            <div className="rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 divide-y divide-neutral-100 dark:divide-neutral-800">
              {filteredMenu.length === 0 ? (
                <div className="p-10 text-center text-xs text-neutral-500">
                  No menu dishes found. Add your first dish above.
                </div>
              ) : (
                filteredMenu.map((item) => (
                  <div key={item.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <FoodImage src={item.imageUrl} alt={item.name} className="w-16 h-12 rounded-xl object-cover shrink-0" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <VegBadge isVeg={item.isVeg} size="sm" />
                          <span className="font-bold text-sm truncate">{item.name}</span>
                          {item.isFeatured && <span className="text-[11px] font-bold text-brand">· Featured</span>}
                        </div>
                        <div className="text-xs text-neutral-500 tabular-nums mt-0.5">
                          {item.category} · {formatCurrency(item.price)}
                          {item.discountPct > 0 ? ` · ${item.discountPct}% OFF` : ""}
                          {Array.isArray(item.customizationGroups) && item.customizationGroups.length > 0
                            ? ` · ${item.customizationGroups.length} option group(s)`
                            : ""}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          setOrderActionError(null);
                          try {
                            await onUpdateMenuItem(activeRestaurant.id, item.id, { isAvailable: !item.isAvailable });
                          } catch (err) {
                            setOrderActionError(err instanceof Error ? err.message : "Failed to update availability.");
                          }
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                          item.isAvailable ? "bg-[#24963F]/10 text-[#24963F]" : "bg-neutral-100 dark:bg-neutral-800 text-neutral-500"
                        }`}
                      >
                        {item.isAvailable ? "Available" : "Sold Out"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingDishId(item.id);
                          setDishName(item.name);
                          setDishCategory(item.category);
                          setDishDesc(item.description || "");
                          setDishPrice(item.price);
                          setDishDiscountPct(item.discountPct || 0);
                          setDishVeg(item.isVeg);
                          setDishBestseller(item.isBestseller);
                          setDishFeatured(Boolean(item.isFeatured));
                          setDishAvailable(item.isAvailable);
                          setDishImage(item.imageUrl);
                          setDishCustomizationGroups(Array.isArray(item.customizationGroups) ? item.customizationGroups : []);
                          setShowDishForm(true);
                        }}
                        className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setOrderActionError(null);
                          try {
                            await onDeleteMenuItem(activeRestaurant.id, item.id);
                          } catch (err) {
                            setOrderActionError(err instanceof Error ? err.message : "Failed to delete dish.");
                          }
                        }}
                        className="p-2 rounded-lg text-neutral-400 hover:text-brand cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* TAB 4: KITCHEN PROFILE & HOURS */}
        {activeTab === "profile" && (
          <form
            onSubmit={handleSaveProfile}
            className="p-6 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-5 max-w-3xl"
          >
            <div>
              <h2 className="font-display text-lg font-bold">Kitchen Profile &amp; Operating Hours</h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Keep your kitchen contact info, prep times, branding images, and holiday schedule accurate.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1">Restaurant Display Name</label>
                <input type="text" required value={profName} onChange={(e) => setProfName(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Contact Phone</label>
                <input type="text" value={profPhone} onChange={(e) => setProfPhone(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Business Email</label>
                <input type="email" value={profEmail} onChange={(e) => setProfEmail(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Default Prep Time (mins)</label>
                <input type="number" min={5} max={120} value={profPrepTime} onChange={(e) => setProfPrepTime(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm tabular-nums" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Opening Hours</label>
                <input type="text" value={profHours} onChange={(e) => setProfHours(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Street Address</label>
                <input type="text" value={profAddress} onChange={(e) => setProfAddress(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Logo Image URL</label>
                <input type="text" value={profLogoUrl} onChange={(e) => setProfLogoUrl(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Cover Banner URL</label>
                <input type="text" value={profCoverUrl} onChange={(e) => setProfCoverUrl(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Kitchen Bio / Description</label>
              <textarea rows={2} maxLength={400} value={profDesc} onChange={(e) => setProfDesc(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm resize-none" />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Holiday / Busy Kitchen Notice (optional)</label>
              <input type="text" maxLength={200} value={profNotice} onChange={(e) => setProfNotice(e.target.value)} placeholder="e.g., Closed Sunday morning for maintenance" className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm" />
            </div>

            {profileFeedback && (
              <p className={`text-xs font-semibold ${profileFeedback.type === "error" ? "text-brand" : "text-[#24963F]"}`}>
                {profileFeedback.text}
              </p>
            )}

            <div className="flex justify-end">
              <button type="submit" disabled={savingProfile} className="px-5 py-2.5 rounded-xl bg-brand hover:bg-brand-dark text-white text-xs font-bold cursor-pointer">
                {savingProfile ? "Saving Profile..." : "Save Kitchen Profile"}
              </button>
            </div>
          </form>
        )}

        {/* TAB 4: EARNINGS */}
        {activeTab === "earnings" && (
          <EarningsSettlementTab
            mode="restaurant"
            user={user}
            distributions={distributions}
            transactions={transactions}
            orders={myOrders}
            commissionConfig={commissionConfig}
            loading={payoutsLoading}
          />
        )}

        {/* TAB 5: SUPPORT */}
        {activeTab === "support" && (
          <SupportTicketsPanel
            user={user}
            userProfile={{ displayName: activeRestaurant?.name || user?.displayName || "Kitchen Partner", email: user?.email || "" }}
            accountRole="restaurant"
            isAdmin={false}
            tickets={tickets}
            orders={myOrders}
            linkedRestaurantId={activeRestaurant?.id || ""}
          />
        )}
    </div>
  );
};
