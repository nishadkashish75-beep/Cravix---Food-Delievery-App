import { useEffect, useMemo, useState } from "react";
import { doc, getDoc } from "../utils/mongoDbClient";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Clock,
  CreditCard,
  Lock,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Smartphone,
  Tag,
  Trash2,
  X,
  Zap
} from "lucide-react";
import { db } from "../firebase";
import {
  computeOrderBillBreakdown,
  formatCouponBenefit,
  normalizeCouponCode,
  validateCouponForOrder
} from "../utils/couponHelpers";
import { hasCustomizableOptions } from "../utils/customizationHelpers";
import {
  createClientSandboxSession,
  detectCardBrand,
  formatCardNumber,
  formatExpiry,
  safeParseJsonResponse,
  UPI_APPS,
  UPI_SUFFIXES,
  validateCardInputs,
  validateUpiId
} from "../utils/paymentHelpers";
import { formatCurrency } from "../utils/validation";
import { DishCustomizationModal } from "./DishCustomizationModal";
import { FoodImage } from "./FoodImage";
import { RazorpayCheckoutModal } from "./RazorpayCheckoutModal";
import { VegBadge } from "./VegBadge";
function formatTime12h(hours24, mins) {
  const period = hours24 >= 12 ? "PM" : "AM";
  const h12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${h12}:${String(mins).padStart(2, "0")} ${period}`;
}
function toTimeInputValue(hours24, mins) {
  return `${String(hours24).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}
function buildDeliverySlots(nowMs) {
  const now = new Date(nowMs);
  const minTodayMs = nowMs + 45 * 60 * 1e3;
  const makeSlot = (day, baseDate, hour, minute) => {
    const start = new Date(baseDate);
    start.setHours(hour, minute, 0, 0);
    const end = new Date(start.getTime() + 30 * 60 * 1e3);
    const dayText = day === "today" ? "Today" : "Tomorrow";
    const startText = formatTime12h(start.getHours(), start.getMinutes());
    const endText = formatTime12h(end.getHours(), end.getMinutes());
    return {
      id: `${day}_${toTimeInputValue(hour, minute)}`,
      day,
      timeValue: toTimeInputValue(hour, minute),
      iso: start.toISOString(),
      shortLabel: `${dayText}, ${startText}`,
      fullLabel: `${dayText}, ${startText} - ${endText}`
    };
  };
  const todayBase = new Date(now);
  todayBase.setHours(0, 0, 0, 0);
  const todaySlots = [];
  for (let hour = 8; hour <= 22; hour += 1) {
    for (const minute of [0, 30]) {
      if (hour === 22 && minute > 30) continue;
      const candidate = new Date(todayBase);
      candidate.setHours(hour, minute, 0, 0);
      if (candidate.getTime() >= minTodayMs) {
        todaySlots.push(makeSlot("today", todayBase, hour, minute));
      }
    }
  }
  const tomorrowBase = new Date(todayBase);
  tomorrowBase.setDate(tomorrowBase.getDate() + 1);
  const tomorrowTimes = [
    [9, 0],
    [11, 30],
    [12, 30],
    [13, 30],
    [16, 30],
    [18, 30],
    [19, 30],
    [20, 30],
    [21, 30],
    [22, 0]
  ];
  const tomorrowSlots = tomorrowTimes.map(
    ([h, m]) => makeSlot("tomorrow", tomorrowBase, h, m)
  );
  return { todaySlots: todaySlots.slice(0, 8), tomorrowSlots };
}
function extractReadableError(err) {
  const raw = err instanceof Error ? err.message : "Unable to place order. Please try again.";
  if (raw.trim().startsWith("{")) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed.error) {
        const lower = String(parsed.error).toLowerCase();
        if (lower.includes("permission")) {
          if (!parsed.authInfo?.userId) {
            return "Your sign-in session expired. Please sign out and sign in again, then retry.";
          }
          if (String(parsed.path || "").startsWith("coupons/")) {
            return "This promo coupon could not be redeemed right now. Remove the coupon or try again.";
          }
          return "Could not confirm order due to account status or order validation rules. Check your delivery details or sign in again.";
        }
        return parsed.error;
      }
    } catch {
    }
  }
  return raw;
}
const CartDrawer = ({
  isOpen,
  onClose,
  cart,
  restaurant,
  location,
  user,
  savedAddresses,
  coupons = [],
  onUpdateQuantity,
  onUpdateCustomizations,
  onClearCart,
  onSignIn,
  onPlaceOrder
}) => {
  const [selectedAddressId, setSelectedAddressId] = useState("custom");
  const [customStreet, setCustomStreet] = useState("");
  const [phone, setPhone] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("UPI");
  const [deliveryType, setDeliveryType] = useState("immediate");
  const [scheduleDay, setScheduleDay] = useState("today");
  const [selectedSlotId, setSelectedSlotId] = useState("");
  const [useCustomTime, setUseCustomTime] = useState(false);
  const [customTime, setCustomTime] = useState("19:30");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [razorpaySession, setRazorpaySession] = useState(null);
  const [pendingCheckout, setPendingCheckout] = useState(null);
  const [inlineUpiMode, setInlineUpiMode] = useState("app");
  const [inlineUpiApp, setInlineUpiApp] = useState("GPay");
  const [inlineUpiId, setInlineUpiId] = useState("");
  const [inlineCardNumber, setInlineCardNumber] = useState("");
  const [inlineCardExpiry, setInlineCardExpiry] = useState("");
  const [inlineCardCvv, setInlineCardCvv] = useState("");
  const [inlineCardName, setInlineCardName] = useState("");
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponError, setCouponError] = useState(null);
  const [validatingCoupon, setValidatingCoupon] = useState(false);
  const [editingCartEntry, setEditingCartEntry] = useState(null);
  const { todaySlots, tomorrowSlots } = useMemo(
    () => buildDeliverySlots(Date.now()),
    [isOpen, deliveryType]
  );
  useEffect(() => {
    if (savedAddresses.length > 0 && selectedAddressId === "custom" && !customStreet) {
      setSelectedAddressId(savedAddresses[0].id);
      setPhone(savedAddresses[0].phone);
    } else if (selectedAddressId !== "custom" && !savedAddresses.some((a) => a.id === selectedAddressId)) {
      setSelectedAddressId(savedAddresses.length > 0 ? savedAddresses[0].id : "custom");
    }
  }, [savedAddresses, selectedAddressId, customStreet]);
  useEffect(() => {
    if (scheduleDay === "today" && todaySlots.length === 0) {
      setScheduleDay("tomorrow");
      return;
    }
    const daySlots = scheduleDay === "today" ? todaySlots : tomorrowSlots;
    if (daySlots.length > 0 && !daySlots.some((s) => s.id === selectedSlotId)) {
      setSelectedSlotId(daySlots[0].id);
      setCustomTime(daySlots[0].timeValue);
    }
  }, [scheduleDay, todaySlots, tomorrowSlots, selectedSlotId]);
  useEffect(() => {
    if (!isOpen || cart.length === 0) {
      setInlineCardNumber("");
      setInlineCardExpiry("");
      setInlineCardCvv("");
      setInlineCardName("");
      setErrorMsg(null);
      setCouponError(null);
      if (cart.length === 0) {
        setAppliedCoupon(null);
        setCouponInput("");
      }
    }
  }, [isOpen, cart.length]);
  if (!isOpen) return null;
  const subtotal = cart.reduce(
    (sum, entry) => sum + Number(entry.unitPrice ?? entry.item.price) * entry.quantity,
    0
  );
  const {
    deliveryFee,
    discount,
    taxes,
    totalAmount,
    couponValidation
  } = computeOrderBillBreakdown({ subtotal, appliedCoupon });
  const activeCouponsList = coupons.filter((c) => c && c.isActive !== false);
  const selectedAddressObj = savedAddresses.find((a) => a.id === selectedAddressId);
  const activeDaySlots = scheduleDay === "today" ? todaySlots : tomorrowSlots;
  const resolveScheduledDetails = () => {
    if (!useCustomTime) {
      const slot = activeDaySlots.find((s) => s.id === selectedSlotId) || activeDaySlots[0];
      if (!slot) {
        return {
          iso: "",
          shortLabel: "",
          fullLabel: "",
          error: "Please select a delivery time slot for your scheduled order."
        };
      }
      return {
        iso: slot.iso,
        shortLabel: slot.shortLabel,
        fullLabel: slot.fullLabel,
        error: null
      };
    }
    const [hStr, mStr] = customTime.split(":");
    const hours = Number(hStr);
    const mins = Number(mStr);
    if (!Number.isFinite(hours) || !Number.isFinite(mins)) {
      return {
        iso: "",
        shortLabel: "",
        fullLabel: "",
        error: "Please choose a valid time for scheduled delivery."
      };
    }
    const target = /* @__PURE__ */ new Date();
    target.setHours(0, 0, 0, 0);
    if (scheduleDay === "tomorrow") {
      target.setDate(target.getDate() + 1);
    }
    target.setHours(hours, mins, 0, 0);
    const minAllowedMs = Date.now() + 30 * 60 * 1e3;
    if (target.getTime() < minAllowedMs) {
      return {
        iso: "",
        shortLabel: "",
        fullLabel: "",
        error: "Scheduled delivery time must be at least 30 minutes from now."
      };
    }
    const end = new Date(target.getTime() + 30 * 60 * 1e3);
    const dayText = scheduleDay === "today" ? "Today" : "Tomorrow";
    const startText = formatTime12h(target.getHours(), target.getMinutes());
    const endText = formatTime12h(end.getHours(), end.getMinutes());
    return {
      iso: target.toISOString(),
      shortLabel: `${dayText}, ${startText}`,
      fullLabel: `${dayText}, ${startText} - ${endText}`,
      error: null
    };
  };
  const scheduledPreview = deliveryType === "scheduled" ? resolveScheduledDetails() : null;
  const handleCheckout = async (e) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!user) {
      onSignIn();
      return;
    }
    const finalAddress = selectedAddressObj ? `${selectedAddressObj.street}, ${selectedAddressObj.locality}, ${selectedAddressObj.city}` : `${customStreet.trim()}, ${location.locality}, ${location.city}`;
    const finalPhone = (selectedAddressObj ? selectedAddressObj.phone : phone).trim();
    if (!selectedAddressObj && customStreet.trim().length < 5) {
      setErrorMsg("Please enter your flat, building, and street address (at least 5 characters).");
      return;
    }
    if (finalAddress.trim().length < 5) {
      setErrorMsg("Please provide a complete delivery address.");
      return;
    }
    if (finalPhone.length < 7) {
      setErrorMsg("Please enter a valid 10-digit contact phone number.");
      return;
    }
    let scheduledPayload;
    if (deliveryType === "scheduled") {
      const resolved = resolveScheduledDetails();
      if (resolved.error) {
        setErrorMsg(resolved.error);
        return;
      }
      scheduledPayload = {
        scheduledFor: resolved.iso,
        scheduledSlotLabel: resolved.fullLabel
      };
    }
    if (paymentMethod === "UPI" && inlineUpiMode === "id" && !validateUpiId(inlineUpiId)) {
      setErrorMsg("Please enter a valid UPI ID (example: aarav@okhdfcbank) or select a UPI app.");
      return;
    }
    const inlineCardDigits = inlineCardNumber.replace(/\D/g, "");
    let prefilledCardSummary = null;
    if (paymentMethod === "Card") {
      const cardErr = validateCardInputs({
        cardDigits: inlineCardDigits,
        cardExpiry: inlineCardExpiry,
        cardCvv: inlineCardCvv,
        cardName: inlineCardName
      });
      if (cardErr) {
        setErrorMsg(cardErr);
        return;
      }
      prefilledCardSummary = {
        brand: detectCardBrand(inlineCardDigits),
        last4: inlineCardDigits.slice(-4)
      };
    }

    const couponCheckoutFields = couponValidation.valid && appliedCoupon
      ? {
          couponCode: appliedCoupon.code,
          couponTitle: appliedCoupon.title || formatCouponBenefit(appliedCoupon)
        }
      : {
          couponCode: "",
          couponTitle: ""
        };
    setSubmitting(true);
    if (paymentMethod === "Cash on Delivery") {
      try {
        await onPlaceOrder({
          deliveryAddress: finalAddress,
          customerPhone: finalPhone,
          paymentMethod: "Cash on Delivery",
          paymentGateway: "COD",
          paymentStatus: "cod_pending",
          paymentSummary: "Cash on Delivery",
          deliveryType,
          ...couponCheckoutFields,
          ...scheduledPayload || {}
        });
      } catch (err) {
        setErrorMsg(extractReadableError(err));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    try {
      let sessionData = null;
      try {
        const res = await fetch("/api/payments/razorpay/create-order", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            amount: totalAmount,
            paymentMethod,
            receipt: `crx_${Date.now()}`
          })
        });
        const parsed = await safeParseJsonResponse(res);
        if (parsed.isJson) {
          if (!res.ok || !parsed.data?.orderId) {
            throw new Error(parsed.data?.error || "Unable to launch Razorpay checkout.");
          }
          sessionData = parsed.data;
        }
      } catch (networkOrApiErr) {
        if (networkOrApiErr instanceof Error && !networkOrApiErr.message.includes("Failed to fetch")) {
          throw networkOrApiErr;
        }
      }

      if (!sessionData) {
        sessionData = createClientSandboxSession(totalAmount);
      }

      setPendingCheckout({
        deliveryAddress: finalAddress,
        customerPhone: finalPhone,
        deliveryType,
        ...couponCheckoutFields,
        prefilledCardSummary,
        prefilledUpi: paymentMethod === "UPI" ? { mode: inlineUpiMode, app: inlineUpiApp, upiId: inlineUpiId.trim() } : null,
        ...scheduledPayload || {}
      });
      // Wipe raw inline card credentials once masked summary is prepared
      setInlineCardNumber("");
      setInlineCardExpiry("");
      setInlineCardCvv("");
      setInlineCardName("");
      setRazorpaySession(sessionData);
    } catch (err) {
      setErrorMsg(extractReadableError(err));
    } finally {
      setSubmitting(false);
    }
  };
  const handleApplyCouponCode = async (rawCode) => {
    const code = normalizeCouponCode(rawCode ?? couponInput);
    setCouponError(null);
    if (!code) {
      setCouponError("Enter a promo coupon code.");
      return;
    }
    if (!user) {
      setCouponError("Sign in to validate and redeem promo coupons.");
      return;
    }
    setValidatingCoupon(true);
    try {
      const snap = await getDoc(doc(db, "coupons", code));
      if (!snap.exists()) {
        setAppliedCoupon(null);
        setCouponError(`Coupon "${code}" was not found.`);
        return;
      }
      const couponRecord = { id: snap.id, ...snap.data() };
      const result = validateCouponForOrder(couponRecord, subtotal);
      if (!result.valid) {
        setAppliedCoupon(null);
        setCouponError(result.reason);
        return;
      }
      setAppliedCoupon(result.coupon);
      setCouponInput(result.coupon.code);
      setCouponError(null);
    } catch (err) {
      setCouponError(
        err instanceof Error && err.message
          ? err.message
          : "Unable to validate coupon right now."
      );
    } finally {
      setValidatingCoupon(false);
    }
  };
  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setCouponInput("");
    setCouponError(null);
  };
  const handleRazorpayVerified = async (paymentResult) => {
    const checkoutSnapshot = pendingCheckout;
    setRazorpaySession(null);
    setPendingCheckout(null);
    if (!checkoutSnapshot) return;
    const { prefilledCardSummary: _c, prefilledUpi: _u, ...orderCheckoutFields } = checkoutSnapshot;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onPlaceOrder({
        ...orderCheckoutFields,
        paymentMethod: paymentResult.paymentMethod,
        paymentGateway: paymentResult.paymentGateway,
        paymentStatus: paymentResult.paymentStatus,
        paymentId: paymentResult.paymentId,
        paymentSummary: paymentResult.paymentSummary
      });
    } catch (err) {
      setErrorMsg(extractReadableError(err));
    } finally {
      setSubmitting(false);
    }
  };
  const inlineCardDigitsPreview = inlineCardNumber.replace(/\D/g, "");
  const inlineCardBrandPreview = detectCardBrand(inlineCardDigitsPreview);
  return <>
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Cart and Checkout"
    >
      <div className="w-full max-w-md bg-white dark:bg-[#17191E] border-l border-transparent dark:border-neutral-800 h-full flex flex-col shadow-2xl">
        {
    /* Drawer Header */
  }
        <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-brand" />
            <h2 className="text-lg font-bold text-[#1C1C1C] dark:text-neutral-100">Your Order Bag</h2>
          </div>
          <div className="flex items-center gap-2">
            {cart.length > 0 && <button
    type="button"
    onClick={onClearCart}
    title="Clear bag"
    className="p-2 rounded-lg text-neutral-400 hover:text-brand hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
  >
                <Trash2 className="w-4 h-4" />
              </button>}
            <button
    type="button"
    onClick={onClose}
    aria-label="Close cart"
    className="p-2 rounded-lg text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
  >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {
    /* Cart Content */
  }
        {cart.length === 0 ? <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
            <div className="w-16 h-16 rounded-2xl bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center">
              <ShoppingBag className="w-8 h-8 text-neutral-400" />
            </div>
            <h3 className="text-base font-bold text-[#1C1C1C] dark:text-neutral-100">
              Your food bag is empty
            </h3>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 max-w-xs">
              Explore restaurants in {location.locality}, {location.city} and add dishes to start ordering.
            </p>
            <button
    type="button"
    onClick={onClose}
    className="px-5 py-2.5 rounded-xl bg-brand text-white text-xs font-bold hover:bg-brand-dark cursor-pointer"
  >
              Browse Restaurants
            </button>
          </div> : <form onSubmit={handleCheckout} className="flex-1 flex flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {
    /* Restaurant summary */
  }
              {restaurant && <div className="flex items-center gap-3 p-3 rounded-xl bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200/80 dark:border-neutral-800">
                  <div className="w-12 h-12 rounded-lg overflow-hidden shrink-0">
                    <FoodImage
    src={restaurant.imageUrl}
    alt={restaurant.name}
    className="w-full h-full object-cover"
  />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100 truncate">
                      {restaurant.name}
                    </h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                      {restaurant.locality}, {restaurant.city} · ETA {restaurant.deliveryTimeMins} mins
                    </p>
                  </div>
                </div>}

              {
    /* Line Items */
  }
              <div className="divide-y divide-neutral-100 dark:divide-neutral-800 border border-neutral-200 dark:border-neutral-800 rounded-xl px-3.5">
                {cart.map((entry) => {
                  const { item, quantity } = entry;
                  const lineId = entry.cartLineId || item.id;
                  const unitPrice = Number(entry.unitPrice ?? item.price);
                  const canCustomize = Boolean(onUpdateCustomizations && hasCustomizableOptions(item));
                  return <div key={lineId} className="py-3 flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-lg overflow-hidden bg-neutral-100 dark:bg-neutral-800 shrink-0 mt-0.5">
                        <FoodImage
    src={item.imageUrl}
    alt={item.name}
    className="w-full h-full object-cover"
  />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <VegBadge isVeg={item.isVeg} size="sm" />
                          <span className="text-sm font-semibold text-[#1C1C1C] dark:text-neutral-100 truncate">
                            {item.name}
                          </span>
                        </div>
                        {entry.customizationSummary && (
                          <p className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-snug mt-0.5">
                            {entry.customizationSummary}
                          </p>
                        )}
                        <div className="flex items-center gap-2.5 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums mt-0.5">
                          <span>{formatCurrency(unitPrice)} each</span>
                          {canCustomize && (
                            <button
                              type="button"
                              onClick={() => setEditingCartEntry(entry)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand hover:underline cursor-pointer"
                            >
                              <SlidersHorizontal className="w-3 h-3" />
                              Customize
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0 mt-0.5">
                      <div className="inline-flex items-center border border-brand/40 bg-brand/[0.06] dark:bg-brand/10 rounded-lg">
                        <button
    type="button"
    onClick={() => onUpdateQuantity(lineId, -1)}
    aria-label={`Remove one ${item.name}`}
    className="px-2 py-1 text-brand hover:bg-brand/10 cursor-pointer"
  >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="px-2 text-xs font-bold text-brand tabular-nums">
                          {quantity}
                        </span>
                        <button
    type="button"
    onClick={() => onUpdateQuantity(lineId, 1)}
    aria-label={`Add one ${item.name}`}
    className="px-2 py-1 text-brand hover:bg-brand/10 cursor-pointer"
  >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                      <span className="w-14 text-right text-sm font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
                        {formatCurrency(unitPrice * quantity)}
                      </span>
                    </div>
                  </div>;
                })}
              </div>

              {
    /* Delivery Timing: Immediate vs Scheduled */
  }
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-neutral-700 dark:text-neutral-300">
                    Delivery Timing
                  </h4>
                  {deliveryType === "scheduled" && scheduledPreview && !scheduledPreview.error && <span className="text-[11px] font-semibold text-[#24963F]">
                      {scheduledPreview.shortLabel}
                    </span>}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
    type="button"
    onClick={() => {
      setDeliveryType("immediate");
      setErrorMsg(null);
    }}
    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${deliveryType === "immediate" ? "border-brand bg-brand/[0.06] dark:bg-brand/10" : "border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-[#1F2229]"}`}
  >
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#1C1C1C] dark:text-neutral-100">
                      <Zap
    className={`w-3.5 h-3.5 ${deliveryType === "immediate" ? "text-brand" : "text-neutral-400"}`}
  />
                      Deliver Now
                    </div>
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 tabular-nums">
                      In ~{restaurant?.deliveryTimeMins || 25} mins
                    </div>
                  </button>

                  <button
    type="button"
    onClick={() => {
      setDeliveryType("scheduled");
      setErrorMsg(null);
    }}
    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${deliveryType === "scheduled" ? "border-brand bg-brand/[0.06] dark:bg-brand/10" : "border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-[#1F2229]"}`}
  >
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#1C1C1C] dark:text-neutral-100">
                      <CalendarClock
    className={`w-3.5 h-3.5 ${deliveryType === "scheduled" ? "text-brand" : "text-neutral-400"}`}
  />
                      Schedule Later
                    </div>
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                      Pick a time slot
                    </div>
                  </button>
                </div>

                {deliveryType === "scheduled" && <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200 dark:border-neutral-800 space-y-3">
                    {
    /* Day Switch */
  }
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1 p-1 bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-700 rounded-lg">
                        <button
    type="button"
    disabled={todaySlots.length === 0}
    onClick={() => setScheduleDay("today")}
    className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors disabled:opacity-40 cursor-pointer ${scheduleDay === "today" ? "bg-brand text-white" : "text-neutral-600 dark:text-neutral-300 hover:text-[#1C1C1C] dark:hover:text-white"}`}
  >
                          Today
                        </button>
                        <button
    type="button"
    onClick={() => setScheduleDay("tomorrow")}
    className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${scheduleDay === "tomorrow" ? "bg-brand text-white" : "text-neutral-600 dark:text-neutral-300 hover:text-[#1C1C1C] dark:hover:text-white"}`}
  >
                          Tomorrow
                        </button>
                      </div>

                      <button
    type="button"
    onClick={() => setUseCustomTime((v) => !v)}
    className="text-[11px] font-semibold text-brand hover:underline cursor-pointer"
  >
                        {useCustomTime ? "Choose preset slot" : "Pick custom time"}
                      </button>
                    </div>

                    {useCustomTime ? <div className="space-y-1.5">
                        <label
    htmlFor="scheduled-custom-time"
    className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 flex items-center gap-1.5"
  >
                          <Clock className="w-3.5 h-3.5 text-brand" />
                          Select exact delivery start time ({scheduleDay === "today" ? "Today" : "Tomorrow"})
                        </label>
                        <input
    id="scheduled-custom-time"
    type="time"
    value={customTime}
    onChange={(e) => {
      setCustomTime(e.target.value);
      setErrorMsg(null);
    }}
    className="w-full px-3 py-2 text-sm bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-brand tabular-nums"
  />
                        <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          30-minute delivery window starting at your chosen time (minimum 30 mins ahead).
                        </p>
                      </div> : <div className="grid grid-cols-2 gap-1.5 max-h-40 overflow-y-auto pr-0.5">
                        {activeDaySlots.map((slot) => {
    const isSelected = selectedSlotId === slot.id;
    return <button
      key={slot.id}
      type="button"
      onClick={() => {
        setSelectedSlotId(slot.id);
        setErrorMsg(null);
      }}
      className={`px-2.5 py-2 rounded-lg border text-[11px] font-semibold text-left transition-colors tabular-nums cursor-pointer ${isSelected ? "border-brand bg-brand/10 text-brand" : "border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#17191E] text-neutral-700 dark:text-neutral-300 hover:border-neutral-300 dark:hover:border-neutral-600"}`}
    >
                              {slot.fullLabel.replace(`${slot.day === "today" ? "Today" : "Tomorrow"}, `, "")}
                            </button>;
  })}
                      </div>}

                    {scheduledPreview && !scheduledPreview.error && <div className="text-[11px] text-neutral-600 dark:text-neutral-300 flex items-center gap-1.5 pt-1 border-t border-neutral-200/80 dark:border-neutral-700/80">
                        <CalendarClock className="w-3.5 h-3.5 text-[#24963F] shrink-0" />
                        <span>
                          Window:{" "}
                          <strong className="text-[#1C1C1C] dark:text-neutral-100">
                            {scheduledPreview.fullLabel}
                          </strong>
                        </span>
                      </div>}
                  </div>}
              </div>

              {
    /* Delivery Details */
  }
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-neutral-700 dark:text-neutral-300">
                    Delivery Address
                  </h4>
                  <span className="text-xs text-neutral-500 dark:text-neutral-400">
                    {location.locality}, {location.city}
                  </span>
                </div>

                {savedAddresses.length > 0 && <div className="space-y-2">
                    {savedAddresses.map((addr) => <label
    key={addr.id}
    className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${selectedAddressId === addr.id ? "border-brand bg-brand/[0.04] dark:bg-brand/10" : "border-neutral-200 dark:border-neutral-800"}`}
  >
                        <input
    type="radio"
    name="delivery-address"
    checked={selectedAddressId === addr.id}
    onChange={() => setSelectedAddressId(addr.id)}
    className="mt-0.5 accent-brand"
  />
                        <div className="min-w-0 text-xs">
                          <div className="font-bold text-[#1C1C1C] dark:text-neutral-100">
                            {addr.label}
                          </div>
                          <div className="text-neutral-600 dark:text-neutral-400">
                            {addr.street}, {addr.locality}, {addr.city}
                          </div>
                          <div className="text-neutral-500 dark:text-neutral-400 mt-0.5 tabular-nums">
                            Phone: {addr.phone}
                          </div>
                        </div>
                      </label>)}
                    <label
    className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${selectedAddressId === "custom" ? "border-brand bg-brand/[0.04] dark:bg-brand/10" : "border-neutral-200 dark:border-neutral-800"}`}
  >
                      <input
    type="radio"
    name="delivery-address"
    checked={selectedAddressId === "custom"}
    onChange={() => setSelectedAddressId("custom")}
    className="accent-brand"
  />
                      <span className="text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100">
                        Enter a different delivery address
                      </span>
                    </label>
                  </div>}

                {selectedAddressId === "custom" && <div className="space-y-2.5">
                    <div className="relative">
                      <MapPin className="w-4 h-4 text-neutral-400 absolute left-3 top-3" />
                      <input
    type="text"
    value={customStreet}
    onChange={(e) => setCustomStreet(e.target.value)}
    placeholder="Flat No, Building, Street Name"
    maxLength={180}
    className="w-full pl-9 pr-3 py-2.5 text-sm bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-brand"
  />
                    </div>
                    <input
    type="tel"
    value={phone}
    onChange={(e) => setPhone(e.target.value)}
    placeholder="10-digit mobile number"
    maxLength={20}
    className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-brand"
  />
                  </div>}
              </div>

              {
    /* Payment Method */
  }
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-neutral-700 dark:text-neutral-300">
                    Payment Method
                  </h4>
                  {(paymentMethod === "UPI" || paymentMethod === "Card") && <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2B83EA]">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Razorpay
                    </span>}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
    { id: "UPI", title: "UPI", sub: "GPay · PhonePe" },
    { id: "Card", title: "Card", sub: "Debit / Credit" },
    { id: "Cash on Delivery", title: "Cash", sub: "Pay on delivery" }
  ].map((method) => <button
    key={method.id}
    type="button"
    onClick={() => {
      setPaymentMethod(method.id);
      setErrorMsg(null);
    }}
    className={`py-2.5 px-2 rounded-xl border text-center transition-colors cursor-pointer ${paymentMethod === method.id ? "border-brand bg-brand/[0.08] text-brand" : "border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-[#1F2229]"}`}
  >
                      <div className="text-xs font-bold">{method.title}</div>
                      <div className="text-[10px] opacity-80 mt-0.5">{method.sub}</div>
                    </button>)}
                </div>
                {paymentMethod === "UPI" && <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#1F2229] border border-blue-200/80 dark:border-blue-900/60 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#1C1C1C] dark:text-neutral-100">
                        <Smartphone className="w-4 h-4 text-[#2B83EA]" />
                        <span>Razorpay UPI</span>
                      </div>
                      <div className="flex items-center gap-1 text-[11px]">
                        <button
                          type="button"
                          onClick={() => {
                            setInlineUpiMode("app");
                            setErrorMsg(null);
                          }}
                          className={`px-2 py-0.5 rounded-md font-semibold cursor-pointer ${inlineUpiMode === "app" ? "bg-[#2B83EA] text-white" : "bg-white dark:bg-[#17191E] text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700"}`}
                        >
                          UPI Apps
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setInlineUpiMode("id");
                            setErrorMsg(null);
                          }}
                          className={`px-2 py-0.5 rounded-md font-semibold cursor-pointer ${inlineUpiMode === "id" ? "bg-[#2B83EA] text-white" : "bg-white dark:bg-[#17191E] text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700"}`}
                        >
                          UPI ID
                        </button>
                      </div>
                    </div>

                    {inlineUpiMode === "app" ? <div className="grid grid-cols-2 gap-2">
                        {UPI_APPS.map((app) => <button
                          key={app.id}
                          type="button"
                          onClick={() => setInlineUpiApp(app.id)}
                          className={`p-2 rounded-lg border text-left flex items-center gap-2 transition-colors cursor-pointer ${inlineUpiApp === app.id ? "border-[#2B83EA] bg-[#2B83EA]/10" : "border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#17191E]"}`}
                        >
                            <span className={`w-6 h-6 rounded ${app.color} text-[10px] font-extrabold flex items-center justify-center shrink-0`}>
                              {app.badge}
                            </span>
                            <span className="text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100 truncate">
                              {app.label}
                            </span>
                          </button>)}
                      </div> : <div className="space-y-2">
                        <input
                          type="text"
                          value={inlineUpiId}
                          onChange={(e) => {
                            setInlineUpiId(e.target.value);
                            setErrorMsg(null);
                          }}
                          placeholder="Enter UPI ID (e.g. aarav@okhdfcbank)"
                          maxLength={60}
                          className="w-full px-3 py-2 text-xs bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-[#2B83EA]"
                        />
                        <div className="flex flex-wrap gap-1">
                          {UPI_SUFFIXES.map((suffix) => <button
                            key={suffix}
                            type="button"
                            onClick={() => {
                              const handle = inlineUpiId.split("@")[0] || (user?.displayName || "user").toLowerCase().replace(/[^a-z0-9]/g, "") || "cravix";
                              setInlineUpiId(`${handle}${suffix}`);
                              setErrorMsg(null);
                            }}
                            className="px-1.5 py-0.5 rounded bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-700 text-[10px] font-medium text-neutral-600 dark:text-neutral-300 cursor-pointer"
                          >
                              {suffix}
                            </button>)}
                        </div>
                      </div>}
                  </div>}
                {paymentMethod === "Card" && <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#1F2229] border border-blue-200/80 dark:border-blue-900/60 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#1C1C1C] dark:text-neutral-100">
                        <CreditCard className="w-4 h-4 text-[#2B83EA]" />
                        <span>Enter Debit / Credit Card Details</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setInlineCardNumber(formatCardNumber("4111111111111111"));
                            setInlineCardExpiry("12/28");
                            setInlineCardCvv("123");
                            setErrorMsg(null);
                          }}
                          className="px-1.5 py-0.5 rounded bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-700 text-[10px] font-semibold text-neutral-600 dark:text-neutral-300 hover:border-[#2B83EA] cursor-pointer"
                        >
                          Visa Test
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setInlineCardNumber(formatCardNumber("6070941234567895"));
                            setInlineCardExpiry("09/29");
                            setInlineCardCvv("456");
                            setErrorMsg(null);
                          }}
                          className="px-1.5 py-0.5 rounded bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-700 text-[10px] font-semibold text-neutral-600 dark:text-neutral-300 hover:border-[#2B83EA] cursor-pointer"
                        >
                          RuPay Test
                        </button>
                      </div>
                    </div>

                    <div className="relative">
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="cc-number"
                        aria-label="Card Number"
                        value={inlineCardNumber}
                        onChange={(e) => {
                          setInlineCardNumber(formatCardNumber(e.target.value));
                          setErrorMsg(null);
                        }}
                        placeholder="Card Number (e.g. 4111 1111 1111 1111)"
                        maxLength={19}
                        className="w-full pl-3 pr-20 py-2 text-xs font-mono bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-[#2B83EA]"
                      />
                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-[#2B83EA]">
                        {inlineCardDigitsPreview.length > 0 ? inlineCardBrandPreview : "VISA / RuPay"}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="cc-exp"
                        aria-label="Card Expiry MM/YY"
                        value={inlineCardExpiry}
                        onChange={(e) => {
                          setInlineCardExpiry(formatExpiry(e.target.value));
                          setErrorMsg(null);
                        }}
                        placeholder="MM/YY"
                        maxLength={5}
                        className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-[#2B83EA]"
                      />
                      <input
                        type="password"
                        inputMode="numeric"
                        autoComplete="cc-csc"
                        aria-label="Card CVV"
                        value={inlineCardCvv}
                        onChange={(e) => {
                          setInlineCardCvv(e.target.value.replace(/\D/g, "").slice(0, 4));
                          setErrorMsg(null);
                        }}
                        placeholder="CVV"
                        maxLength={4}
                        className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-[#2B83EA]"
                      />
                    </div>

                    <input
                      type="text"
                      autoComplete="cc-name"
                      aria-label="Cardholder / Account Holder Name"
                      value={inlineCardName}
                      onChange={(e) => {
                        setInlineCardName(e.target.value);
                        setErrorMsg(null);
                      }}
                      placeholder="Cardholder / Account Holder Name"
                      maxLength={80}
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-[#2B83EA]"
                    />

                    <div className="flex items-center gap-1.5 text-[10px] text-neutral-500 dark:text-neutral-400">
                      <Lock className="w-3 h-3 text-[#24963F] shrink-0" />
                      <span>Secured by Razorpay · Bank OTP verification opens on next step</span>
                    </div>
                  </div>}
              </div>

              {
    /* Discount Coupons (Firestore Validated) */
  }
              <div className="p-4 rounded-xl bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200/80 dark:border-neutral-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#1C1C1C] dark:text-neutral-100">
                    <Tag className="w-3.5 h-3.5 text-brand" />
                    <span>Apply Promo Coupon</span>
                  </div>
                  {appliedCoupon && couponValidation.valid && <span className="text-[11px] font-bold text-[#24963F] tabular-nums">
                      Saved {formatCurrency(discount)}
                    </span>}
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => {
                      setCouponInput(e.target.value.toUpperCase());
                      setCouponError(null);
                    }}
                    placeholder="Enter code (e.g. CRAVIX20)"
                    aria-label="Coupon code"
                    maxLength={32}
                    disabled={validatingCoupon}
                    className="flex-1 min-w-0 px-3 py-2 text-xs font-mono uppercase bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 placeholder:normal-case placeholder:font-sans placeholder:text-neutral-400 dark:placeholder:text-neutral-500 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-brand"
                  />
                  {appliedCoupon ? <button
                    type="button"
                    onClick={handleRemoveCoupon}
                    className="px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#17191E] text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 whitespace-nowrap cursor-pointer"
                  >
                      Remove
                    </button> : <button
                    type="button"
                    disabled={validatingCoupon || !couponInput.trim()}
                    onClick={() => handleApplyCouponCode(couponInput)}
                    className="px-3.5 py-2 rounded-lg bg-[#1C1C1C] dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-neutral-200 disabled:opacity-50 text-white dark:text-[#111318] text-xs font-bold whitespace-nowrap cursor-pointer"
                  >
                      {validatingCoupon ? "Checking..." : "Apply"}
                    </button>}
                </div>

                {couponError && <p className="flex items-start gap-1.5 text-[11px] font-semibold text-brand">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{couponError}</span>
                  </p>}

                {appliedCoupon && !couponValidation.valid && couponValidation.reason && <p className="flex items-start gap-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{couponValidation.reason}</span>
                  </p>}

                {appliedCoupon && couponValidation.valid && <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/70 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-[#24963F] font-mono">
                        {appliedCoupon.code} applied
                      </div>
                      <div className="text-[11px] text-neutral-600 dark:text-neutral-300 truncate">
                        {appliedCoupon.title || formatCouponBenefit(appliedCoupon)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleRemoveCoupon}
                      aria-label="Remove applied coupon"
                      className="p-1 text-neutral-500 hover:text-brand cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>}

                {activeCouponsList.length > 0 && <div className="space-y-1.5 pt-1">
                    <div className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                      Available Offers
                    </div>
                    <div className="space-y-1.5 max-h-36 overflow-y-auto pr-0.5">
                      {activeCouponsList.map((coupon) => {
                        const previewCheck = validateCouponForOrder(coupon, subtotal);
                        const isApplied = appliedCoupon?.code === coupon.code && couponValidation.valid;
                        return <div
                          key={coupon.code}
                          className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 text-xs ${isApplied ? "border-[#24963F] bg-emerald-50/70 dark:bg-emerald-950/25" : "border-neutral-200 dark:border-neutral-700/80 bg-white dark:bg-[#17191E]"}`}
                        >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono font-bold text-[#1C1C1C] dark:text-neutral-100">
                                  {coupon.code}
                                </span>
                                <span className="text-[11px] font-semibold text-[#24963F]">
                                  {formatCouponBenefit(coupon)}
                                </span>
                              </div>
                              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                                {previewCheck.valid
                                  ? coupon.description
                                  : previewCheck.reason}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={validatingCoupon || isApplied}
                              onClick={() => handleApplyCouponCode(coupon.code)}
                              className={`px-2.5 py-1 rounded-md text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer ${isApplied ? "bg-[#24963F] text-white" : "border border-brand/50 text-brand hover:bg-brand/10"}`}
                            >
                              {isApplied ? "Applied" : "Apply"}
                            </button>
                          </div>;
                      })}
                    </div>
                  </div>}
              </div>

              {
    /* Bill Summary */
  }
              <div className="p-4 rounded-xl bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200/80 dark:border-neutral-800 space-y-2 text-xs">
                <h4 className="font-bold text-[#1C1C1C] dark:text-neutral-100 mb-1">Bill Details</h4>
                <div className="flex justify-between text-neutral-600 dark:text-neutral-400">
                  <span>Item Total</span>
                  <span className="tabular-nums font-medium">{formatCurrency(subtotal)}</span>
                </div>
                <div className="flex justify-between text-neutral-600 dark:text-neutral-400">
                  <span>Delivery Fee</span>
                  <span className="tabular-nums font-medium">
                    {deliveryFee === 0 ? "FREE" : formatCurrency(deliveryFee)}
                  </span>
                </div>
                {discount > 0 && <div className="flex justify-between text-[#24963F] font-semibold">
                    <span>
                      Coupon Discount ({appliedCoupon?.code})
                    </span>
                    <span className="tabular-nums">-{formatCurrency(discount)}</span>
                  </div>}
                <div className="flex justify-between text-neutral-600 dark:text-neutral-400">
                  <span>GST &amp; Restaurant Charges</span>
                  <span className="tabular-nums font-medium">{formatCurrency(taxes)}</span>
                </div>
                <div className="pt-2 border-t border-neutral-200 dark:border-neutral-700 flex justify-between text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
                  <span>To Pay</span>
                  <span className="tabular-nums">{formatCurrency(totalAmount)}</span>
                </div>
              </div>

            </div>

            {
    /* Footer Checkout CTA */
  }
            <div className="p-4 border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#17191E] shrink-0 space-y-2.5">
              {errorMsg && <p role="alert" className="text-xs font-semibold text-brand bg-brand/10 px-3 py-2 rounded-xl">
                  {errorMsg}
                </p>}
              {!user ? <button
    type="button"
    onClick={onSignIn}
    className="w-full py-3.5 px-4 rounded-xl bg-brand hover:bg-brand-dark text-white text-sm font-bold transition-colors cursor-pointer"
  >
                  Login / Register to Place Order · {formatCurrency(totalAmount)}
                </button> : <button
    type="submit"
    disabled={submitting}
    className="w-full py-3.5 px-4 rounded-xl bg-brand hover:bg-brand-dark disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
  >
                  {paymentMethod === "Cash on Delivery" ? deliveryType === "scheduled" ? <CalendarClock className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  {submitting ? paymentMethod === "Cash on Delivery" ? deliveryType === "scheduled" ? "Scheduling Order..." : "Confirming Order..." : "Opening Razorpay..." : paymentMethod === "Cash on Delivery" ? deliveryType === "scheduled" ? `Schedule Order \xB7 ${formatCurrency(totalAmount)}` : `Place Order \xB7 ${formatCurrency(totalAmount)}` : deliveryType === "scheduled" ? `Schedule & Pay via Razorpay \xB7 ${formatCurrency(totalAmount)}` : `Pay via Razorpay \xB7 ${formatCurrency(totalAmount)}`}
                </button>}
            </div>
          </form>}
      </div>
    </div>
    <RazorpayCheckoutModal
      isOpen={Boolean(razorpaySession)}
      initialMethod={paymentMethod === "Card" ? "Card" : "UPI"}
      prefilledCardSummary={pendingCheckout?.prefilledCardSummary || null}
      prefilledUpi={pendingCheckout?.prefilledUpi || null}
      amount={totalAmount}
      restaurantName={restaurant?.name || "Cravix Kitchen"}
      customerName={user?.displayName || ""}
      customerEmail={user?.email || ""}
      customerPhone={pendingCheckout?.customerPhone || ""}
      orderData={razorpaySession}
      onClose={() => {
        setRazorpaySession(null);
        setPendingCheckout(null);
      }}
      onPaymentVerified={handleRazorpayVerified}
    />
    <DishCustomizationModal
      isOpen={Boolean(editingCartEntry)}
      item={editingCartEntry?.item || null}
      restaurant={restaurant}
      initialSelectedCustomizations={editingCartEntry?.selectedCustomizations || null}
      initialQuantity={editingCartEntry?.quantity || 1}
      mode="edit"
      onClose={() => setEditingCartEntry(null)}
      onConfirm={(payload) => {
        if (editingCartEntry && onUpdateCustomizations) {
          onUpdateCustomizations(editingCartEntry.cartLineId || editingCartEntry.item.id, payload);
        }
        setEditingCartEntry(null);
      }}
    />
  </>;
};
export {
  CartDrawer
};
