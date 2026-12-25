import { useEffect, useState } from "react";
import { ArrowRight, Bell, X } from "lucide-react";
import { getOrderStatusMeta } from "../utils/orderStatus";
import { formatCurrency } from "../utils/validation";

const NotificationCard = ({ notification, onTrackOrder, onDismiss }) => {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => {
      onDismiss(notification.id);
    }, 8500);
    return () => window.clearTimeout(timer);
  }, [notification.id, onDismiss, paused]);
  const meta = getOrderStatusMeta(notification.nextStatus);
  const Icon = meta.icon;
  const prevLabel = notification.previousStatus
    ? getOrderStatusMeta(notification.previousStatus).label
    : null;
  const shortOrderId = `#${notification.orderId.slice(-6).toUpperCase()}`;
  return <div
    onMouseEnter={() => setPaused(true)}
    onMouseLeave={() => setPaused(false)}
    className="pointer-events-auto w-full rounded-2xl bg-white/95 dark:bg-[#17191E]/95 backdrop-blur-md border border-neutral-200 dark:border-neutral-700/80 shadow-xl p-3.5 transition-all duration-200"
  >
      <div className="flex items-start gap-3">
        <div
    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${meta.iconBgClass}`}
  >
          <Icon className="w-5 h-5" />
        </div>

        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#1C1C1C] dark:text-neutral-100 leading-snug">
                {notification.customHeadline || meta.notificationHeadline}
              </p>
              <p className="text-xs text-neutral-600 dark:text-neutral-300 truncate">
                {notification.restaurantName}
                <span aria-hidden="true"> · </span>
                <span className="font-mono text-[11px]">{shortOrderId}</span>
              </p>
            </div>

            <button
    type="button"
    onClick={() => onDismiss(notification.id)}
    aria-label="Dismiss order notification"
    className="p-1 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 shrink-0 cursor-pointer"
  >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
            <span>
              {notification.customSubtitle
                ? notification.customSubtitle
                : prevLabel
                  ? `${prevLabel} \u2192 ${meta.label}`
                  : `Status: ${meta.label}`}
            </span>
            {["partner_assigned", "partner_reached", "picked_up", "out_for_delivery"].includes(notification.nextStatus) && notification.riderName && <>
                <span aria-hidden="true">·</span>
                <span>Rider: {notification.riderName}</span>
              </>}
            {notification.nextStatus !== "delivered" && notification.nextStatus !== "cancelled" && notification.etaMinutes > 0 && <>
                  <span aria-hidden="true">·</span>
                  <span>ETA {notification.etaMinutes} min</span>
                </>}
            {notification.nextStatus === "delivered" && notification.totalAmount > 0 && <>
                <span aria-hidden="true">·</span>
                <span>{formatCurrency(notification.totalAmount)}</span>
              </>}
          </div>

          <div className="pt-1 flex items-center justify-end gap-2">
            <button
    type="button"
    onClick={() => onTrackOrder(notification.orderId, notification.id)}
    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand hover:bg-brand-dark text-white text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
  >
              {notification.ctaLabel || (notification.nextStatus === "delivered" ? "View Order" : "Track Live")}
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>
    </div>;
};
const OrderStatusNotificationBanner = ({
  notifications,
  onTrackOrder,
  onDismiss,
  onDismissAll
}) => {
  if (notifications.length === 0) return null;
  return <section
    role="region"
    aria-live="polite"
    aria-label="Live order status updates"
    className="fixed top-20 right-4 left-4 sm:left-auto sm:w-[400px] z-[60] flex flex-col gap-2.5 pointer-events-none"
  >
      {notifications.length > 1 && <div className="flex justify-end pointer-events-auto">
          <button
    type="button"
    onClick={onDismissAll}
    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/95 dark:bg-[#17191E]/95 border border-neutral-200 dark:border-neutral-700 text-[11px] font-semibold text-neutral-700 dark:text-neutral-200 shadow-sm hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer"
  >
            <Bell className="w-3 h-3 text-brand" />
            Clear all ({notifications.length})
          </button>
        </div>}

      {notifications.slice(0, 3).map((notif) => <NotificationCard
    key={notif.id}
    notification={notif}
    onTrackOrder={onTrackOrder}
    onDismiss={onDismiss}
  />)}
    </section>;
};
export {
  OrderStatusNotificationBanner
};
