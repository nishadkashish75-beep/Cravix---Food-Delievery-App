import {
  Bike,
  CheckCircle2,
  ChefHat,
  MapPin,
  PackageCheck,
  PackageOpen,
  Radar,
  Receipt,
  ShoppingBag,
  UserCheck,
  XCircle
} from "lucide-react";

const ORDER_STATUS_ORDER = [
  "placed",
  "confirmed",
  "finding_partner",
  "partner_assigned",
  "partner_reached",
  "preparing",
  "ready_for_pickup",
  "picked_up",
  "out_for_delivery",
  "delivered",
  "cancelled"
];

const ORDER_STATUS_META = {
  placed: {
    key: "placed",
    label: "Order Placed",
    shortLabel: "Placed",
    subtitle: "Order sent to restaurant kitchen",
    notificationHeadline: "New order placed",
    progress: 0.08,
    defaultEtaMins: 30,
    colorClass: "text-amber-600 dark:text-amber-400",
    pillClass: "bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800",
    iconBgClass: "bg-neutral-100 dark:bg-neutral-800 text-[#1C1C1C] dark:text-neutral-100",
    icon: Receipt
  },
  confirmed: {
    key: "confirmed",
    label: "Restaurant Accepted",
    shortLabel: "Accepted",
    subtitle: "Restaurant accepted & started preparing",
    notificationHeadline: "Restaurant accepted your order",
    progress: 0.2,
    defaultEtaMins: 26,
    colorClass: "text-[#24963F]",
    pillClass: "bg-emerald-50 dark:bg-emerald-950/40 text-[#24963F] border-emerald-200 dark:border-emerald-800",
    iconBgClass: "bg-emerald-500/12 text-[#24963F]",
    icon: CheckCircle2
  },
  finding_partner: {
    key: "finding_partner",
    label: "Finding Delivery Partner",
    shortLabel: "Finding Rider",
    subtitle: "Matching nearest online delivery partner via GPS",
    notificationHeadline: "Finding nearest delivery partner",
    progress: 0.34,
    defaultEtaMins: 24,
    colorClass: "text-sky-600 dark:text-sky-400",
    pillClass: "bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800",
    iconBgClass: "bg-sky-500/15 text-sky-600 dark:text-sky-400",
    icon: Radar
  },
  partner_assigned: {
    key: "partner_assigned",
    label: "Delivery Partner Assigned",
    shortLabel: "Assigned",
    subtitle: "Delivery partner accepted and heading to restaurant",
    notificationHeadline: "Delivery partner assigned",
    progress: 0.48,
    defaultEtaMins: 20,
    colorClass: "text-indigo-600 dark:text-indigo-400",
    pillClass: "bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800",
    iconBgClass: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400",
    icon: UserCheck
  },
  partner_reached: {
    key: "partner_reached",
    label: "Partner Reached Restaurant",
    shortLabel: "At Kitchen",
    subtitle: "Delivery partner arrived at the restaurant pickup counter",
    notificationHeadline: "Partner reached restaurant",
    progress: 0.6,
    defaultEtaMins: 16,
    colorClass: "text-blue-600 dark:text-blue-400",
    pillClass: "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800",
    iconBgClass: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
    icon: MapPin
  },
  preparing: {
    key: "preparing",
    label: "Preparing",
    shortLabel: "Preparing",
    subtitle: "Chef is freshly cooking your dishes",
    notificationHeadline: "Chef is preparing your meal",
    progress: 0.34,
    defaultEtaMins: 22,
    colorClass: "text-amber-600 dark:text-amber-400",
    pillClass: "bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800",
    iconBgClass: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
    icon: ChefHat
  },
  ready_for_pickup: {
    key: "ready_for_pickup",
    label: "Ready for Pickup",
    shortLabel: "Ready",
    subtitle: "Meal is packed and ready at kitchen counter",
    notificationHeadline: "Order is ready for pickup",
    progress: 0.6,
    defaultEtaMins: 16,
    colorClass: "text-blue-600 dark:text-blue-400",
    pillClass: "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800",
    iconBgClass: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
    icon: PackageOpen
  },
  picked_up: {
    key: "picked_up",
    label: "Order Picked Up",
    shortLabel: "Picked Up",
    subtitle: "Delivery partner collected your order",
    notificationHeadline: "Order picked up by rider",
    progress: 0.74,
    defaultEtaMins: 13,
    colorClass: "text-violet-600 dark:text-violet-400",
    pillClass: "bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800",
    iconBgClass: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
    icon: ShoppingBag
  },
  out_for_delivery: {
    key: "out_for_delivery",
    label: "Out for Delivery",
    shortLabel: "On the Way",
    subtitle: "Rider is on the way to your doorstep",
    notificationHeadline: "Order is out for delivery",
    progress: 0.88,
    defaultEtaMins: 8,
    colorClass: "text-brand",
    pillClass: "bg-brand/10 dark:bg-brand/20 text-brand border-brand/30",
    iconBgClass: "bg-brand/12 text-brand",
    icon: Bike
  },
  delivered: {
    key: "delivered",
    label: "Delivered",
    shortLabel: "Delivered",
    subtitle: "Order handed over safely",
    notificationHeadline: "Order delivered — enjoy your meal",
    progress: 1,
    defaultEtaMins: 0,
    colorClass: "text-[#24963F]",
    pillClass: "bg-[#24963F]/10 dark:bg-[#24963F]/20 text-[#24963F] border-[#24963F]/30",
    iconBgClass: "bg-emerald-500/15 text-[#24963F]",
    icon: PackageCheck
  },
  cancelled: {
    key: "cancelled",
    label: "Cancelled",
    shortLabel: "Cancelled",
    subtitle: "This order was cancelled",
    notificationHeadline: "Order was cancelled",
    progress: 0,
    defaultEtaMins: 0,
    colorClass: "text-neutral-500 dark:text-neutral-400",
    pillClass: "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700",
    iconBgClass: "bg-neutral-200/80 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300",
    icon: XCircle
  }
};

