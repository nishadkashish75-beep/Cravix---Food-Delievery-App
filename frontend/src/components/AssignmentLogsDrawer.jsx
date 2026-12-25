import { useEffect, useState } from "react";
import { collection, onSnapshot, orderBy, query } from "../utils/mongoDbClient";
import { History } from "lucide-react";
import { db, isAbortError } from "../firebase";

const EVENT_LABELS = {
  auto_search_started: "Auto-dispatch started",
  offer_sent: "Offer sent to partner",
  offer_accepted: "Partner accepted delivery",
  offer_rejected: "Partner rejected request",
  offer_timeout: "Offer timed out (30s)",
  no_partner_available: "No eligible partner online — Admin alerted",
  manual_assigned: "Manually assigned by Admin",
  reassigned: "Reassigned by Admin",
  partner_reached: "Partner reached restaurant",
  picked_up: "Order picked up",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered safely"
};

function formatLogTime(ts) {
  if (!ts) return "Just now";
  let d = null;
  if (typeof ts === "object" && typeof ts.toDate === "function") {
    d = ts.toDate();
  } else if (typeof ts === "object" && "seconds" in ts) {
    d = new Date(Number(ts.seconds) * 1000);
  } else if (typeof ts === "string") {
    d = new Date(ts);
  }
  if (!d || Number.isNaN(d.getTime())) return "Just now";
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit"
  }).format(d);
}

const AssignmentLogsList = ({ orderId }) => {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    if (!orderId) return undefined;
    setLoading(true);
    setLoadError("");
    const logsRef = collection(db, "orders", orderId, "assignmentLogs");
    const q = query(logsRef, orderBy("createdAt", "asc"));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setLogs(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setLoading(false);
        setLoadError("");
      },
      (err) => {
        if (isAbortError(err)) return;
        setLoading(false);
        setLoadError("Unable to load assignment timeline right now.");
      }
    );
    return () => unsub();
  }, [orderId]);

  if (loading) {
    return (
      <div className="p-3 rounded-xl bg-neutral-50 dark:bg-[#1F2229] text-xs text-neutral-500 dark:text-neutral-400">
        Loading assignment history...
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="p-3 rounded-xl bg-neutral-50 dark:bg-[#1F2229] text-xs text-neutral-500 dark:text-neutral-400">
        {loadError}
      </div>
    );
  }

  if (logs.length === 0) {
    return (
      <div className="p-3 rounded-xl bg-neutral-50 dark:bg-[#1F2229] text-xs text-neutral-500 dark:text-neutral-400">
        No dispatch events logged yet for this order.
      </div>
    );
  }

  return (
    <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200/80 dark:border-neutral-800 space-y-2">
      <div className="flex items-center gap-1.5 text-[11px] font-bold text-neutral-600 dark:text-neutral-300">
        <History className="w-3.5 h-3.5 text-brand" />
        Assignment History &amp; Audit Logs ({logs.length})
      </div>
      <ol className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
        {logs.map((entry) => (
          <li
            key={entry.id}
            className="flex items-start justify-between gap-3 text-[11px] border-l-2 border-neutral-300 dark:border-neutral-700 pl-2.5 py-0.5"
          >
            <div className="min-w-0 space-y-0.5">
              <div className="font-semibold text-[#1C1C1C] dark:text-neutral-100">
                {EVENT_LABELS[entry.eventType] || entry.eventType}
                {entry.riderName ? ` · ${entry.riderName}` : ""}
                {typeof entry.distanceKm === "number" ? ` (${entry.distanceKm.toFixed(1)} km)` : ""}
              </div>
              {entry.note && (
                <div className="text-neutral-500 dark:text-neutral-400 break-words">
                  {entry.note}
                </div>
              )}
            </div>
            <span className="text-[10px] font-mono text-neutral-400 dark:text-neutral-500 shrink-0 tabular-nums">
              {formatLogTime(entry.createdAt)}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
};

export { AssignmentLogsList };
