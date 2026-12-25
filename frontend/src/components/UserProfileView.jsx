import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { collection, doc, getDocs, query, serverTimestamp, updateDoc, where } from "../utils/mongoDbClient";
import {
  AlertCircle,
  ArrowRight,
  Bike,
  CalendarClock,
  CheckCircle2,
  Clock,
  KeyRound,
  LogOut,
  MapPin,
  MessageSquareText,
  PackageCheck,
  Pencil,
  RefreshCw,
  RotateCcw,
  ShoppingBag,
  Star,
  User as UserIcon,
  XCircle
} from "lucide-react";
import { FOOD_IMAGES } from "../data/seedCatalog";
import { OperationType, db, handleFirestoreError, isAbortError, updatePassword } from "../firebase";
import { getOrderStatusMeta } from "../utils/orderStatus";
import { formatCurrency } from "../utils/validation";
import { FoodImage } from "./FoodImage";
import { SupportTicketsPanel } from "./SupportTicketsPanel";
import { VegBadge } from "./VegBadge";
const ROLE_LABELS = {
  customer: "Customer Account",
  restaurant: "Restaurant Partner Account",
  delivery_partner: "Delivery Partner Account",
  admin: "Platform Admin (Single Admin)"
};
const RATING_LABELS = {
  1: "Poor",
  2: "Fair",
  3: "Good",
  4: "Very Good",
  5: "Loved it"
};
function getOrderTimestampMs(createdAt) {
  if (!createdAt) return 0;
  if (typeof createdAt === "object" && createdAt !== null && "toDate" in createdAt && typeof createdAt.toDate === "function") {
    return createdAt.toDate().getTime();
  }
  if (typeof createdAt === "object" && createdAt !== null && "seconds" in createdAt) {
    return Number(createdAt.seconds) * 1e3;
  }
  if (createdAt instanceof Date) {
    return createdAt.getTime();
  }
  return 0;
}
function formatOrderDate(createdAt) {
  const ms = getOrderTimestampMs(createdAt);
  if (!ms) return "Delivered recently";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit"
  }).format(new Date(ms));
}
function getUserInitials(name, email) {
  const source = (name || email || "Z").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}