const ORDER_WORKFLOW_STEPS = [
  ORDER_STATUS_META.placed,
  ORDER_STATUS_META.confirmed,
  ORDER_STATUS_META.finding_partner,
  ORDER_STATUS_META.partner_assigned,
  ORDER_STATUS_META.partner_reached,
  ORDER_STATUS_META.picked_up,
  ORDER_STATUS_META.out_for_delivery,
  ORDER_STATUS_META.delivered
];

const NEXT_FORWARD_STATUS = {
  placed: "confirmed",
  confirmed: "finding_partner",
  finding_partner: "partner_assigned",
  partner_assigned: "partner_reached",
  partner_reached: "picked_up",
  preparing: "ready_for_pickup",
  ready_for_pickup: "picked_up",
  picked_up: "out_for_delivery",
  out_for_delivery: "delivered"
};

const TERMINAL_ORDER_STATUSES = new Set(["delivered", "cancelled"]);

function getOrderStatusMeta(status) {
  return ORDER_STATUS_META[status] || ORDER_STATUS_META.placed;
}

function getOrderStepIndex(status) {
  if (status === "preparing") return 2;
  if (status === "ready_for_pickup") return 4;
  const idx = ORDER_WORKFLOW_STEPS.findIndex((step) => step.key === status);
  return idx === -1 ? 0 : idx;
}

function getOrderRouteProgress(status) {
  return ORDER_STATUS_META[status]?.progress ?? 0.08;
}

function isOrderTerminal(status) {
  return TERMINAL_ORDER_STATUSES.has(status);
}

function NEXT_FORWARD_TRANSITIONS_LOOKUP(currentStatus) {
  return NEXT_FORWARD_STATUS[currentStatus] || null;
}

