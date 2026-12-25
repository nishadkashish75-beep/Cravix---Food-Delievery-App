import { useEffect, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
  ArrowRight,
  Check,
  Clock,
  Copy,
  MapPin,
  Receipt,
  ShieldCheck,
  X
} from "lucide-react";
import { formatCurrency } from "../utils/validation";

function formatArrivalClock(etaMinutes) {
  const mins = Math.max(5, Number(etaMinutes) || 24);
  const etaDate = new Date(Date.now() + mins * 60 * 1000);
  return etaDate.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit"
  });
}

function OrderSuccessModal({ order, onClose, onTrackOrder, onBrowseRestaurants }) {
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    setCopiedId(false);
  }, [order?.orderId]);

  useEffect(() => {
    if (!order) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [order, onClose]);

  const handleCopyOrderId = async () => {
    if (!order?.orderId) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(order.orderId);
      }
      setCopiedId(true);
      window.setTimeout(() => {
        setCopiedId(false);
      }, 2000);
    } catch {
      setCopiedId(false);
    }
  };

  const isPaidOnline = order?.paymentStatus === "paid";
  const isScheduled = order?.deliveryType === "scheduled" && Boolean(order?.scheduledSlotLabel);
  const shortOrderId = order?.orderId ? order.orderId.slice(-8).toUpperCase() : "";
  const etaMinutes = Math.max(5, Math.round(Number(order?.etaMinutes) || 24));
  const arrivalTimeText = order ? formatArrivalClock(etaMinutes) : "";

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {order ? (
          <motion.div
            key={order.orderId}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                onClose();
              }
            }}
            className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[3px]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="order-success-title"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              transition={{ type: "spring", stiffness: 360, damping: 28, mass: 0.88 }}
              className="relative w-full max-w-md rounded-2xl overflow-hidden bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-[#F5F5F5] border border-neutral-200 dark:border-neutral-800 shadow-2xl"
            >
              {/* Close Button */}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close confirmation modal"
                className="absolute top-4 right-4 z-10 w-9 h-9 rounded-full flex items-center justify-center text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-900 dark:hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                <X className="w-4 h-4" />
              </button>

              {/* Top Animated Confirmation Emblem */}
              <div className="px-6 pt-8 pb-5 text-center border-b border-neutral-100 dark:border-neutral-800/80">
                <div className="relative mx-auto w-16 h-16 flex items-center justify-center">
                  {/* Single celebratory ring expansion on mount */}
                  <motion.span
                    aria-hidden="true"
                    initial={{ scale: 0.7, opacity: 0.55 }}
                    animate={{ scale: 1.55, opacity: 0 }}
                    transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1], delay: 0.14 }}
                    className="absolute inset-0 rounded-full bg-[#24963F]/25"
                  />
                  <motion.div
                    initial={{ scale: 0.5, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: "spring", stiffness: 420, damping: 22, delay: 0.05 }}
                    className="relative w-16 h-16 rounded-full bg-[#24963F] text-white flex items-center justify-center shadow-lg shadow-[#24963F]/25"
                  >
                    <svg
                      className="w-8 h-8"
                      viewBox="0 0 24 24"
                      fill="none"
                      aria-hidden="true"
                    >
                      <motion.path
                        d="M5 12.5L9.5 17L19 7.5"
                        stroke="currentColor"
                        strokeWidth="2.75"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        initial={{ pathLength: 0, opacity: 0 }}
                        animate={{ pathLength: 1, opacity: 1 }}
                        transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1], delay: 0.22 }}
                      />
                    </svg>
                  </motion.div>
                </div>

                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1], delay: 0.18 }}
                  className="mt-4"
                >
                  <p className="text-xs font-semibold text-[#24963F] dark:text-emerald-400 flex items-center justify-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>
                      {isPaidOnline
                        ? `Payment Verified via ${order.paymentGateway || "Razorpay"}`
                        : "Order Received · Cash on Delivery"}
                    </span>
                  </p>
                  <h2
                    id="order-success-title"
                    className="mt-1.5 font-display text-2xl font-bold tracking-tight text-neutral-900 dark:text-white"
                  >
                    {isPaidOnline ? "Payment Successful!" : "Order Confirmed!"}
                  </h2>
                  <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-400 max-w-xs mx-auto leading-relaxed">
                    {isScheduled
                      ? `Scheduled with ${order.restaurantName}. Your kitchen prep will be timed for your selected slot.`
                      : `${order.restaurantName} has received your order and is preparing your food now.`}
                  </p>
                </motion.div>
              </div>

              {/* Order ID & Estimated Delivery Highlight Strip */}
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1], delay: 0.25 }}
                className="px-6 py-5 space-y-4"
              >
                <div className="grid grid-cols-2 gap-3">
                  {/* Order ID Cell */}
                  <div className="rounded-xl bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200/80 dark:border-neutral-800 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                        Order ID
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyOrderId}
                        aria-label="Copy full order ID"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 hover:text-brand dark:hover:text-[#FF6B77] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand rounded"
                      >
                        {copiedId ? (
                          <>
                            <Check className="w-3 h-3 text-[#24963F]" />
                            <span className="text-[#24963F] dark:text-emerald-400">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                    <p
                      className="mt-1.5 font-mono text-base font-bold tabular-nums text-neutral-900 dark:text-white tracking-tight truncate"
                      title={order.orderId}
                    >
                      #{shortOrderId}
                    </p>
                  </div>

                  {/* Estimated Delivery Time Cell */}
                  <div className="rounded-xl bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200/80 dark:border-neutral-800 p-3.5">
                    <div className="flex items-center gap-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                      <Clock className="w-3 h-3 text-brand" />
                      <span>{isScheduled ? "Scheduled Slot" : "Est. Delivery"}</span>
                    </div>
                    {isScheduled ? (
                      <p className="mt-1.5 text-sm font-bold text-neutral-900 dark:text-white leading-snug">
                        {order.scheduledSlotLabel}
                      </p>
                    ) : (
                      <div className="mt-1.5">
                        <p className="text-base font-bold tabular-nums text-neutral-900 dark:text-white leading-tight">
                          ~{etaMinutes} mins
                        </p>
                        <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 tabular-nums">
                          By {arrivalTimeText}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Clean Receipt & Delivery Details */}
                <div className="divide-y divide-neutral-100 dark:divide-neutral-800/80 border-t border-b border-neutral-100 dark:border-neutral-800/80 text-xs">
                  <div className="py-2.5 flex items-center justify-between gap-3">
                    <span className="text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
                      <Receipt className="w-3.5 h-3.5 text-neutral-400" />
                      <span>
                        {isPaidOnline ? "Amount Paid" : "Amount Payable"}
                        {order.itemCount ? ` · ${order.itemCount} ${order.itemCount === 1 ? "item" : "items"}` : ""}
                      </span>
                    </span>
                    <span className="font-bold text-sm tabular-nums text-neutral-900 dark:text-white">
                      {formatCurrency(order.totalAmount)}
                    </span>
                  </div>

                  {order.discount > 0 ? (
                    <div className="py-2.5 flex items-center justify-between gap-3">
                      <span className="text-[#24963F] font-semibold">
                        Coupon Savings{order.couponCode ? ` (${order.couponCode})` : ""}
                      </span>
                      <span className="font-bold text-[#24963F] tabular-nums">
                        -{formatCurrency(order.discount)}
                      </span>
                    </div>
                  ) : null}

                  <div className="py-2.5 flex items-center justify-between gap-3">
                    <span className="text-neutral-500 dark:text-neutral-400">Payment</span>
                    <span className="font-medium text-neutral-800 dark:text-neutral-200 text-right truncate max-w-[230px]">
                      {order.paymentSummary || order.paymentMethod}
                      {order.paymentId ? ` · ${order.paymentId.slice(-10)}` : ""}
                    </span>
                  </div>

                  {order.deliveryAddress ? (
                    <div className="py-2.5 flex items-start justify-between gap-3">
                      <span className="text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5 shrink-0">
                        <MapPin className="w-3.5 h-3.5 text-neutral-400" />
                        <span>Delivering to</span>
                      </span>
                      <span className="font-medium text-neutral-800 dark:text-neutral-200 text-right line-clamp-2">
                        {order.deliveryAddress}
                      </span>
                    </div>
                  ) : null}
                </div>

                {/* Primary & Secondary Actions */}
                <div className="pt-1 flex flex-col sm:flex-row gap-2.5">
                  <button
                    type="button"
                    onClick={() => onTrackOrder(order.orderId)}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-brand hover:bg-brand-dark text-white text-sm font-bold shadow-sm transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-brand"
                  >
                    <span>Track Live Order</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={onBrowseRestaurants}
                    className="inline-flex items-center justify-center px-4 py-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1F2229] hover:bg-neutral-50 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-200 text-sm font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  >
                    Explore More
                  </button>
                </div>
              </motion.div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </MotionConfig>
  );
}

export { OrderSuccessModal };
