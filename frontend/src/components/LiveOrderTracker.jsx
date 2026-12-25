import { useEffect, useMemo, useRef, useState } from "react";
import {
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary
} from "@vis.gl/react-google-maps";
import {
  Bike,
  CalendarClock,
  Clock,
  Home,
  MapPin,
  PackageCheck,
  Pencil,
  Phone,
  Star,
  Store,
  XCircle
} from "lucide-react";
import {
  dispatchMapsQuotaExceeded,
  getLocalityCoords,
  getRestaurantCoords,
  isMapsQuotaError
} from "../utils/coordinates";
import {
  getAuthorizedNextTransitions,
  getOrderRouteProgress,
  getOrderStatusMeta,
  getOrderStepIndex,
  isOrderTerminal,
  ORDER_WORKFLOW_STEPS
} from "../utils/orderStatus";
import { extractReadableError, formatCurrency } from "../utils/validation";
import { AssignmentLogsList } from "./AssignmentLogsDrawer";
import { VegBadge } from "./VegBadge";
/** @type {Record<number, string>} */
const RATING_LABELS = {
  1: "Poor",
  2: "Fair",
  3: "Good",
  4: "Very Good",
  5: "Loved it"
};
/**
 * @param {{
 *   origin: google.maps.LatLngLiteral,
 *   destination: google.maps.LatLngLiteral,
 *   progress: number,
 *   restaurantName: string,
 *   riderName?: string,
 *   onRouteSummary: (summary: { distanceKm: number, durationMins: number } | null) => void
 * }} props
 */