function canRoleTransitionOrder({
  order,
  nextStatus,
  userUid,
  accountRole,
  isAdmin,
  ownedRestaurantIds = null
}) {
  if (!order || !nextStatus) {
    return { allowed: false, reason: "Missing order or target status." };
  }
  const currentStatus = order.status;
  if (!ORDER_STATUS_ORDER.includes(nextStatus)) {
    return { allowed: false, reason: "Invalid order status." };
  }
  if (currentStatus === nextStatus) {
    return { allowed: false, reason: "Order is already in this stage." };
  }
  if (isOrderTerminal(currentStatus)) {
    return {
      allowed: false,
      reason: `Orders marked ${getOrderStatusMeta(currentStatus).label} cannot be changed.`
    };
  }

  if (isAdmin || accountRole === "admin") {
    const validNext = NEXT_FORWARD_TRANSITIONS_LOOKUP(currentStatus);
    if (
      nextStatus === validNext ||
      nextStatus === "cancelled" ||
      (currentStatus === "placed" && ["confirmed", "finding_partner", "preparing", "ready_for_pickup"].includes(nextStatus)) ||
      (currentStatus === "confirmed" && ["finding_partner", "preparing", "ready_for_pickup"].includes(nextStatus)) ||
      (currentStatus === "finding_partner" && ["preparing", "ready_for_pickup"].includes(nextStatus)) ||
      (currentStatus === "partner_assigned" && ["preparing", "ready_for_pickup", "picked_up"].includes(nextStatus)) ||
      (currentStatus === "partner_reached" && ["preparing", "ready_for_pickup", "picked_up"].includes(nextStatus)) ||
      (currentStatus === "preparing" && ["partner_reached", "picked_up", "finding_partner"].includes(nextStatus)) ||
      (currentStatus === "ready_for_pickup" && ["partner_reached", "finding_partner"].includes(nextStatus)) ||
      (currentStatus === "picked_up" && nextStatus === "delivered") ||
      (["placed", "confirmed", "finding_partner", "partner_assigned", "partner_reached", "preparing", "ready_for_pickup"].includes(currentStatus) &&
        nextStatus === "partner_assigned")
    ) {
      return { allowed: true };
    }
    return {
      allowed: false,
      reason: `Invalid transition: ${getOrderStatusMeta(currentStatus).label} must advance to ${getOrderStatusMeta(validNext).label} next (or Cancelled).`
    };
  }

  if (accountRole === "restaurant") {
    const ownedSet =
      ownedRestaurantIds instanceof Set
        ? ownedRestaurantIds
        : Array.isArray(ownedRestaurantIds)
          ? new Set(ownedRestaurantIds)
          : null;
    const ownsKitchen = Boolean(
      userUid &&
        (order.restaurantOwnerId === userUid ||
          (ownedSet && order.restaurantId && ownedSet.has(order.restaurantId)))
    );
    if (!ownsKitchen) {
      return { allowed: false, reason: "Only the assigned restaurant owner can update kitchen status." };
    }
    if (currentStatus === "placed" && ["confirmed", "finding_partner", "cancelled"].includes(nextStatus)) {
      return { allowed: true };
    }
    if (currentStatus === "confirmed" && ["finding_partner", "preparing", "ready_for_pickup", "cancelled"].includes(nextStatus)) {
      return { allowed: true };
    }
    if (currentStatus === "finding_partner") {
      if (["preparing", "ready_for_pickup"].includes(nextStatus)) {
        return { allowed: true };
      }
      if (nextStatus === "cancelled" && !order.riderUid) {
        return { allowed: true };
      }
    }
    if (["partner_assigned", "partner_reached"].includes(currentStatus) && ["preparing", "ready_for_pickup"].includes(nextStatus)) {
      return { allowed: true };
    }
    if (currentStatus === "preparing") {
      if (["ready_for_pickup", "finding_partner"].includes(nextStatus)) {
        return { allowed: true };
      }
      if (nextStatus === "cancelled" && !order.riderUid) {
        return { allowed: true };
      }
    }
    return {
      allowed: false,
      reason: "Restaurant partners can accept orders, update kitchen prep, and trigger delivery dispatch."
    };
  }

  if (accountRole === "delivery_partner") {
    if (!userUid) {
      return { allowed: false, reason: "Delivery partner authentication required." };
    }
    if (
      ["confirmed", "finding_partner", "preparing", "ready_for_pickup"].includes(currentStatus) &&
      nextStatus === "partner_assigned"
    ) {
      if (order.riderUid && order.riderUid !== "") {
        return { allowed: false, reason: "This order is already assigned to another delivery partner." };
      }
      const offerUid = String(order.pendingOfferRiderUid || "");
      const offerExpired = Number(order.offerExpiresAtMs || 0) > 0 && Date.now() >= Number(order.offerExpiresAtMs);
      const canClaim =
        !offerUid ||
        offerUid === userUid ||
        offerUid.startsWith("dp_seed_") ||
        order.assignmentStatus === "no_partner_available" ||
        offerExpired;
      if (!canClaim) {
        return { allowed: false, reason: "This delivery offer belongs to another partner right now." };
      }
      return { allowed: true };
    }
    if (["partner_assigned", "preparing", "ready_for_pickup"].includes(currentStatus) && nextStatus === "partner_reached") {
      if (order.riderUid !== userUid) {
        return { allowed: false, reason: "Only the assigned delivery partner can confirm arrival." };
      }
      return { allowed: true };
    }
    if (["partner_assigned", "partner_reached", "preparing"].includes(currentStatus) && nextStatus === "picked_up") {
      if (order.riderUid !== userUid) {
        return { allowed: false, reason: "Only the assigned delivery partner can mark order picked up." };
      }
      return { allowed: true };
    }
    if (currentStatus === "ready_for_pickup" && nextStatus === "picked_up") {
      if (order.riderUid && order.riderUid !== userUid) {
        return { allowed: false, reason: "Another delivery partner is assigned to this order." };
      }
      return { allowed: true };
    }
    if (currentStatus === "picked_up" && nextStatus === "out_for_delivery") {
      if (order.riderUid !== userUid) {
        return { allowed: false, reason: "Another delivery partner is assigned to this order." };
      }
      return { allowed: true };
    }
    if (["picked_up", "out_for_delivery"].includes(currentStatus) && nextStatus === "delivered") {
      if (order.riderUid !== userUid) {
        return { allowed: false, reason: "Only the assigned delivery partner can complete delivery." };
      }
      return { allowed: true };
    }
    return {
      allowed: false,
      reason: "Delivery partners can accept orders and advance Accepted → At Kitchen → Picked Up → Out for Delivery → Delivered."
    };
  }

  if (userUid && order.userId === userUid && currentStatus === "placed" && nextStatus === "cancelled") {
    return { allowed: true };
  }
  return {
    allowed: false,
    reason: "You are not authorized to change this order status."
  };
}