const UserProfileView = ({
  user,
  userProfile,
  accountRole,
  isAdmin,
  partnerApprovalStatus = "not_required",
  location,
  orders,
  ordersLoading,
  addressesCount,
  restaurants,
  tickets = [],
  onSignIn,
  onSignOut,
  onNavigate,
  onTrackOrder,
  onReorder,
  onRateOrder
}) => {
  const [avatarError, setAvatarError] = useState(false);
  const [reorderingId, setReorderingId] = useState(null);
  const [historyFilter, setHistoryFilter] = useState("all");
  const [fetchedOrders, setFetchedOrders] = useState([]);
  const [fetchingOrders, setFetchingOrders] = useState(false);
  const [fetchError, setFetchError] = useState(null);
  const [editingOrderId, setEditingOrderId] = useState(null);
  const [draftRating, setDraftRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [draftReview, setDraftReview] = useState("");
  const [ratingError, setRatingError] = useState(null);
  const [savingReviewId, setSavingReviewId] = useState(null);
  const [newPwd, setNewPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdFeedback, setPwdFeedback] = useState(null);
  const hasPasswordProvider = useMemo(
    () => Boolean(user?.providerData?.some((p) => p?.providerId === "password")),
    [user]
  );
  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPwdFeedback(null);
    if (!user?.uid) {
      setPwdFeedback({ type: "error", text: "Please sign in again to change your password." });
      return;
    }
    if (newPwd.length < 8) {
      setPwdFeedback({ type: "error", text: "Password must be at least 8 characters." });
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdFeedback({ type: "error", text: "Passwords do not match." });
      return;
    }
    setPwdBusy(true);
    try {
      await updatePassword(user, newPwd);
      await updateDoc(doc(db, "users", user.uid), {
        mustChangePassword: false,
        passwordUpdatedAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      }).catch(() => {});
      setNewPwd("");
      setConfirmPwd("");
      setPwdFeedback({ type: "success", text: "Password updated successfully." });
    } catch (err) {
      const code = typeof err === "object" && err && "code" in err ? String(err.code || "") : "";
      if (code.includes("requires-recent-login")) {
        setPwdFeedback({
          type: "error",
          text: "For security, please sign out and sign back in before setting a new password."
        });
      } else {
        setPwdFeedback({
          type: "error",
          text: err instanceof Error ? err.message : "Failed to update password. Please re-login and try again."
        });
      }
    } finally {
      setPwdBusy(false);
    }
  };

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchMyOrders = useCallback(async () => {
    if (!user?.uid) {
      setFetchedOrders([]);
      setFetchError(null);
      return;
    }
    setFetchingOrders(true);
    setFetchError(null);
    const ordersPath = "orders";
    try {
      const ordersQuery = query(
        collection(db, ordersPath),
        where("userId", "==", user.uid)
      );
      const snap = await getDocs(ordersQuery);
      if (!mountedRef.current) return;
      const list = snap.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data()
      }));
      setFetchedOrders(list);
    } catch (err) {
      if (!mountedRef.current || isAbortError(err)) return;
      try {
        handleFirestoreError(err, OperationType.LIST, ordersPath);
      } catch {
        if (!mountedRef.current) return;
        setFetchError(
          err instanceof Error && err.message
            ? err.message
            : "Unable to fetch your orders from Firestore."
        );
      }
    } finally {
      if (mountedRef.current) {
        setFetchingOrders(false);
      }
    }
  }, [user?.uid]);

  useEffect(() => {
    fetchMyOrders();
  }, [fetchMyOrders]);

  const userOrdersSorted = useMemo(() => {
    if (!user) return [];
    const mergedMap = new Map();
    for (const order of fetchedOrders) {
      if (order.userId === user.uid) {
        mergedMap.set(order.id, order);
      }
    }
    for (const order of orders) {
      if (order.userId === user.uid) {
        const existing = mergedMap.get(order.id);
        if (!existing || getOrderTimestampMs(order.updatedAt) >= getOrderTimestampMs(existing.updatedAt)) {
          mergedMap.set(order.id, order);
        }
      }
    }
    return Array.from(mergedMap.values()).sort(
      (a, b) => getOrderTimestampMs(b.createdAt || b.updatedAt) - getOrderTimestampMs(a.createdAt || a.updatedAt)
    );
  }, [fetchedOrders, orders, user]);

  const deliveredOrders = useMemo(
    () => userOrdersSorted.filter((o) => o.status === "delivered"),
    [userOrdersSorted]
  );
  const activeOrders = useMemo(
    () => userOrdersSorted.filter(
      (o) => o.status !== "delivered" && o.status !== "cancelled"
    ),
    [userOrdersSorted]
  );
  const cancelledOrders = useMemo(
    () => userOrdersSorted.filter((o) => o.status === "cancelled"),
    [userOrdersSorted]
  );
  const displayedOrders = useMemo(() => {
    if (historyFilter === "active") return activeOrders;
    if (historyFilter === "cancelled") return cancelledOrders;
    if (historyFilter === "delivered") return deliveredOrders;
    return userOrdersSorted;
  }, [historyFilter, activeOrders, cancelledOrders, deliveredOrders, userOrdersSorted]);
  const activeUserOrdersCount = activeOrders.length;
  const totalDeliveredSpend = useMemo(() => {
    return deliveredOrders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);
  }, [deliveredOrders]);
  const restaurantImageLookup = useMemo(() => {
    const map = /* @__PURE__ */ new Map();
    for (const r of restaurants) {
      map.set(r.id, r.imageUrl);
    }
    return map;
  }, [restaurants]);
  if (!user) {
    return <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-brand/10 flex items-center justify-center">
          <UserIcon className="w-7 h-7 text-brand" />
        </div>
        <h1 className="font-display text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100">
          Sign in to view your profile &amp; order history
        </h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400 max-w-md mx-auto">
          Access your saved delivery locality, past delivered meals, ratings, and one-tap re-ordering from your favorite kitchens.
        </p>
        <button
      type="button"
      onClick={onSignIn}
      className="px-5 py-2.5 rounded-xl bg-brand hover:bg-brand-dark text-white text-sm font-bold cursor-pointer"
    >
          Login / Register
        </button>
      </div>;
  }
  const handleReorderClick = async (order) => {
    setReorderingId(order.id);
    try {
      await onReorder(order);
    } finally {
      setReorderingId((curr) => curr === order.id ? null : curr);
    }
  };
  const openReviewEditor = (order, initialStar) => {
    setEditingOrderId(order.id);
    setDraftRating(initialStar ?? order.rating ?? 0);
    setHoverRating(0);
    setDraftReview(order.review || "");
    setRatingError(null);
  };
  const closeReviewEditor = () => {
    setEditingOrderId(null);
    setDraftRating(0);
    setHoverRating(0);
    setDraftReview("");
    setRatingError(null);
  };
  const handleSaveReview = async (e, orderId) => {
    e.preventDefault();
    if (draftRating < 1 || draftRating > 5) {
      setRatingError("Please select a rating from 1 to 5 stars.");
      return;
    }
    setRatingError(null);
    setSavingReviewId(orderId);
    try {
      await onRateOrder(orderId, draftRating, draftReview.trim());
      closeReviewEditor();
    } catch (err) {
      setRatingError(err instanceof Error ? err.message : "Unable to save review.");
    } finally {
      setSavingReviewId((curr) => curr === orderId ? null : curr);
    }
  };
  return <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {
    /* Profile Summary Card */
  }
      <section className="p-6 sm:p-7 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-center gap-4 min-w-0">
            {user.photoURL && !avatarError ? <img
    src={user.photoURL}
    alt={user.displayName || "Account avatar"}
    referrerPolicy="no-referrer"
    onError={() => setAvatarError(true)}
    className="w-16 h-16 rounded-2xl object-cover border border-neutral-200 dark:border-neutral-700 shrink-0"
  /> : <div className="w-16 h-16 rounded-2xl bg-brand/10 text-brand flex items-center justify-center font-display text-xl font-bold shrink-0">
                {getUserInitials(user.displayName, user.email)}
              </div>}

            <div className="min-w-0 space-y-1">
              <h1 className="font-display text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100 truncate">
                {user.displayName || "Cravix Member"}
              </h1>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-600 dark:text-neutral-400">
                {user.email && <span className="truncate">{user.email}</span>}
                {user.email && <span aria-hidden="true">·</span>}
                <span>{isAdmin ? ROLE_LABELS.admin : ROLE_LABELS[accountRole]}</span>
                {!isAdmin && (accountRole === "restaurant" || accountRole === "delivery_partner") && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-semibold ${
                        partnerApprovalStatus === "approved"
                          ? "text-[#24963F]"
                          : partnerApprovalStatus === "rejected"
                            ? "text-brand"
                            : "text-amber-700 dark:text-amber-400"
                      }`}
                    >
                      {partnerApprovalStatus === "approved"
                        ? "Admin Approved"
                        : partnerApprovalStatus === "rejected"
                          ? "Rejected by Admin"
                          : "Pending Admin Approval"}
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-[#1C1C1C] dark:text-neutral-200 font-medium">
                  <MapPin className="w-3.5 h-3.5 text-brand" />
                  {location.locality}, {location.city}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {!(isAdmin || accountRole === "admin") && (
              <button
                type="button"
                onClick={() => onNavigate("addresses")}
                className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1F2229] hover:bg-neutral-50 dark:hover:bg-neutral-800 text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100 whitespace-nowrap cursor-pointer"
              >
                Manage Saved Places
              </button>
            )}
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100 whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        {!isAdmin && (accountRole === "restaurant" || accountRole === "delivery_partner") && partnerApprovalStatus !== "approved" && (
          <div
            className={`p-3.5 rounded-xl border text-xs ${
              partnerApprovalStatus === "rejected"
                ? "bg-brand/8 border-brand/25 text-brand"
                : "bg-amber-50 dark:bg-amber-950/35 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200"
            }`}
          >
            <span className="font-bold">
              {partnerApprovalStatus === "rejected" ? "Partner application rejected by Admin." : "Partner approval pending."}
            </span>{" "}
            {partnerApprovalStatus === "rejected" && userProfile?.partnerApprovalNote
              ? `Note: ${userProfile.partnerApprovalNote}`
              : "Only Cravix Admin can approve or reject restaurant and delivery partner accounts."}
          </div>
        )}

        <div className={`pt-5 border-t border-neutral-100 dark:border-neutral-800 grid grid-cols-2 ${isAdmin || accountRole === "admin" ? "sm:grid-cols-3" : "sm:grid-cols-4"} gap-4`}>
          <button
            type="button"
            onClick={() => setHistoryFilter("delivered")}
            className="text-left space-y-0.5 hover:opacity-80 transition-opacity cursor-pointer"
          >
            <div className="text-xs text-neutral-500 dark:text-neutral-400">Delivered Orders</div>
            <div className="text-xl font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
              {deliveredOrders.length}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setHistoryFilter("active")}
            className="text-left space-y-0.5 hover:opacity-80 transition-opacity cursor-pointer"
          >
            <div className="text-xs text-neutral-500 dark:text-neutral-400">Active Orders</div>
            <div className="text-xl font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
              {activeUserOrdersCount}
            </div>
          </button>
          {!(isAdmin || accountRole === "admin") && (
            <div className="space-y-0.5">
              <div className="text-xs text-neutral-500 dark:text-neutral-400">Saved Places</div>
              <div className="text-xl font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
                {addressesCount}
              </div>
            </div>
          )}
          <div className="space-y-0.5">
            <div className="text-xs text-neutral-500 dark:text-neutral-400">Delivered Spend</div>
            <div className="text-xl font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
              {formatCurrency(totalDeliveredSpend)}
            </div>
          </div>
        </div>
      </section>

      {
    /* My Orders Section */
  }
      <section className="space-y-4" aria-labelledby="my-orders-heading">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2
    id="my-orders-heading"
    className="font-display text-xl sm:text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100"
  >
              My Orders
            </h2>
            <p className="text-sm text-neutral-600 dark:text-neutral-400">
              Past and active order summaries fetched from Firestore — inspect statuses, dish lists, ratings, or re-order
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto">
            {
    /* Interactive Status Filter Tabs */
  }
            <div
      role="tablist"
      aria-label="Order status filter"
      className="inline-flex items-center gap-1 p-1 bg-neutral-100 dark:bg-[#17191E] border border-neutral-200/80 dark:border-neutral-800 rounded-xl overflow-x-auto max-w-full"
    >
              {[
      { id: "all", label: "All", count: userOrdersSorted.length },
      { id: "delivered", label: "Delivered", count: deliveredOrders.length },
      { id: "active", label: "Active", count: activeOrders.length },
      { id: "cancelled", label: "Cancelled", count: cancelledOrders.length }
    ].map((tab) => {
      const selected = historyFilter === tab.id;
      return <button
        key={tab.id}
        type="button"
        role="tab"
        aria-selected={selected}
        onClick={() => setHistoryFilter(tab.id)}
        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${selected ? "bg-white dark:bg-[#252830] text-[#1C1C1C] dark:text-neutral-100 shadow-sm" : "text-neutral-600 dark:text-neutral-400 hover:text-[#1C1C1C] dark:hover:text-neutral-100"}`}
      >
                    {tab.label} ({tab.count})
                  </button>;
    })}
            </div>

            <button
      type="button"
      onClick={fetchMyOrders}
      disabled={fetchingOrders}
      aria-label="Refresh orders from Firestore"
      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1F2229] hover:bg-neutral-50 dark:hover:bg-neutral-800 disabled:opacity-60 text-xs font-semibold text-neutral-700 dark:text-neutral-200 whitespace-nowrap shrink-0 cursor-pointer"
    >
              <RefreshCw className={`w-3.5 h-3.5 ${fetchingOrders ? "animate-spin" : ""}`} />
              <span>{fetchingOrders ? "Refreshing..." : "Refresh"}</span>
            </button>
          </div>
        </div>

        {fetchError && <div
      role="alert"
      className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
            <div className="flex items-start gap-2.5 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{fetchError}</span>
            </div>
            <button
      type="button"
      onClick={fetchMyOrders}
      className="px-3.5 py-1.5 rounded-lg bg-brand hover:bg-brand-dark text-white text-xs font-semibold whitespace-nowrap self-start sm:self-auto cursor-pointer"
    >
              Retry Fetch
            </button>
          </div>}

        {(ordersLoading || fetchingOrders) && userOrdersSorted.length === 0 ? <div className="space-y-4">
            {[1, 2].map((n) => <div
    key={n}
    className="p-6 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 animate-pulse space-y-4"
  >
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-14 h-14 rounded-xl bg-neutral-200 dark:bg-neutral-800" />
                    <div className="space-y-2">
                      <div className="h-4 w-44 rounded bg-neutral-200 dark:bg-neutral-800" />
                      <div className="h-3 w-28 rounded bg-neutral-100 dark:bg-neutral-800/70" />
                    </div>
                  </div>
                  <div className="h-4 w-24 rounded bg-neutral-100 dark:bg-neutral-800/70" />
                </div>
                <div className="h-10 rounded-xl bg-neutral-100 dark:bg-neutral-800/70" />
              </div>)}
          </div> : displayedOrders.length === 0 ? <div className="p-10 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center">
              {historyFilter === "cancelled" ? <XCircle className="w-6 h-6 text-neutral-500 dark:text-neutral-400" /> : historyFilter === "active" ? <Bike className="w-6 h-6 text-neutral-500 dark:text-neutral-400" /> : <PackageCheck className="w-6 h-6 text-neutral-500 dark:text-neutral-400" />}
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-[#1C1C1C] dark:text-neutral-100">
                {historyFilter === "all" ? "No orders placed yet" : historyFilter === "active" ? "No active orders right now" : historyFilter === "cancelled" ? "No cancelled orders" : "No past delivered orders yet"}
              </h3>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 max-w-md mx-auto">
                {historyFilter === "all" ? "Your past and active Cravix orders will appear here with live statuses, full item breakdowns, and one-tap re-ordering." : historyFilter === "active" ? "Orders currently being prepared or out for delivery will appear here with live ETA and tracking." : historyFilter === "cancelled" ? "You do not have any cancelled orders. Cancelled orders appear here if an order is stopped before kitchen prep." : "Once an order is marked delivered, it moves here so you can rate your meal, leave a review, and re-order in one tap."}
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-3 pt-1">
              <button
    type="button"
    onClick={() => onNavigate("discover")}
    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand hover:bg-brand-dark text-white text-xs font-bold cursor-pointer"
  >
                <ShoppingBag className="w-4 h-4" />
                Browse Restaurants
              </button>
              {historyFilter !== "all" && userOrdersSorted.length > 0 && <button
    type="button"
    onClick={() => setHistoryFilter("all")}
    className="px-5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1F2229] hover:bg-neutral-50 dark:hover:bg-neutral-800 text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100 cursor-pointer"
  >
                  View All Orders ({userOrdersSorted.length})
                </button>}
              {historyFilter !== "delivered" && deliveredOrders.length > 0 && <button
    type="button"
    onClick={() => setHistoryFilter("delivered")}
    className="px-5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1F2229] hover:bg-neutral-50 dark:hover:bg-neutral-800 text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100 cursor-pointer"
  >
                  View Delivered ({deliveredOrders.length})
                </button>}
              {historyFilter !== "active" && activeUserOrdersCount > 0 && <button
    type="button"
    onClick={() => setHistoryFilter("active")}
    className="px-5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1F2229] hover:bg-neutral-50 dark:hover:bg-neutral-800 text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100 cursor-pointer"
  >
                  View Active Orders ({activeUserOrdersCount})
                </button>}
            </div>
          </div> : <div className="space-y-4">
            {displayedOrders.map((order) => {
    const restImg = restaurantImageLookup.get(order.restaurantId) || FOOD_IMAGES.thali;
    const isReordering = reorderingId === order.id;
    const isEditing = editingOrderId === order.id;
    const isSavingReview = savingReviewId === order.id;
    const isDelivered = order.status === "delivered";
    const isCancelled = order.status === "cancelled";
    const isActive = !isDelivered && !isCancelled;
    const hasRating = typeof order.rating === "number" && order.rating >= 1;
    const activeStarValue = hoverRating || draftRating;
    const activeMeta = isActive ? getOrderStatusMeta(order.status) : null;
    const ActiveIcon = activeMeta?.icon || Clock;
    return <article
      key={order.id}
      className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-4"
    >
                  {
      /* Order Header */
    }
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <FoodImage
      src={restImg}
      alt={order.restaurantName}
      className="w-14 h-14 rounded-xl object-cover border border-neutral-200 dark:border-neutral-700 shrink-0"
    />
                      <div className="min-w-0 space-y-0.5">
                        <h3 className="font-display text-base sm:text-lg font-bold text-[#1C1C1C] dark:text-neutral-100 truncate">
                          {order.restaurantName}
                        </h3>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                          {order.restaurantLocality} · {order.deliveryCity}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap sm:flex-col sm:items-end gap-x-3 gap-y-0.5 shrink-0">
                      {isDelivered ? <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#24963F]">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Delivered
                        </span> : isCancelled ? <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                          <XCircle className="w-3.5 h-3.5" />
                          Cancelled
                        </span> : <span
      className={`inline-flex items-center gap-1.5 text-xs font-semibold ${activeMeta?.colorClass || "text-brand"}`}
    >
                          <ActiveIcon className="w-3.5 h-3.5" />
                          {activeMeta?.label || "In Progress"}
                          {order.deliveryType === "scheduled" && order.scheduledSlotLabel ? <span className="text-amber-700 dark:text-amber-400 font-semibold inline-flex items-center gap-1">
                              · <CalendarClock className="w-3 h-3" /> {order.scheduledSlotLabel}
                            </span> : order.etaMinutes > 0 && <span className="text-neutral-500 dark:text-neutral-400 font-normal tabular-nums">
                                · ETA {order.etaMinutes} min
                              </span>}
                        </span>}
                      <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                        <Clock className="w-3.5 h-3.5 text-neutral-400 dark:text-neutral-500" />
                        <span>{formatOrderDate(order.updatedAt || order.createdAt)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-neutral-600 dark:text-neutral-300">
                          #{order.id.slice(-6).toUpperCase()}
                        </span>
                      </div>
                    </div>
                  </div>

                  {
      /* Ordered Dishes List */
    }
                  <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                      <span>
                        Ordered Items ({(order.items || []).reduce((sum, i) => sum + Number(i.quantity || 0), 0)})
                      </span>
                      <span className="tabular-nums">
                        Subtotal {formatCurrency(order.subtotal)}
                        {Number(order.deliveryFee || 0) > 0 ? ` · Delivery ${formatCurrency(order.deliveryFee)}` : " · Free Delivery"}
                        {Number(order.taxes || 0) > 0 ? ` · Taxes ${formatCurrency(order.taxes)}` : ""}
                        {Number(order.discount || 0) > 0 ? ` · Saved ${formatCurrency(order.discount)}${order.couponCode ? ` (${order.couponCode})` : ""}` : ""}
                      </span>
                    </div>
                    {(order.items || []).map((item, idx) => <div
      key={`${order.id}-${item.itemId}-${idx}`}
      className="flex items-center justify-between gap-4 text-sm"
    >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <VegBadge isVeg={item.isVeg} size="sm" />
                          <span className="text-neutral-800 dark:text-neutral-200 truncate">
                            <span className="font-semibold tabular-nums">{item.quantity} ×</span>{" "}
                            {item.name}
                          </span>
                        </div>
                        <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 tabular-nums shrink-0">
                          {formatCurrency(item.price * item.quantity)}
                        </span>
                      </div>)}
                  </div>

                  {
      /* Rating & Review Section (Delivered Orders Only) */
    }
                  {isDelivered && <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800">
                      {isEditing ? <form
      onSubmit={(e) => handleSaveReview(e, order.id)}
      className="p-4 rounded-xl bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200/80 dark:border-neutral-700/80 space-y-3"
    >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100">
                              Rate your order from {order.restaurantName}
                            </span>
                            <div className="flex items-center gap-1.5">
                              {[1, 2, 3, 4, 5].map((star) => {
      const filled = star <= activeStarValue;
      return <button
        key={star}
        type="button"
        onClick={() => {
          setDraftRating(star);
          setRatingError(null);
        }}
        onMouseEnter={() => setHoverRating(star)}
        onMouseLeave={() => setHoverRating(0)}
        aria-label={`Rate ${star} ${star === 1 ? "star" : "stars"}`}
        aria-pressed={draftRating === star}
        className="p-1 rounded-md hover:scale-110 transition-transform cursor-pointer focus-visible:outline-2 focus-visible:outline-brand"
      >
                                    <Star
        className={`w-5 h-5 transition-colors ${filled ? "fill-amber-400 text-amber-500" : "text-neutral-300 dark:text-neutral-600"}`}
      />
                                  </button>;
    })}
                              {activeStarValue > 0 && <span className="ml-1.5 text-xs font-semibold text-neutral-700 dark:text-neutral-200 tabular-nums">
                                  {activeStarValue}/5 · {RATING_LABELS[activeStarValue]}
                                </span>}
                            </div>
                          </div>

                          <div className="space-y-1">
                            <label
      htmlFor={`review-input-${order.id}`}
      className="sr-only"
    >
                              Short text review
                            </label>
                            <textarea
      id={`review-input-${order.id}`}
      value={draftReview}
      onChange={(e) => setDraftReview(e.target.value)}
      maxLength={300}
      rows={2}
      placeholder="Share a quick note about food taste, packaging, or delivery..."
      className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-700 rounded-xl text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-brand resize-none"
    />
                            <div className="flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400">
                              <span>Optional short review (up to 300 characters)</span>
                              <span className="tabular-nums">{draftReview.length}/300</span>
                            </div>
                          </div>

                          {ratingError && <p className="text-xs font-semibold text-brand">{ratingError}</p>}

                          <div className="flex items-center justify-end gap-2">
                            <button
      type="button"
      onClick={closeReviewEditor}
      disabled={isSavingReview}
      className="px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#17191E] hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-semibold text-neutral-700 dark:text-neutral-200 cursor-pointer"
    >
                              Cancel
                            </button>
                            <button
      type="submit"
      disabled={isSavingReview || draftRating < 1}
      className="px-4 py-2 rounded-xl bg-[#1C1C1C] dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-neutral-200 disabled:opacity-50 text-white dark:text-[#111318] text-xs font-bold cursor-pointer"
    >
                              {isSavingReview ? "Saving..." : "Save Review"}
                            </button>
                          </div>
                        </form> : hasRating ? <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 p-3.5 rounded-xl bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200/70 dark:border-neutral-700/70">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <div
      className="inline-flex items-center gap-0.5"
      aria-label={`Rated ${order.rating} out of 5 stars`}
    >
                                {[1, 2, 3, 4, 5].map((star) => <Star
      key={star}
      className={`w-4 h-4 ${star <= (order.rating || 0) ? "fill-amber-400 text-amber-500" : "text-neutral-300 dark:text-neutral-600"}`}
    />)}
                              </div>
                              <span className="text-xs font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
                                {order.rating}/5
                              </span>
                              <span className="text-xs text-neutral-500 dark:text-neutral-400">
                                · {RATING_LABELS[order.rating || 5]}
                              </span>
                            </div>
                            {order.review && order.review.trim() && <p className="text-sm text-neutral-700 dark:text-neutral-300 break-words">
                                “{order.review.trim()}”
                              </p>}
                          </div>

                          <button
      type="button"
      onClick={() => openReviewEditor(order)}
      className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-600 dark:text-neutral-300 hover:text-[#1C1C1C] dark:hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
    >
                            <Pencil className="w-3.5 h-3.5" />
                            Edit review
                          </button>
                        </div> : <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-3">
                            <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400">
                              Rate this delivery:
                            </span>
                            <div className="inline-flex items-center gap-1">
                              {[1, 2, 3, 4, 5].map((star) => <button
      key={star}
      type="button"
      onClick={() => openReviewEditor(order, star)}
      aria-label={`Rate ${star} ${star === 1 ? "star" : "stars"}`}
      className="p-1 rounded-md text-neutral-300 dark:text-neutral-600 hover:text-amber-500 dark:hover:text-amber-400 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-brand"
    >
                                  <Star className="w-4 h-4 hover:fill-amber-400" />
                                </button>)}
                            </div>
                          </div>

                          <button
      type="button"
      onClick={() => openReviewEditor(order)}
      className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
    >
                            <MessageSquareText className="w-3.5 h-3.5" />
                            Write a review
                          </button>
                        </div>}
                    </div>}

                  {
      /* Order Footer & Action CTA */
    }
                  <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="text-xs text-neutral-500 dark:text-neutral-400 space-y-0.5 min-w-0">
                      <div className="truncate">
                        {isActive ? "Delivering to " : isCancelled ? "Address: " : "Delivered to "}
                        <span className="text-neutral-700 dark:text-neutral-300">
                          {order.deliveryAddress}
                        </span>
                      </div>
                      <div className="tabular-nums">
                        {order.paymentStatus === "paid" ? "Paid via " : "Payment: "}
                        {order.paymentSummary || order.paymentMethod}
                        {order.paymentGateway === "Razorpay" ? " (Razorpay)" : ""} · Subtotal {formatCurrency(order.subtotal)}
                        {isActive && order.riderName && ` \xB7 Rider: ${order.riderName}`}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                      <div className="text-left sm:text-right">
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          {isCancelled ? "Order Total" : order.paymentStatus === "paid" || isDelivered ? "Total Paid" : "Order Total"}
                        </div>
                        <div className="text-base font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
                          {formatCurrency(order.totalAmount)}
                        </div>
                      </div>

                      {isActive ? <button
      type="button"
      onClick={() => onTrackOrder(order.id)}
      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1C1C1C] dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-neutral-200 text-white dark:text-[#111318] text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
    >
                          Track Live
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button> : <button
      type="button"
      disabled={isReordering}
      onClick={() => handleReorderClick(order)}
      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand hover:bg-brand-dark disabled:opacity-60 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
    >
                          <RotateCcw
      className={`w-3.5 h-3.5 ${isReordering ? "animate-spin" : ""}`}
    />
                          {isReordering ? "Adding to Bag..." : "Re-order"}
                        </button>}
                    </div>
                  </div>
                </article>;
  })}
          </div>}
      </section>

      {hasPasswordProvider && (
        <section className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-4">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-brand" />
            <h2 className="font-display text-lg font-bold text-[#1C1C1C] dark:text-neutral-100">
              Account Password &amp; Security
            </h2>
          </div>
          <form onSubmit={handlePasswordChange} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                New Password (min 8 chars)
              </label>
              <input
                type="password"
                minLength={8}
                required
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                placeholder="Enter new password"
                className="w-full px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Confirm New Password
              </label>
              <input
                type="password"
                minLength={8}
                required
                value={confirmPwd}
                onChange={(e) => setConfirmPwd(e.target.value)}
                placeholder="Repeat new password"
                className="w-full px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={pwdBusy}
              className="px-4 py-2.5 rounded-xl bg-[#1C1C1C] dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-neutral-200 text-white dark:text-[#111318] text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {pwdBusy ? "Updating..." : "Update Password"}
            </button>
          </form>
          {pwdFeedback && (
            <p className={`text-xs font-semibold ${pwdFeedback.type === "error" ? "text-brand" : "text-[#24963F]"}`}>
              {pwdFeedback.text}
            </p>
          )}
        </section>
      )}

      <section className="space-y-3">
        <h2 className="font-display text-xl font-bold text-[#1C1C1C] dark:text-neutral-100">
          Help &amp; Support Tickets
        </h2>
        <SupportTicketsPanel
          user={user}
          userProfile={userProfile}
          accountRole={accountRole}
          isAdmin={isAdmin}
          tickets={tickets}
          orders={orders}
        />
      </section>
    </div>;
};
export {
  UserProfileView
};