const DeliveryRouteOverlay = ({
  origin,
  destination,
  progress,
  restaurantName,
  riderName,
  onRouteSummary
}) => {
  const map = useMap();
  const routesLib = useMapsLibrary("routes");
  const polylinesRef = useRef(/** @type {google.maps.Polyline[]} */ ([]));
  const [routePath, setRoutePath] = useState(/** @type {google.maps.LatLngLiteral[]} */ ([]));
  useEffect(() => {
    if (!routesLib || !map) return;
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];
    setRoutePath([]);
    let cancelled = false;
    const request = /** @type {google.maps.routes.ComputeRoutesRequest} */ ({
      origin,
      destination,
      travelMode: "DRIVING",
      fields: ["path", "distanceMeters", "durationMillis", "viewport"]
    });
    const RouteClass = routesLib.Route;
    if (!RouteClass?.computeRoutes) {
      map.panTo(origin);
      return;
    }
    RouteClass.computeRoutes(request).then((res) => {
      if (cancelled) return;
      const primaryRoute = res?.routes?.[0];
      if (!primaryRoute) {
        map.panTo(origin);
        onRouteSummary(null);
        return;
      }
      const newPolylines = primaryRoute.createPolylines();
      newPolylines.forEach((polyline) => {
        polyline.setOptions({
          strokeColor: "#E23744",
          strokeWeight: 5,
          strokeOpacity: 0.9
        });
        polyline.setMap(map);
      });
      polylinesRef.current = newPolylines;
      if (primaryRoute.viewport) {
        map.fitBounds(primaryRoute.viewport, 48);
      } else {
        map.panTo(origin);
      }
      const rawPath = primaryRoute.path || [];
      const convertedPath = rawPath.map((/** @type {any} */ pt) => {
        if (typeof pt.lat === "function") {
          return { lat: Number(pt.lat()), lng: Number(pt.lng()) };
        }
        return { lat: Number(pt.lat), lng: Number(pt.lng) };
      }).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
      setRoutePath(convertedPath);
      onRouteSummary({
        distanceKm: Number(((primaryRoute.distanceMeters ?? 2500) / 1e3).toFixed(1)),
        durationMins: Math.max(5, Math.round((primaryRoute.durationMillis ?? 9e5) / 6e4))
      });
    }).catch((err) => {
      if (cancelled || err?.name === "AbortError") return;
      map.panTo(origin);
      if (isMapsQuotaError(err)) {
        dispatchMapsQuotaExceeded();
      }
      onRouteSummary(null);
    });
    return () => {
      cancelled = true;
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [routesLib, map, origin.lat, origin.lng, destination.lat, destination.lng, onRouteSummary]);
  const riderPosition = useMemo(() => {
    if (routePath.length >= 2) {
      const idx = Math.min(
        routePath.length - 1,
        Math.max(0, Math.round(progress * (routePath.length - 1)))
      );
      return routePath[idx];
    }
    return {
      lat: origin.lat + (destination.lat - origin.lat) * progress,
      lng: origin.lng + (destination.lng - origin.lng) * progress
    };
  }, [routePath, origin, destination, progress]);
  return <>
      <AdvancedMarker position={origin} title={`Kitchen: ${restaurantName}`}>
        <Pin background="#1C1C1C" borderColor="#000000" glyphColor="#FFFFFF" scale={1} />
      </AdvancedMarker>

      <AdvancedMarker position={riderPosition} title={`Delivery Partner: ${riderName || "Dispatching"}`}>
        <div className="px-2.5 py-1 rounded-full bg-brand text-white text-[11px] font-bold shadow-lg border-2 border-white flex items-center gap-1 whitespace-nowrap">
          <Bike className="w-3.5 h-3.5" />
          <span>{riderName ? riderName.split(" ")[0] : "Rider"}</span>
        </div>
      </AdvancedMarker>

      <AdvancedMarker position={destination} title="Your Delivery Address">
        <Pin background="#24963F" borderColor="#166534" glyphColor="#FFFFFF" scale={1.05} />
      </AdvancedMarker>
    </>;
};
/**
 * @param {{
 *   user: any,
 *   accountRole: string,
 *   isAdmin: boolean,
 *   ownedRestaurantIds?: Set<string> | null,
 *   orders: any[],
 *   deliveryPartners?: any[],
 *   loading: boolean,
 *   mapsEnabled: boolean,
 *   quotaExceeded: boolean,
 *   onSignIn: () => void,
 *   onCancelOrder: (orderId: string) => Promise<void> | void,
 *   onAdminAdvanceOrder: (order: any, next: string) => Promise<void> | void,
 *   onRateOrder: (orderId: string, rating: number, review: string) => Promise<void> | void,
 *   onBrowseRestaurants: () => void,
 *   focusedOrderId?: string | null
 * }} props
 */
const LiveOrderTracker = ({
  user,
  accountRole,
  isAdmin,
  ownedRestaurantIds = null,
  orders,
  deliveryPartners = [],
  loading,
  mapsEnabled,
  quotaExceeded,
  onSignIn,
  onCancelOrder,
  onAdminAdvanceOrder,
  onRateOrder,
  onBrowseRestaurants,
  focusedOrderId
}) => {
  const [selectedOrderId, setSelectedOrderId] = useState(/** @type {string | null} */ (focusedOrderId || null));
  const [showDispatchLogs, setShowDispatchLogs] = useState(false);
  const [busyId, setBusyId] = useState(/** @type {string | null} */ (null));
  const [routeSummary, setRouteSummary] = useState(/** @type {{ distanceKm: number, durationMins: number } | null} */ (null));
  const [isEditingReview, setIsEditingReview] = useState(false);
  const [draftRating, setDraftRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [draftReview, setDraftReview] = useState("");
  const [ratingError, setRatingError] = useState(/** @type {string | null} */ (null));
  const [savingReview, setSavingReview] = useState(false);
  const [actionError, setActionError] = useState(/** @type {string | null} */ (null));
  const [pinOrderPrompt, setPinOrderPrompt] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");
  useEffect(() => {
    if (focusedOrderId) {
      setSelectedOrderId(focusedOrderId);
    }
  }, [focusedOrderId]);
  const activeOrder = useMemo(() => {
    if (orders.length === 0) return null;
    if (selectedOrderId) {
      const found = orders.find((o) => o.id === selectedOrderId);
      if (found) return found;
    }
    return orders[0];
  }, [orders, selectedOrderId]);
  useEffect(() => {
    setIsEditingReview(false);
    setHoverRating(0);
    setRatingError(null);
    setActionError(null);
    setPinOrderPrompt(false);
    setPinInput("");
    setPinError("");
    setDraftRating(activeOrder?.rating || 0);
    setDraftReview(activeOrder?.review || "");
  }, [activeOrder?.id, activeOrder?.rating, activeOrder?.review]);
  const routeEndpoints = useMemo(() => {
    if (!activeOrder) {
      return {
        origin: { lat: 12.9784, lng: 77.6408 },
        destination: { lat: 12.9892, lng: 77.6545 }
      };
    }
    const hasRestCoords = typeof activeOrder.restaurantLat === "number" && typeof activeOrder.restaurantLng === "number" && Number.isFinite(activeOrder.restaurantLat) && Number.isFinite(activeOrder.restaurantLng);
    const origin = hasRestCoords ? { lat: activeOrder.restaurantLat, lng: activeOrder.restaurantLng } : getRestaurantCoords({
      id: activeOrder.restaurantId,
      city: activeOrder.deliveryCity,
      locality: activeOrder.restaurantLocality
    });
    const hasDeliveryCoords = typeof activeOrder.deliveryLat === "number" && typeof activeOrder.deliveryLng === "number" && Number.isFinite(activeOrder.deliveryLat) && Number.isFinite(activeOrder.deliveryLng);
    const hub = hasDeliveryCoords ? { lat: activeOrder.deliveryLat, lng: activeOrder.deliveryLng } : getLocalityCoords({
      city: activeOrder.deliveryCity,
      locality: activeOrder.restaurantLocality
    });
    const tooClose = Math.abs(hub.lat - origin.lat) < 2e-3 && Math.abs(hub.lng - origin.lng) < 2e-3;
    const destination = hasDeliveryCoords && !tooClose ? hub : {
      lat: Number((hub.lat + 85e-4).toFixed(6)),
      lng: Number((hub.lng + 95e-4).toFixed(6))
    };
    return { origin, destination };
  }, [activeOrder]);
  if (!user) {
    return <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-brand/10 flex items-center justify-center">
          <Bike className="w-7 h-7 text-brand" />
        </div>
        <h2 className="font-display text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100">
          Sign in to track live orders
        </h2>
        <p className="text-sm text-neutral-600 dark:text-neutral-400 max-w-md mx-auto">
          View real-time kitchen prep updates, Google Maps delivery route, and itemized receipts securely synced with your account.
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
  if (loading) {
    return <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="h-8 w-56 rounded-lg bg-neutral-200 dark:bg-neutral-800 animate-pulse" />
        <div className="h-96 rounded-2xl bg-neutral-100 dark:bg-neutral-800/70 animate-pulse" />
      </div>;
  }
  if (!activeOrder) {
    return <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center">
          <PackageCheck className="w-7 h-7 text-neutral-400 dark:text-neutral-500" />
        </div>
        <h2 className="font-display text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100">
          No live orders yet
        </h2>
        <p className="text-sm text-neutral-600 dark:text-neutral-400 max-w-md mx-auto">
          Once you place an order from any restaurant, you can follow every kitchen and delivery milestone here in real time.
        </p>
        <button
      type="button"
      onClick={onBrowseRestaurants}
      className="px-5 py-2.5 rounded-xl bg-brand hover:bg-brand-dark text-white text-sm font-bold cursor-pointer"
    >
          Discover Restaurants
        </button>
      </div>;
  }
  const isCancelled = activeOrder.status === "cancelled";
  const currentMeta = getOrderStatusMeta(activeOrder.status);
  const currentStepIdx = getOrderStepIndex(activeOrder.status);
  const progress = getOrderRouteProgress(activeOrder.status);
  const authorizedActions = getAuthorizedNextTransitions({
    order: activeOrder,
    userUid: user.uid,
    accountRole,
    isAdmin,
    ownedRestaurantIds: /** @type {any} */ (ownedRestaurantIds)
  });
  const t = progress;
  const riderX = (1 - t) * (1 - t) * 80 + 2 * (1 - t) * t * 280 + t * t * 500;
  const riderY = (1 - t) * (1 - t) * 175 + 2 * (1 - t) * t * 45 + t * t * 115;
  const handleCancel = async (/** @type {string} */ orderId) => {
    setActionError(null);
    setBusyId(orderId);
    try {
      await onCancelOrder(orderId);
    } catch (err) {
      setActionError(extractReadableError(err, "Failed to cancel order."));
    } finally {
      setBusyId(null);
    }
  };
  const handleAdvance = async (/** @type {any} */ order, /** @type {string} */ next) => {
    if (
      accountRole === "delivery_partner" &&
      !isAdmin &&
      next === "delivered" &&
      order.deliveryOtp
    ) {
      setPinOrderPrompt(true);
      setPinInput("");
      setPinError("");
      return;
    }
    setActionError(null);
    setBusyId(order.id);
    try {
      await onAdminAdvanceOrder(order, next);
    } catch (err) {
      setActionError(extractReadableError(err, "Unable to update order status."));
    } finally {
      setBusyId(null);
    }
  };
  const handleConfirmPinAdvance = async (/** @type {import("react").FormEvent} */ e) => {
    e.preventDefault();
    if (!activeOrder) return;
    if (pinInput.trim() !== String(activeOrder.deliveryOtp || "").trim()) {
      setPinError("Incorrect 4-digit Delivery PIN. Ask the customer for the PIN shown on their order card.");
      return;
    }
    setPinError("");
    setActionError(null);
    setBusyId(activeOrder.id);
    try {
      await onAdminAdvanceOrder(activeOrder, "delivered");
      setPinOrderPrompt(false);
      setPinInput("");
    } catch (err) {
      setPinError(extractReadableError(err, "Unable to complete delivery."));
    } finally {
      setBusyId(null);
    }
  };
  const openReviewEditor = (/** @type {any} */ order) => {
    setDraftRating(order.rating || 0);
    setHoverRating(0);
    setDraftReview(order.review || "");
    setRatingError(null);
    setIsEditingReview(true);
  };
  const closeReviewEditor = () => {
    setIsEditingReview(false);
    setHoverRating(0);
    setRatingError(null);
    setDraftRating(activeOrder.rating || 0);
    setDraftReview(activeOrder.review || "");
  };
  const handleSaveReview = async (/** @type {import("react").FormEvent} */ e, /** @type {string} */ orderId) => {
    e.preventDefault();
    if (draftRating < 1 || draftRating > 5) {
      setRatingError("Please select a star rating from 1 to 5.");
      return;
    }
    setSavingReview(true);
    setRatingError(null);
    try {
      await onRateOrder(orderId, draftRating, draftReview.trim());
      setIsEditingReview(false);
    } catch {
      setRatingError("Unable to save your rating right now. Please try again.");
    } finally {
      setSavingReview(false);
    }
  };
  return <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {
    /* Page Title */
  }
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1C1C1C] dark:text-neutral-100">
            Live Order Tracking
          </h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400">
            Real-time updates synced automatically as your order moves from kitchen to doorstep
          </p>
        </div>
        <button
    type="button"
    onClick={onBrowseRestaurants}
    className="self-start sm:self-auto px-4 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#17191E] hover:bg-neutral-50 dark:hover:bg-neutral-800 text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100 cursor-pointer"
  >
          Order More Food
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {
    /* Left: Orders List */
  }
        <div className="lg:col-span-4 space-y-3">
          <h2 className="text-xs font-bold text-neutral-500 dark:text-neutral-400 px-1">
            Your Recent Orders ({orders.length})
          </h2>
          <div className="space-y-2.5">
            {orders.map((order) => {
    const selected = order.id === activeOrder.id;
    return <button
      key={order.id}
      type="button"
      onClick={() => setSelectedOrderId(order.id)}
      className={`w-full text-left p-4 rounded-2xl border transition-all cursor-pointer ${selected ? "bg-white dark:bg-[#17191E] border-brand shadow-sm" : "bg-white dark:bg-[#17191E] border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700"}`}
    >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100 truncate">
                        {order.restaurantName}
                      </div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                        {order.restaurantLocality} · {(order.items || []).length} item(s)
                      </div>
                    </div>
                    <span className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums shrink-0">
                      {formatCurrency(order.totalAmount)}
                    </span>
                  </div>
                  <div className="mt-3 pt-2.5 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between text-xs gap-2">
                    <span
      className={`font-semibold ${getOrderStatusMeta(order.status).colorClass}`}
    >
                      {getOrderStatusMeta(order.status).label}
                    </span>
                    <div className="flex items-center gap-2">
                      {order.status === "delivered" && (typeof order.rating === "number" && order.rating >= 1 ? <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                            <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                            {order.rating}/5
                          </span> : order.userId === user.uid && <span className="text-[11px] font-semibold text-brand">
                              Rate order
                            </span>)}
                      <span className="font-mono text-[11px] text-neutral-400 dark:text-neutral-500">
                        #{order.id.slice(-6).toUpperCase()}
                      </span>
                    </div>
                  </div>
                  {order.deliveryType === "scheduled" && order.scheduledSlotLabel && <div className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                      <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                      <span>Scheduled: {order.scheduledSlotLabel}</span>
                    </div>}
                </button>;
  })}
          </div>
        </div>

        {
    /* Right: Active Live Order Map & Timeline */
  }
        <div className="lg:col-span-8 bg-white dark:bg-[#17191E] rounded-2xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
          {
    /* Status Banner */
  }
          <div className="px-6 py-5 border-b border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-neutral-50/70 dark:bg-[#1F2229]/70">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-neutral-500 dark:text-neutral-400">
                <span>ORDER #{activeOrder.id.slice(-8).toUpperCase()}</span>
                <span aria-hidden="true">·</span>
                <span>{activeOrder.paymentSummary || activeOrder.paymentMethod}</span>
                {activeOrder.paymentStatus === "paid" && <>
                    <span aria-hidden="true">·</span>
                    <span className="font-sans font-semibold text-[#24963F]">
                      Paid via {activeOrder.paymentGateway || "Razorpay"}
                      {activeOrder.paymentId ? ` (${activeOrder.paymentId.slice(-8)})` : ""}
                    </span>
                  </>}
                {activeOrder.deliveryType === "scheduled" && activeOrder.scheduledSlotLabel && <>
                    <span aria-hidden="true">·</span>
                    <span className="font-sans font-semibold text-amber-700 dark:text-amber-400 inline-flex items-center gap-1">
                      <CalendarClock className="w-3.5 h-3.5" />
                      Scheduled
                    </span>
                  </>}
              </div>
              <h2 className="text-xl font-bold text-[#1C1C1C] dark:text-neutral-100 mt-0.5">
                {isCancelled ? "Order Cancelled" : activeOrder.status === "delivered" ? `Delivered from ${activeOrder.restaurantName}` : `${currentMeta.label} \u2014 ${activeOrder.restaurantName}`}
              </h2>
              <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
                {isCancelled
                  ? activeOrder.rejectionReason
                    ? `Cancelled: ${activeOrder.rejectionReason}`
                    : "This order was cancelled."
                  : activeOrder.deliveryType === "scheduled" && activeOrder.scheduledSlotLabel && (activeOrder.status === "placed" || activeOrder.status === "confirmed")
                    ? `Scheduled for delivery on ${activeOrder.scheduledSlotLabel}.`
                    : currentMeta.subtitle}
              </p>
              {!isCancelled && activeOrder.status !== "delivered" && activeOrder.deliveryOtp && (
                <div className="mt-2.5 inline-flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs">
                  <span className="font-semibold text-amber-900 dark:text-amber-200">
                    Delivery Handoff PIN:
                  </span>
                  <span className="font-mono text-sm font-extrabold tracking-widest text-brand tabular-nums">
                    {activeOrder.deliveryOtp}
                  </span>
                  <span className="text-[11px] text-amber-800 dark:text-amber-300">
                    Share with rider at doorstep
                  </span>
                </div>
              )}
            </div>

            {!isOrderTerminal(activeOrder.status) && (activeOrder.deliveryType === "scheduled" && activeOrder.scheduledSlotLabel && activeOrder.status !== "picked_up" && activeOrder.status !== "out_for_delivery" ? <div className="px-4 py-2.5 rounded-xl bg-[#1C1C1C] dark:bg-neutral-100 text-white dark:text-[#111318] shrink-0">
                  <div className="flex items-center gap-1.5 text-xs font-medium opacity-90">
                    <CalendarClock className="w-3.5 h-3.5" />
                    Scheduled Delivery
                  </div>
                  <div className="text-sm font-bold leading-snug mt-0.5">
                    {activeOrder.scheduledSlotLabel}
                  </div>
                </div> : <div className="px-4 py-2.5 rounded-xl bg-[#24963F] text-white shrink-0">
                  <div className="flex items-center gap-1.5 text-xs font-medium opacity-90">
                    <Clock className="w-3.5 h-3.5" />
                    Estimated Arrival
                  </div>
                  <div className="text-lg font-bold tabular-nums leading-tight">
                    {activeOrder.etaMinutes} mins
                  </div>
                </div>)}
          </div>

          {
    /* Delivered Order Rating & Review Card */
  }
          {(() => {
    const isOrderOwner = activeOrder.userId === user.uid;
    const hasRating = typeof activeOrder.rating === "number" && activeOrder.rating >= 1;
    if (activeOrder.status !== "delivered" || !isOrderOwner && !hasRating) {
      return null;
    }
    const activeStarValue = hoverRating || draftRating;
    const showEditor = isOrderOwner && (isEditingReview || !hasRating);
    return <div className="px-6 py-5 border-b border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#17191E]">
                {showEditor ? <form
      onSubmit={(e) => handleSaveReview(e, activeOrder.id)}
      className="p-4 rounded-xl bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200/80 dark:border-neutral-700/80 space-y-3"
    >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
                          {hasRating ? "Update your rating" : "Rate your completed order"}
                        </h3>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400">
                          How was your food and delivery from {activeOrder.restaurantName}?
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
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
                      <label htmlFor={`tracker-review-${activeOrder.id}`} className="sr-only">
                        Short text review
                      </label>
                      <textarea
      id={`tracker-review-${activeOrder.id}`}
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
                      {hasRating && <button
      type="button"
      onClick={closeReviewEditor}
      disabled={savingReview}
      className="px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#17191E] hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-semibold text-neutral-700 dark:text-neutral-200 cursor-pointer"
    >
                          Cancel
                        </button>}
                      <button
      type="submit"
      disabled={savingReview || draftRating < 1}
      className="px-4 py-2 rounded-xl bg-brand hover:bg-brand-dark disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
    >
                        {savingReview ? "Saving..." : hasRating ? "Save Review" : "Submit Rating"}
                      </button>
                    </div>
                  </form> : <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 p-4 rounded-xl bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200/70 dark:border-neutral-700/70">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <div
      className="inline-flex items-center gap-0.5"
      aria-label={`Rated ${activeOrder.rating} out of 5 stars`}
    >
                          {[1, 2, 3, 4, 5].map((star) => <Star
      key={star}
      className={`w-4 h-4 ${star <= (activeOrder.rating || 0) ? "fill-amber-400 text-amber-500" : "text-neutral-300 dark:text-neutral-600"}`}
    />)}
                        </div>
                        <span className="text-xs font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
                          {activeOrder.rating}/5
                        </span>
                        <span className="text-xs text-neutral-500 dark:text-neutral-400">
                          · {RATING_LABELS[activeOrder.rating || 5]}
                        </span>
                      </div>
                      {activeOrder.review && activeOrder.review.trim() && <p className="text-sm text-neutral-700 dark:text-neutral-300 break-words">
                          “{activeOrder.review.trim()}”
                        </p>}
                    </div>

                    {isOrderOwner && <button
      type="button"
      onClick={() => openReviewEditor(activeOrder)}
      className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-600 dark:text-neutral-300 hover:text-[#1C1C1C] dark:hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
    >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit review
                      </button>}
                  </div>}
              </div>;
  })()}

          {
    /* Live Google Maps Routes API Delivery Map (with graceful SVG fallback) */
  }
          {!isCancelled && <div className="p-6 border-b border-neutral-200 dark:border-neutral-800 bg-[#F7F8FA] dark:bg-[#12141A]">
              <div className="relative rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#17191E] overflow-hidden">
                {mapsEnabled && !quotaExceeded ? <div className="w-full h-[280px] sm:h-[320px]">
                    <GoogleMap
    mapId="DEMO_MAP_ID"
    defaultCenter={routeEndpoints.origin}
    defaultZoom={14}
    gestureHandling="greedy"
    disableDefaultUI={false}
    streetViewControl={false}
    mapTypeControl={false}
    internalUsageAttributionIds={["gmp_mcp_codeassist_v1_aistudio"]}
    className="w-full h-full"
  >
                      <DeliveryRouteOverlay
    origin={routeEndpoints.origin}
    destination={routeEndpoints.destination}
    progress={progress}
    restaurantName={activeOrder.restaurantName}
    riderName={activeOrder.riderName}
    onRouteSummary={setRouteSummary}
  />
                    </GoogleMap>
                  </div> : <svg
    viewBox="0 0 580 220"
    className="w-full h-48 sm:h-56"
    role="img"
    aria-label="Live delivery route map between restaurant and delivery address"
  >
                    <rect width="580" height="220" className="fill-[#F9FAFB] dark:fill-[#12141A]" />
                    <path
    d="M0 55 H580 M0 115 H580 M0 175 H580 M110 0 V220 M240 0 V220 M380 0 V220 M490 0 V220"
    className="stroke-[#E5E7EB] dark:stroke-neutral-800"
    strokeWidth="1"
  />
                    <rect
    x="130"
    y="130"
    width="90"
    height="36"
    rx="8"
    className="fill-[#ECFDF5] dark:fill-emerald-950/60"
  />
                    <rect
    x="395"
    y="18"
    width="75"
    height="32"
    rx="8"
    className="fill-[#EFF6FF] dark:fill-sky-950/60"
  />

                    <path
    d="M 80 175 Q 280 45 500 115"
    fill="none"
    className="stroke-[#D1D5DB] dark:stroke-neutral-700"
    strokeWidth="5"
    strokeDasharray="8 6"
    strokeLinecap="round"
  />

                    <path
    d="M 80 175 Q 280 45 500 115"
    fill="none"
    stroke="#E23744"
    strokeWidth="5"
    strokeLinecap="round"
    pathLength={100}
    strokeDasharray={`${Math.round(progress * 100)} 100`}
  />

                    <g transform="translate(80, 175)">
                      <circle r="14" className="fill-[#1C1C1C] dark:fill-neutral-100" />
                      <circle r="5" className="fill-white dark:fill-[#111318]" />
                    </g>
                    <text
    x="80"
    y="204"
    textAnchor="middle"
    className="fill-[#1C1C1C] dark:fill-neutral-200 text-[11px] font-semibold"
  >
                      {activeOrder.restaurantLocality}
                    </text>

                    <g transform="translate(500, 115)">
                      <circle r="14" fill="#24963F" />
                      <circle r="5" fill="#FFFFFF" />
                    </g>
                    <text
    x="500"
    y="146"
    textAnchor="middle"
    className="fill-[#1C1C1C] dark:fill-neutral-200 text-[11px] font-semibold"
  >
                      Your Location
                    </text>

                    <g
    transform={`translate(${riderX}, ${riderY})`}
    style={{ transition: "transform 500ms cubic-bezier(0.16, 1, 0.3, 1)" }}
  >
                      <circle r="18" fill="#E23744" fillOpacity="0.18" />
                      <circle r="12" fill="#E23744" />
                      <circle r="4" fill="#FFFFFF" />
                    </g>
                  </svg>}

                {
    /* Map Legend Bar */
  }
                <div className="px-4 py-2.5 bg-white dark:bg-[#17191E] border-t border-neutral-100 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600 dark:text-neutral-400">
                  <span className="inline-flex items-center gap-1.5">
                    <Store className="w-3.5 h-3.5 text-[#1C1C1C] dark:text-neutral-200" />
                    Kitchen: {activeOrder.restaurantName}
                  </span>
                  {routeSummary && <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
                      Route: {routeSummary.distanceKm} km · ~{routeSummary.durationMins} mins drive
                    </span>}
                  <span className="inline-flex items-center gap-1.5">
                    <Home className="w-3.5 h-3.5 text-[#24963F]" />
                    Delivering to: {activeOrder.deliveryCity}
                  </span>
                </div>
              </div>
            </div>}

          {
    /* 7-Stage Active Timeline & Rider Info */
  }
          <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="space-y-4">
              <h3 className="text-xs font-bold text-neutral-500 dark:text-neutral-400">
                Order Progress
              </h3>
              {isCancelled ? <div className="flex items-start gap-3 p-4 rounded-xl bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200 dark:border-neutral-700">
                  <XCircle className="w-5 h-5 text-neutral-500 dark:text-neutral-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
                      Order Cancelled
                    </div>
                    <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
                      Any online payment is refunded within 2–3 business days.
                    </p>
                  </div>
                </div> : <ol className="space-y-3.5">
                  {ORDER_WORKFLOW_STEPS.map((step, idx) => {
    const completed = idx <= currentStepIdx;
    const current = idx === currentStepIdx;
    const Icon = step.icon;
    return <li key={step.key} className="flex items-start gap-3">
                        <div
      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border ${completed ? "bg-[#24963F] border-[#24963F] text-white" : "bg-white dark:bg-[#1F2229] border-neutral-300 dark:border-neutral-700 text-neutral-400 dark:text-neutral-500"}`}
    >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="pt-0.5">
                          <div
      className={`text-sm font-bold ${completed ? "text-[#1C1C1C] dark:text-neutral-100" : "text-neutral-400 dark:text-neutral-500"}`}
    >
                            {step.label}
                            {current && activeOrder.status !== "delivered" && <span className="ml-2 text-xs font-semibold text-brand">
                                Current Stage
                              </span>}
                          </div>
                          <p className="text-xs text-neutral-500 dark:text-neutral-400">
                            {step.subtitle}
                          </p>
                        </div>
                      </li>;
  })}
                </ol>}

              {actionError && <div
                  role="alert"
                  className="p-3 rounded-xl bg-brand/10 border border-brand/30 text-xs font-semibold text-brand flex items-center justify-between gap-2"
                >
                  <span>{actionError}</span>
                  <button type="button" onClick={() => setActionError(null)} className="underline cursor-pointer">
                    Dismiss
                  </button>
                </div>}

              {authorizedActions.length > 0 && <div className="pt-2 space-y-2.5">
                  <div className="flex flex-wrap gap-2.5">
                    {authorizedActions.map((action) => {
                      if (action.status === "partner_assigned" && !activeOrder.riderUid) {
                        return null;
                      }
                      const isCustomerCancel = action.kind === "cancel" && !isAdmin && accountRole !== "restaurant";
                      if (isCustomerCancel) {
                        return <button
                          key={action.status}
                          type="button"
                          disabled={busyId === activeOrder.id}
                          onClick={() => handleCancel(activeOrder.id)}
                          className="px-4 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer"
                        >
                            {busyId === activeOrder.id ? "Cancelling..." : "Cancel Order"}
                          </button>;
                      }
                      const actorLabel = isAdmin
                        ? "Admin"
                        : accountRole === "delivery_partner"
                          ? "Delivery Partner"
                          : "Kitchen";
                      return <button
                        key={action.status}
                        type="button"
                        disabled={busyId === activeOrder.id}
                        onClick={() => handleAdvance(activeOrder, action.status)}
                        className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${action.kind === "cancel" ? "border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800" : "bg-[#1C1C1C] dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-neutral-200 text-white dark:text-[#111318]"}`}
                      >
                          {busyId === activeOrder.id
                            ? "Updating..."
                            : `${actorLabel}: ${action.kind === "cancel" ? "Cancel Order" : `Advance to ${action.label}`}`}
                        </button>;
                    })}
                  </div>

                  {pinOrderPrompt && (
                    <form
                      onSubmit={handleConfirmPinAdvance}
                      className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200 dark:border-neutral-700 space-y-2.5"
                    >
                      <div className="text-xs font-bold text-[#1C1C1C] dark:text-neutral-100">
                        Enter 4-Digit Customer Delivery PIN to Mark Delivered
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          value={pinInput}
                          onChange={(e) => {
                            setPinInput(e.target.value.replace(/\D/g, "").slice(0, 4));
                            setPinError("");
                          }}
                          placeholder="4-digit PIN"
                          className="w-32 px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#17191E] text-sm font-mono font-bold tracking-widest"
                        />
                        <button
                          type="submit"
                          disabled={busyId === activeOrder.id || pinInput.length < 4}
                          className="px-4 py-2 rounded-lg bg-[#24963F] hover:bg-[#1e7f34] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                        >
                          {busyId === activeOrder.id ? "Completing..." : "Verify PIN & Deliver"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPinOrderPrompt(false);
                            setPinError("");
                          }}
                          className="px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                      {pinError && <p className="text-xs font-semibold text-brand">{pinError}</p>}
                    </form>
                  )}
                </div>}
            </div>

            <div className="space-y-5">
              <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#1F2229] space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">
                      Delivery Partner
                    </div>
                    <div className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
                      {activeOrder.riderName
                        ? activeOrder.riderName
                        : activeOrder.status === "finding_partner"
                          ? activeOrder.assignmentStatus === "no_partner_available"
                            ? "All nearby riders busy — Admin assigning partner"
                            : activeOrder.pendingOfferRiderName
                              ? `Requesting ${activeOrder.pendingOfferRiderName}...`
                              : "Matching nearest online partner..."
                          : activeOrder.status === "placed"
                            ? "Assigned once restaurant accepts"
                            : "Awaiting delivery partner"}
                    </div>
                    {activeOrder.riderUid && (() => {
                      const liveRider = deliveryPartners.find((p) => p.uid === activeOrder.riderUid);
                      return liveRider && Number.isFinite(Number(liveRider.lat)) && Number.isFinite(Number(liveRider.lng)) ? (
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 tabular-nums">
                          {liveRider.vehicleType || "Rider"} · Live GPS {Number(liveRider.lat).toFixed(4)}, {Number(liveRider.lng).toFixed(4)}
                        </div>
                      ) : null;
                    })()}
                  </div>
                  {activeOrder.riderName && activeOrder.riderPhone && (
                    <a
                      href={`tel:${activeOrder.riderPhone}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100 hover:bg-neutral-50 dark:hover:bg-neutral-800 shrink-0"
                    >
                      <Phone className="w-3.5 h-3.5 text-[#24963F]" />
                      Call Rider
                    </a>
                  )}
                </div>

                <div className="pt-2.5 border-t border-neutral-200 dark:border-neutral-700 flex items-start gap-2 text-xs text-neutral-600 dark:text-neutral-400">
                  <MapPin className="w-3.5 h-3.5 text-brand shrink-0 mt-0.5" />
                  <span>{activeOrder.deliveryAddress}</span>
                </div>

                <div className="pt-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowDispatchLogs((s) => !s)}
                    className="text-[11px] font-semibold text-brand hover:underline cursor-pointer"
                  >
                    {showDispatchLogs ? "Hide assignment timeline" : "View assignment timeline"}
                  </button>
                </div>

                {showDispatchLogs && <AssignmentLogsList orderId={activeOrder.id} />}
              </div>

              <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-3">
                <h4 className="text-xs font-bold text-neutral-500 dark:text-neutral-400">
                  Order Receipt
                </h4>
                <div className="space-y-2">
                  {(activeOrder.items || []).map((/** @type {any} */ item, /** @type {number} */ idx) => <div
    key={`${item.itemId}_${idx}`}
    className="flex items-start justify-between text-xs gap-2"
  >
                      <div className="flex items-start gap-2 min-w-0">
                        <VegBadge isVeg={item.isVeg} size="sm" />
                        <div className="min-w-0">
                          <div className="text-[#1C1C1C] dark:text-neutral-200 font-medium truncate">
                            {item.quantity} × {item.name}
                          </div>
                          {item.customizationSummary && (
                            <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                              {item.customizationSummary}
                            </div>
                          )}
                        </div>
                      </div>
                      <span className="font-semibold text-[#1C1C1C] dark:text-neutral-100 tabular-nums shrink-0">
                        {formatCurrency(item.price * item.quantity)}
                      </span>
                    </div>)}
                </div>

                <div className="pt-2.5 border-t border-neutral-100 dark:border-neutral-800 space-y-1 text-xs text-neutral-600 dark:text-neutral-400">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span className="tabular-nums">{formatCurrency(activeOrder.subtotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Delivery &amp; GST</span>
                    <span className="tabular-nums">
                      {formatCurrency(activeOrder.deliveryFee + activeOrder.taxes)}
                    </span>
                  </div>
                  {activeOrder.discount > 0 && <div className="flex justify-between text-[#24963F] font-semibold">
                      <span>
                        Coupon Discount{activeOrder.couponCode ? ` (${activeOrder.couponCode})` : ""}
                      </span>
                      <span className="tabular-nums">-{formatCurrency(activeOrder.discount)}</span>
                    </div>}
                  <div className="pt-1.5 border-t border-neutral-100 dark:border-neutral-800 flex justify-between text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
                    <span>Total Paid</span>
                    <span className="tabular-nums">{formatCurrency(activeOrder.totalAmount)}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>;
};
export {
  LiveOrderTracker
};