function getAuthorizedNextTransitions({
  order,
  userUid,
  accountRole,
  isAdmin,
  ownedRestaurantIds = null
}) {
  if (!order || isOrderTerminal(order.status)) return [];
  const actions = [];
  let forward = NEXT_FORWARD_TRANSITIONS_LOOKUP(order.status);
  if (
    accountRole === "restaurant" &&
    !isAdmin &&
    ["finding_partner", "partner_assigned", "partner_reached"].includes(order.status)
  ) {
    forward = "preparing";
  } else if (
    accountRole === "delivery_partner" &&
    !isAdmin &&
    order.riderUid === userUid &&
    order.status === "preparing"
  ) {
    forward = "partner_reached";
  }
  if (forward) {
    const check = canRoleTransitionOrder({
      order,
      nextStatus: forward,
      userUid,
      accountRole,
      isAdmin,
      ownedRestaurantIds
    });
    if (check.allowed) {
      const meta = getOrderStatusMeta(forward);
      actions.push({
        status: forward,
        label: meta.label,
        kind: "advance",
        defaultEtaMins: meta.defaultEtaMins
      });
    }
  }
  const cancelCheck = canRoleTransitionOrder({
    order,
    nextStatus: "cancelled",
    userUid,
    accountRole,
    isAdmin,
    ownedRestaurantIds
  });
  if (cancelCheck.allowed) {
    actions.push({
      status: "cancelled",
      label: "Cancelled",
      kind: "cancel",
      defaultEtaMins: 0
    });
  }
  return actions;
}

const VALID_ORDER_FIELD_KEYS = new Set([
  "userId", "customerName", "restaurantId", "restaurantOwnerId", "restaurantName", "restaurantLocality",
  "deliveryCity", "deliveryAddress", "customerPhone", "items", "subtotal",
  "deliveryFee", "taxes", "discount", "couponCode", "couponTitle", "totalAmount", "paymentMethod",
  "paymentGateway", "paymentStatus", "paymentId", "paymentSummary",
  "status", "assignmentStatus", "assignmentMode", "pendingOfferRiderUid", "pendingOfferRiderName",
  "pendingOfferDistanceKm", "offerExpiresAtMs", "rejectedRiderUids", "estimatedDistanceKm",
  "riderUid", "riderName", "riderPhone", "etaMinutes",
  "assignedAt", "reachedRestaurantAt", "pickedUpAt", "deliveredAt",
  "restaurantLat", "restaurantLng", "deliveryLat", "deliveryLng",
  "deliveryType", "scheduledFor", "scheduledSlotLabel",
  "rating", "review", "reviewedAt",
  "distributionId", "distributionStatus",
  "deliveryOtp", "rejectionReason", "prepTimeMins", "tipAmount", "bonusAmount",
  "orderId", "createdAtIso",
  "createdAt", "updatedAt"
]);

function isTimestampLikeValue(val) {
  return Boolean(
    val &&
      typeof val === "object" &&
      typeof val.toDate === "function"
  );
}

