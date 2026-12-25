import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  CheckCheck,
  Package,
  ShieldCheck,
  Store,
  Truck
} from "lucide-react";
import { doc, serverTimestamp, setDoc, updateDoc } from "../utils/mongoDbClient";
import { db } from "../firebase";
import { syncEntityViaServer } from "../utils/mongoDbClient";

export async function createAppNotification({
  recipientUid = "",
  recipientRole = "admin",
  type = "system_update",
  title,
  message,
  orderId = "",
  restaurantId = "",
  actorUid
}) {
  if (!actorUid || !title || !message) return null;
  const id = `ntf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const payload = {
    ...(recipientUid ? { recipientUid: String(recipientUid).slice(0, 128) } : {}),
    recipientRole,
    type: String(type).slice(0, 50),
    title: String(title).slice(0, 120),
    message: String(message).slice(0, 320),
    ...(orderId ? { orderId: String(orderId).slice(0, 128) } : {}),
    ...(restaurantId ? { restaurantId: String(restaurantId).slice(0, 128) } : {}),
    isRead: false,
    actorUid: String(actorUid).slice(0, 128),
    createdAt: serverTimestamp()
  };
  try {
    await setDoc(doc(db, "notifications", id), payload);
    void syncEntityViaServer("notification", {
      id,
      ...payload,
      createdAtIso: new Date().toISOString()
    });
    return id;
  } catch {
    return null;
  }
}

function getNotificationIcon(type) {
  if (type.includes("dispatch") || type.includes("rider") || type.includes("delivery")) {
    return Truck;
  }
  if (type.includes("restaurant") || type.includes("account")) {
    return Store;
  }
  if (type.includes("approval") || type.includes("support")) {
    return ShieldCheck;
  }
  return Package;
}

function formatNotifTime(createdAt) {
  if (!createdAt) return "Just now";
  const ms =
    typeof createdAt?.toDate === "function"
      ? createdAt.toDate().getTime()
      : typeof createdAt?.seconds === "number"
        ? createdAt.seconds * 1000
        : 0;
  if (!ms) return "Just now";
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(new Date(ms));
}

export const NotificationsCenter = ({
  notifications = [],
  onSelectOrder,
  placement = "bottom-right"
}) => {
  const [open, setOpen] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const handleMarkRead = async (notif) => {
    if (!notif?.id || notif.isRead) return;
    try {
      await updateDoc(doc(db, "notifications", notif.id), { isRead: true });
    } catch {
    }
  };

  const handleMarkAllRead = async () => {
    const unread = notifications.filter((n) => !n.isRead).slice(0, 30);
    if (unread.length === 0) return;
    setMarkingAll(true);
    try {
      await Promise.all(
        unread.map((n) => updateDoc(doc(db, "notifications", n.id), { isRead: true }))
      );
    } catch {
    } finally {
      setMarkingAll(false);
    }
  };

  const popoverPositionClass =
    placement === "left-sidebar"
      ? "left-0 bottom-full mb-2"
      : "right-0 mt-2";

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Open notifications"
        aria-expanded={open}
        className="relative flex items-center justify-center w-9 h-9 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-[#1C1C1C] dark:text-neutral-100 transition-colors cursor-pointer"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-brand text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications feed"
          className={`absolute ${popoverPositionClass} w-80 sm:w-96 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 shadow-2xl z-50 overflow-hidden`}
        >
          <div className="px-4 py-3 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
                Notifications
              </h3>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
                {unreadCount} unread updates
              </p>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={markingAll}
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand hover:underline cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                {markingAll ? "Marking..." : "Mark all read"}
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800/80">
            {notifications.length === 0 ? (
              <div className="p-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                No notifications yet. Order updates, dispatch alerts, and replies appear here in real time.
              </div>
            ) : (
              notifications.slice(0, 25).map((n) => {
                const Icon = getNotificationIcon(n.type || "");
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      void handleMarkRead(n);
                      if (n.orderId && onSelectOrder) {
                        onSelectOrder(n.orderId);
                        setOpen(false);
                      }
                    }}
                    className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors cursor-pointer ${
                      n.isRead
                        ? "bg-white dark:bg-[#17191E] hover:bg-neutral-50 dark:hover:bg-[#1F2229]"
                        : "bg-red-50/40 dark:bg-red-950/15 hover:bg-red-50/70 dark:hover:bg-red-950/25"
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                        n.isRead
                          ? "bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400"
                          : "bg-brand/10 text-brand"
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#1C1C1C] dark:text-neutral-100 truncate">
                          {n.title}
                        </span>
                        <span className="text-[10px] text-neutral-400 dark:text-neutral-500 shrink-0 tabular-nums">
                          {formatNotifTime(n.createdAt)}
                        </span>
                      </div>
                      <p className="text-xs text-neutral-600 dark:text-neutral-400 line-clamp-2">
                        {n.message}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
