import { useMemo, useState } from "react";
import { doc, serverTimestamp, setDoc, updateDoc } from "../utils/mongoDbClient";
import { CheckCircle2, LifeBuoy, MessageSquareText, Send } from "lucide-react";
import { db } from "../firebase";
import { syncEntityViaServer } from "../utils/mongoDbClient";
import { createAppNotification } from "./NotificationsCenter";

const TICKET_STATUS_META = {
  open: { label: "Open", cls: "text-amber-700 dark:text-amber-400" },
  in_progress: { label: "In Progress", cls: "text-blue-600 dark:text-blue-400" },
  resolved: { label: "Resolved", cls: "text-[#24963F]" },
  closed: { label: "Closed", cls: "text-neutral-500 dark:text-neutral-400" }
};

function formatTicketTime(ts) {
  if (!ts) return "Just now";
  const ms = typeof ts?.toDate === "function" ? ts.toDate().getTime() : typeof ts?.seconds === "number" ? ts.seconds * 1000 : 0;
  if (!ms) return "Just now";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit"
  }).format(new Date(ms));
}

export const SupportTicketsPanel = ({
  user,
  userProfile,
  accountRole = "customer",
  isAdmin = false,
  tickets = [],
  orders = [],
  linkedRestaurantId = ""
}) => {
  const [category, setCategory] = useState("Order Issue");
  const [subject, setSubject] = useState("");
  const [orderId, setOrderId] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const [adminStatusFilter, setAdminStatusFilter] = useState("all");
  const [replyDraftById, setReplyDraftById] = useState({});
  const [statusDraftById, setStatusDraftById] = useState({});
  const [busyTicketId, setBusyTicketId] = useState(null);

  const visibleTickets = useMemo(() => {
    const base = isAdmin ? tickets : tickets.filter((t) => t.userId === user?.uid);
    if (!isAdmin || adminStatusFilter === "all") return base;
    return base.filter((t) => t.status === adminStatusFilter);
  }, [tickets, isAdmin, user?.uid, adminStatusFilter]);

  const handleCreateTicket = async (e) => {
    e.preventDefault();
    if (!user?.uid) return;
    if (subject.trim().length < 3 || message.trim().length < 5) {
      setFeedback({ type: "error", text: "Please provide a clear subject and description (min 5 characters)." });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const id = `tkt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const docData = {
        userId: user.uid,
        userName: userProfile?.displayName || user.displayName || "Cravix User",
        userEmail: user.email || userProfile?.email || "",
        userRole: accountRole,
        category,
        subject: subject.trim().slice(0, 140),
        message: message.trim().slice(0, 1200),
        ...(orderId.trim() ? { orderId: orderId.trim().slice(0, 128) } : {}),
        ...(linkedRestaurantId ? { restaurantId: linkedRestaurantId } : {}),
        status: "open",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      await setDoc(doc(db, "supportTickets", id), docData);
      void syncEntityViaServer("supportTicket", { id, ...docData, createdAtIso: new Date().toISOString() });
      void createAppNotification({
        recipientRole: "admin",
        type: "support_ticket",
        title: `New Support Ticket (${accountRole})`,
        message: `${docData.userName}: ${docData.subject}`,
        orderId: orderId.trim(),
        restaurantId: linkedRestaurantId,
        actorUid: user.uid
      });
      setSubject("");
      setMessage("");
      setOrderId("");
      setFeedback({ type: "success", text: "Support ticket submitted. Cravix support team has been notified." });
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed to submit support ticket." });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminReply = async (ticket) => {
    const reply = (replyDraftById[ticket.id] ?? ticket.adminReply ?? "").trim();
    const nextStatus = statusDraftById[ticket.id] || (reply ? "resolved" : ticket.status || "in_progress");
    setBusyTicketId(ticket.id);
    setFeedback(null);
    try {
      await updateDoc(doc(db, "supportTickets", ticket.id), {
        status: nextStatus,
        ...(reply ? { adminReply: reply.slice(0, 1000) } : {}),
        repliedByUid: user.uid,
        repliedAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      void createAppNotification({
        recipientUid: ticket.userId,
        recipientRole: ticket.userRole || "customer",
        type: "support_reply",
        title: `Support Update: ${ticket.subject}`,
        message: reply || `Ticket status updated to ${nextStatus}.`,
        orderId: ticket.orderId || "",
        actorUid: user.uid
      });
      setFeedback({ type: "success", text: `Updated ticket #${ticket.id.slice(-6).toUpperCase()}.` });
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed to update ticket." });
    } finally {
      setBusyTicketId(null);
    }
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role="status"
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            feedback.type === "error"
              ? "bg-brand/10 border-brand/30 text-brand"
              : "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-[#24963F]"
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {!isAdmin && (
        <form
          onSubmit={handleCreateTicket}
          className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <LifeBuoy className="w-5 h-5 text-brand" />
            <div>
              <h2 className="font-display text-lg font-bold text-[#1C1C1C] dark:text-neutral-100">
                Raise a Support Ticket
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Need help with an order, payout settlement, or account access? Message Cravix Admin directly.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm text-[#1C1C1C] dark:text-neutral-100"
              >
                <option value="Order Issue">Order Issue</option>
                <option value="Payout & Billing">Payout &amp; Billing</option>
                <option value="Delivery Partner Dispatch">Delivery Partner Dispatch</option>
                <option value="Menu & Profile">Menu &amp; Profile</option>
                <option value="Account Security">Account Security</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Related Order (Optional)
              </label>
              <select
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm text-[#1C1C1C] dark:text-neutral-100"
              >
                <option value="">None / General query</option>
                {orders.slice(0, 20).map((o) => (
                  <option key={o.id} value={o.id}>
                    #{o.id.slice(-6).toUpperCase()} · {o.restaurantName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
              Subject
            </label>
            <input
              type="text"
              required
              maxLength={140}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Brief summary of the issue"
              className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm text-[#1C1C1C] dark:text-neutral-100"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
              Details
            </label>
            <textarea
              required
              rows={3}
              maxLength={1200}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Describe what happened so we can resolve it quickly..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-sm text-[#1C1C1C] dark:text-neutral-100 resize-none"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand hover:bg-brand-dark disabled:opacity-60 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting ? "Submitting..." : "Submit Support Ticket"}
            </button>
          </div>
        </form>
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-lg font-bold text-[#1C1C1C] dark:text-neutral-100 flex items-center gap-2">
            <MessageSquareText className="w-4 h-4 text-brand" />
            {isAdmin ? `Platform Support Tickets (${visibleTickets.length})` : `Your Support Tickets (${visibleTickets.length})`}
          </h3>

          {isAdmin && (
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-neutral-800">
              {["all", "open", "in_progress", "resolved", "closed"].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setAdminStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize whitespace-nowrap cursor-pointer ${
                    adminStatusFilter === st
                      ? "bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 shadow-sm"
                      : "text-neutral-500 dark:text-neutral-400"
                  }`}
                >
                  {st.replace("_", " ")}
                </button>
              ))}
            </div>
          )}
        </div>

        {visibleTickets.length === 0 ? (
          <div className="p-8 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 text-center text-xs text-neutral-500 dark:text-neutral-400">
            No support tickets found.
          </div>
        ) : (
          <div className="space-y-3">
            {visibleTickets.map((ticket) => {
              const statusMeta = TICKET_STATUS_META[ticket.status] || TICKET_STATUS_META.open;
              return (
                <article
                  key={ticket.id}
                  className="p-5 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                        <span className="font-mono font-bold text-[#1C1C1C] dark:text-neutral-100">
                          #{ticket.id.slice(-6).toUpperCase()}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-bold ${statusMeta.cls}`}>{statusMeta.label}</span>
                        <span aria-hidden="true">·</span>
                        <span>{ticket.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{String(ticket.userRole || "customer").replace("_", " ")}</span>
                      </div>
                      <h4 className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
                        {ticket.subject}
                      </h4>
                    </div>
                    <span className="text-[11px] text-neutral-400 dark:text-neutral-500 tabular-nums">
                      {formatTicketTime(ticket.createdAt)}
                    </span>
                  </div>

                  <p className="text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed">
                    {ticket.message}
                  </p>

                  <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    From: {ticket.userName}{ticket.userEmail ? ` (${ticket.userEmail})` : ""}
                    {ticket.orderId ? ` · Order #${ticket.orderId.slice(-6).toUpperCase()}` : ""}
                  </div>

                  {ticket.adminReply && (
                    <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/70 dark:border-emerald-800/60 text-xs text-[#1C1C1C] dark:text-neutral-100 space-y-1">
                      <div className="font-bold text-[#24963F] flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Cravix Support Reply
                      </div>
                      <p className="text-neutral-700 dark:text-neutral-300">{ticket.adminReply}</p>
                    </div>
                  )}

                  {isAdmin && (
                    <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={replyDraftById[ticket.id] ?? ticket.adminReply ?? ""}
                        onChange={(e) =>
                          setReplyDraftById((prev) => ({ ...prev, [ticket.id]: e.target.value }))
                        }
                        placeholder="Write response to partner or customer..."
                        className="flex-1 px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-xs text-[#1C1C1C] dark:text-neutral-100"
                      />
                      <select
                        value={statusDraftById[ticket.id] || ticket.status || "open"}
                        onChange={(e) =>
                          setStatusDraftById((prev) => ({ ...prev, [ticket.id]: e.target.value }))
                        }
                        className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100"
                      >
                        <option value="open">Open</option>
                        <option value="in_progress">In Progress</option>
                        <option value="resolved">Resolved</option>
                        <option value="closed">Closed</option>
                      </select>
                      <button
                        type="button"
                        disabled={busyTicketId === ticket.id}
                        onClick={() => handleAdminReply(ticket)}
                        className="px-4 py-2 rounded-xl bg-[#1C1C1C] dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-neutral-200 disabled:opacity-50 text-white dark:text-[#111318] text-xs font-bold whitespace-nowrap cursor-pointer"
                      >
                        {busyTicketId === ticket.id ? "Saving..." : "Save Reply"}
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