function isValidOrderDocId(val) {
  return typeof val === "string" && val.length >= 1 && val.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(val);
}

function isFiniteNumInRange(val, min, max) {
  return typeof val === "number" && Number.isFinite(val) && val >= min && val <= max;
}

function isExistingOrderSchemaValid(data) {
  if (!data || typeof data !== "object") return false;
  for (const key of Object.keys(data)) {
    if (!VALID_ORDER_FIELD_KEYS.has(key)) return false;
  }
  const required = [
    "userId", "customerName", "restaurantId", "restaurantName", "restaurantLocality",
    "deliveryCity", "deliveryAddress", "customerPhone", "items", "subtotal",
    "deliveryFee", "taxes", "discount", "totalAmount", "paymentMethod",
    "status", "riderName", "riderPhone", "etaMinutes", "createdAt", "updatedAt"
  ];
  for (const key of required) {
    if (!(key in data)) return false;
  }
  if (!isTimestampLikeValue(data.createdAt) || !isTimestampLikeValue(data.updatedAt)) return false;
  if (!isValidOrderDocId(data.userId) || !isValidOrderDocId(data.restaurantId)) return false;
  if (typeof data.customerName !== "string" || data.customerName.length < 1 || data.customerName.length > 100) return false;
  if ("restaurantOwnerId" in data && (typeof data.restaurantOwnerId !== "string" || data.restaurantOwnerId.length > 128)) return false;
  if (typeof data.restaurantName !== "string" || data.restaurantName.length < 1 || data.restaurantName.length > 100) return false;
  if (typeof data.restaurantLocality !== "string" || data.restaurantLocality.length < 1 || data.restaurantLocality.length > 80) return false;
  if (typeof data.deliveryCity !== "string" || data.deliveryCity.length < 1 || data.deliveryCity.length > 60) return false;
  if (typeof data.deliveryAddress !== "string" || data.deliveryAddress.length < 5 || data.deliveryAddress.length > 240) return false;
  if (typeof data.customerPhone !== "string" || data.customerPhone.length < 7 || data.customerPhone.length > 20) return false;
  if (!Array.isArray(data.items) || data.items.length < 1 || data.items.length > 20) return false;
  const firstItem = data.items[0];
  if (!firstItem || typeof firstItem !== "object" || typeof firstItem.name !== "string" || typeof firstItem.price !== "number" || typeof firstItem.quantity !== "number") return false;
  if (!isFiniteNumInRange(data.subtotal, 0, 500000)) return false;
  if (!isFiniteNumInRange(data.deliveryFee, 0, 5000)) return false;
  if (!isFiniteNumInRange(data.taxes, 0, 50000)) return false;
  if (!isFiniteNumInRange(data.discount, 0, 50000)) return false;
  if ("couponCode" in data && (typeof data.couponCode !== "string" || data.couponCode.length < 3 || data.couponCode.length > 32)) return false;
  if ("couponTitle" in data && (typeof data.couponTitle !== "string" || data.couponTitle.length > 80)) return false;
  if (!isFiniteNumInRange(data.totalAmount, 1, 500000)) return false;
  if (!["UPI", "Card", "Cash on Delivery"].includes(data.paymentMethod)) return false;
  if ("paymentGateway" in data && !["Razorpay", "COD"].includes(data.paymentGateway)) return false;
  if ("paymentStatus" in data && !["paid", "cod_pending"].includes(data.paymentStatus)) return false;
  if ("paymentId" in data && (typeof data.paymentId !== "string" || data.paymentId.length > 80)) return false;
  if ("paymentSummary" in data && (typeof data.paymentSummary !== "string" || data.paymentSummary.length > 100)) return false;
  if (!ORDER_STATUS_ORDER.includes(data.status)) return false;
  if ("assignmentStatus" in data && !["unassigned", "offering", "assigned", "no_partner_available", "manual_assigned"].includes(data.assignmentStatus)) return false;
  if ("assignmentMode" in data && !["auto", "manual"].includes(data.assignmentMode)) return false;
  if ("pendingOfferRiderUid" in data && (typeof data.pendingOfferRiderUid !== "string" || data.pendingOfferRiderUid.length > 128)) return false;
  if ("pendingOfferRiderName" in data && (typeof data.pendingOfferRiderName !== "string" || data.pendingOfferRiderName.length > 80)) return false;
  if ("pendingOfferDistanceKm" in data && !isFiniteNumInRange(data.pendingOfferDistanceKm, 0, 500)) return false;
  if ("offerExpiresAtMs" in data && (typeof data.offerExpiresAtMs !== "number" || !Number.isFinite(data.offerExpiresAtMs) || data.offerExpiresAtMs < 0)) return false;
  if ("rejectedRiderUids" in data && (!Array.isArray(data.rejectedRiderUids) || data.rejectedRiderUids.length > 25)) return false;
  if ("estimatedDistanceKm" in data && !isFiniteNumInRange(data.estimatedDistanceKm, 0, 500)) return false;
  if ("riderUid" in data && (typeof data.riderUid !== "string" || data.riderUid.length > 128)) return false;
  if (typeof data.riderName !== "string" || data.riderName.length > 80) return false;
  if (typeof data.riderPhone !== "string" || data.riderPhone.length > 20) return false;
  if (!isFiniteNumInRange(data.etaMinutes, 0, 180)) return false;
  for (const tsKey of ["assignedAt", "reachedRestaurantAt", "pickedUpAt", "deliveredAt", "reviewedAt"]) {
    if (tsKey in data && !isTimestampLikeValue(data[tsKey])) return false;
  }
  if ("restaurantLat" in data && !isFiniteNumInRange(data.restaurantLat, -90, 90)) return false;
  if ("restaurantLng" in data && !isFiniteNumInRange(data.restaurantLng, -180, 180)) return false;
  if ("deliveryLat" in data && !isFiniteNumInRange(data.deliveryLat, -90, 90)) return false;
  if ("deliveryLng" in data && !isFiniteNumInRange(data.deliveryLng, -180, 180)) return false;
  if ("deliveryType" in data && !["immediate", "scheduled"].includes(data.deliveryType)) return false;
  if ("scheduledFor" in data && (typeof data.scheduledFor !== "string" || data.scheduledFor.length < 10 || data.scheduledFor.length > 40)) return false;
  if ("scheduledSlotLabel" in data && (typeof data.scheduledSlotLabel !== "string" || data.scheduledSlotLabel.length < 3 || data.scheduledSlotLabel.length > 80)) return false;
  if ("rating" in data && (!Number.isInteger(data.rating) || data.rating < 1 || data.rating > 5)) return false;
  if ("review" in data && (typeof data.review !== "string" || data.review.length > 300)) return false;
  if ("distributionId" in data && (typeof data.distributionId !== "string" || data.distributionId.length > 128)) return false;
  if ("distributionStatus" in data && !["pending", "distributed", "cod_pending", "voided"].includes(data.distributionStatus)) return false;
  if ("deliveryOtp" in data && (typeof data.deliveryOtp !== "string" || !/^[0-9]{4}$/.test(data.deliveryOtp))) return false;
  if ("rejectionReason" in data && (typeof data.rejectionReason !== "string" || data.rejectionReason.length > 240)) return false;
  if ("prepTimeMins" in data && !isFiniteNumInRange(data.prepTimeMins, 5, 120)) return false;
  if ("tipAmount" in data && !isFiniteNumInRange(data.tipAmount, 0, 5000)) return false;
  if ("bonusAmount" in data && !isFiniteNumInRange(data.bonusAmount, 0, 5000)) return false;
  return true;
}

function buildSanitizedOrderPayload(existingOrder, patch = {}, timestampFallback) {
  const merged = { ...(existingOrder || {}), ...(patch || {}) };
  const clampNum = (val, min, max, fallback) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };
  const cleanStr = (val, maxLen, fallback = "") => {
    const s = String(val ?? "").trim();
    return (s || fallback).slice(0, maxLen);
  };
  const rawAddress = cleanStr(merged.deliveryAddress, 240, "Delivery Address");
  const safeAddress = rawAddress.length >= 5 ? rawAddress : `${rawAddress} Area`.slice(0, 240);
  const rawPhone = cleanStr(merged.customerPhone, 20, "9000000000");
  const safePhone = rawPhone.length >= 7 ? rawPhone : "9000000000";
  const rawItems = Array.isArray(merged.items) && merged.items.length > 0 ? merged.items.slice(0, 20) : [{ name: "Order Item", price: Math.max(1, Number(merged.totalAmount) || 100), quantity: 1 }];
  const safeItems = rawItems.map((it) => ({
    ...(it && typeof it === "object" ? it : {}),
    name: cleanStr(it?.name, 100, "Dish"),
    price: clampNum(it?.price, 0, 500000, 100),
    quantity: Math.max(1, Math.round(clampNum(it?.quantity, 1, 100, 1)))
  }));
  const safePaymentMethod = ["UPI", "Card", "Cash on Delivery"].includes(merged.paymentMethod)
    ? merged.paymentMethod
    : "UPI";
  const safeStatus = ORDER_STATUS_ORDER.includes(merged.status) ? merged.status : "placed";
  const out = {
    userId: isValidOrderDocId(merged.userId) ? merged.userId : "unknown_customer",
    customerName: cleanStr(merged.customerName, 100, "Customer"),
    restaurantId: isValidOrderDocId(merged.restaurantId) ? merged.restaurantId : "unknown_restaurant",
    restaurantName: cleanStr(merged.restaurantName, 100, "Cravix Kitchen"),
    restaurantLocality: cleanStr(merged.restaurantLocality, 80, "Central"),
    deliveryCity: cleanStr(merged.deliveryCity, 60, "Bengaluru"),
    deliveryAddress: safeAddress,
    customerPhone: safePhone,
    items: safeItems,
    subtotal: clampNum(merged.subtotal, 0, 500000, 0),
    deliveryFee: clampNum(merged.deliveryFee, 0, 5000, 0),
    taxes: clampNum(merged.taxes, 0, 50000, 0),
    discount: clampNum(merged.discount, 0, 50000, 0),
    totalAmount: clampNum(merged.totalAmount, 1, 500000, 1),
    paymentMethod: safePaymentMethod,
    status: safeStatus,
    riderName: cleanStr(merged.riderName, 80, ""),
    riderPhone: cleanStr(merged.riderPhone, 20, ""),
    etaMinutes: clampNum(merged.etaMinutes, 0, 180, 20),
    createdAt: isTimestampLikeValue(existingOrder?.createdAt)
      ? existingOrder.createdAt
      : timestampFallback,
    updatedAt: patch.updatedAt || timestampFallback
  };
  if (typeof merged.restaurantOwnerId === "string" && merged.restaurantOwnerId.trim()) {
    out.restaurantOwnerId = merged.restaurantOwnerId.trim().slice(0, 128);
  }
  if (typeof merged.couponCode === "string" && merged.couponCode.trim().length >= 3) {
    out.couponCode = merged.couponCode.trim().slice(0, 32);
  }
  if (typeof merged.couponTitle === "string" && merged.couponTitle.trim()) {
    out.couponTitle = merged.couponTitle.trim().slice(0, 80);
  }
  if (["Razorpay", "COD"].includes(merged.paymentGateway)) {
    out.paymentGateway = merged.paymentGateway;
  }
  if (["paid", "cod_pending"].includes(merged.paymentStatus)) {
    out.paymentStatus = merged.paymentStatus;
  } else if (merged.paymentStatus === "completed") {
    out.paymentStatus = "paid";
  }
  if (typeof merged.paymentId === "string" && merged.paymentId) {
    out.paymentId = merged.paymentId.slice(0, 80);
  }
  if (typeof merged.paymentSummary === "string" && merged.paymentSummary) {
    out.paymentSummary = merged.paymentSummary.slice(0, 100);
  }
  if (["unassigned", "offering", "assigned", "no_partner_available", "manual_assigned"].includes(merged.assignmentStatus)) {
    out.assignmentStatus = merged.assignmentStatus;
  }
  if (["auto", "manual"].includes(merged.assignmentMode)) {
    out.assignmentMode = merged.assignmentMode;
  }
  if (typeof merged.pendingOfferRiderUid === "string") {
    out.pendingOfferRiderUid = merged.pendingOfferRiderUid.slice(0, 128);
  }
  if (typeof merged.pendingOfferRiderName === "string") {
    out.pendingOfferRiderName = merged.pendingOfferRiderName.slice(0, 80);
  }
  if (typeof merged.pendingOfferDistanceKm === "number" && Number.isFinite(merged.pendingOfferDistanceKm)) {
    out.pendingOfferDistanceKm = clampNum(merged.pendingOfferDistanceKm, 0, 500, 0);
  }
  if (typeof merged.offerExpiresAtMs === "number" && Number.isFinite(merged.offerExpiresAtMs) && merged.offerExpiresAtMs >= 0) {
    out.offerExpiresAtMs = merged.offerExpiresAtMs;
  }
  if (Array.isArray(merged.rejectedRiderUids)) {
    out.rejectedRiderUids = merged.rejectedRiderUids.slice(-25).map((u) => String(u).slice(0, 128));
  }
  if (typeof merged.estimatedDistanceKm === "number" && Number.isFinite(merged.estimatedDistanceKm)) {
    out.estimatedDistanceKm = clampNum(merged.estimatedDistanceKm, 0, 500, 0);
  }
  if (typeof merged.riderUid === "string") {
    out.riderUid = merged.riderUid.slice(0, 128);
  }
  for (const tsKey of ["assignedAt", "reachedRestaurantAt", "pickedUpAt", "deliveredAt", "reviewedAt"]) {
    if (tsKey in patch && patch[tsKey] !== undefined) {
      out[tsKey] = patch[tsKey];
    } else if (isTimestampLikeValue(merged[tsKey])) {
      out[tsKey] = merged[tsKey];
    }
  }
  if (typeof merged.restaurantLat === "number" && Number.isFinite(merged.restaurantLat)) {
    out.restaurantLat = clampNum(merged.restaurantLat, -90, 90, 12.9716);
  }
  if (typeof merged.restaurantLng === "number" && Number.isFinite(merged.restaurantLng)) {
    out.restaurantLng = clampNum(merged.restaurantLng, -180, 180, 77.5946);
  }
  if (typeof merged.deliveryLat === "number" && Number.isFinite(merged.deliveryLat)) {
    out.deliveryLat = clampNum(merged.deliveryLat, -90, 90, 12.9716);
  }
  if (typeof merged.deliveryLng === "number" && Number.isFinite(merged.deliveryLng)) {
    out.deliveryLng = clampNum(merged.deliveryLng, -180, 180, 77.5946);
  }
  if (["immediate", "scheduled"].includes(merged.deliveryType)) {
    out.deliveryType = merged.deliveryType;
  }
  if (typeof merged.scheduledFor === "string" && merged.scheduledFor.trim().length >= 10) {
    out.scheduledFor = merged.scheduledFor.trim().slice(0, 40);
  }
  if (typeof merged.scheduledSlotLabel === "string" && merged.scheduledSlotLabel.trim().length >= 3) {
    out.scheduledSlotLabel = merged.scheduledSlotLabel.trim().slice(0, 80);
  }
  if (typeof merged.rating === "number" && Number.isFinite(merged.rating) && merged.rating >= 1 && merged.rating <= 5) {
    out.rating = Math.round(merged.rating);
  }
  if (typeof merged.review === "string") {
    out.review = merged.review.slice(0, 300);
  }
  if (typeof merged.distributionId === "string" && merged.distributionId.trim()) {
    out.distributionId = merged.distributionId.trim().slice(0, 128);
  }
  if (["pending", "distributed", "cod_pending", "voided"].includes(merged.distributionStatus)) {
    out.distributionStatus = merged.distributionStatus;
  }
  if (typeof merged.deliveryOtp === "string" && /^[0-9]{4}$/.test(merged.deliveryOtp)) {
    out.deliveryOtp = merged.deliveryOtp;
  }
  if (typeof merged.rejectionReason === "string" && merged.rejectionReason.trim()) {
    out.rejectionReason = merged.rejectionReason.trim().slice(0, 240);
  }
  if (typeof merged.prepTimeMins === "number" && Number.isFinite(merged.prepTimeMins)) {
    out.prepTimeMins = clampNum(merged.prepTimeMins, 5, 120, 20);
  }
  if (typeof merged.tipAmount === "number" && Number.isFinite(merged.tipAmount)) {
    out.tipAmount = clampNum(merged.tipAmount, 0, 5000, 0);
  }
  if (typeof merged.bonusAmount === "number" && Number.isFinite(merged.bonusAmount)) {
    out.bonusAmount = clampNum(merged.bonusAmount, 0, 5000, 0);
  }
  return out;
}

export {
  buildSanitizedOrderPayload,
  canRoleTransitionOrder,
  getAuthorizedNextTransitions,
  getOrderRouteProgress,
  getOrderStatusMeta,
  getOrderStepIndex,
  isExistingOrderSchemaValid,
  isOrderTerminal,
  NEXT_FORWARD_STATUS,
  ORDER_STATUS_META,
  ORDER_STATUS_ORDER,
  ORDER_WORKFLOW_STEPS
};
