import { useMemo, useState } from "react";
import {
  Bike,
  CheckCircle2,
  Clock,
  MapPin,
  Phone,
  Search,
  ShieldCheck,
  Store,
  XCircle
} from "lucide-react";

function getPartnerStatus(partner) {
  const raw = partner?.partnerApprovalStatus;
  if (raw === "approved" || raw === "rejected" || raw === "pending") {
    return raw;
  }
  return "pending";
}

function formatTimestamp(ts) {
  if (!ts) return "Recently";
  let dateObj = null;
  if (typeof ts === "object" && ts !== null && typeof ts.toDate === "function") {
    dateObj = ts.toDate();
  } else if (typeof ts === "object" && ts !== null && "seconds" in ts) {
    dateObj = new Date(Number(ts.seconds) * 1000);
  } else if (ts instanceof Date) {
    dateObj = ts;
  }
  if (!dateObj || Number.isNaN(dateObj.getTime())) return "Recently";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit"
  }).format(dateObj);
}

const STATUS_META = {
  pending: {
    label: "Pending Review",
    textClass: "text-amber-700 dark:text-amber-400",
    icon: Clock
  },
  approved: {
    label: "Approved",
    textClass: "text-[#24963F]",
    icon: CheckCircle2
  },
  rejected: {
    label: "Rejected",
    textClass: "text-brand",
    icon: XCircle
  }
};

const PartnerApprovalsTab = ({
  partnerUsers = [],
  restaurants = [],
  loading = false,
  onReviewPartner
}) => {
  const [statusFilter, setStatusFilter] = useState("pending");
  const [roleFilter, setRoleFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [noteByUid, setNoteByUid] = useState({});
  const [selectedRestByUid, setSelectedRestByUid] = useState({});
  const [busyUid, setBusyUid] = useState(null);
  const [actionError, setActionError] = useState(null);

  const normalizedPartners = useMemo(() => {
    return partnerUsers
      .filter((u) => u.accountRole === "restaurant" || u.accountRole === "delivery_partner")
      .map((u) => ({
        ...u,
        effectiveStatus: getPartnerStatus(u)
      }))
      .sort((a, b) => {
        const rank = { pending: 0, rejected: 1, approved: 2 };
        const diff = (rank[a.effectiveStatus] ?? 3) - (rank[b.effectiveStatus] ?? 3);
        if (diff !== 0) return diff;
        const aSec = Number(a.createdAt?.seconds || 0);
        const bSec = Number(b.createdAt?.seconds || 0);
        return bSec - aSec;
      });
  }, [partnerUsers]);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const p of normalizedPartners) {
      if (p.effectiveStatus === "approved") approved += 1;
      else if (p.effectiveStatus === "rejected") rejected += 1;
      else pending += 1;
    }
    return { pending, approved, rejected, total: normalizedPartners.length };
  }, [normalizedPartners]);

  const filteredPartners = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return normalizedPartners.filter((p) => {
      if (statusFilter !== "all" && p.effectiveStatus !== statusFilter) return false;
      if (roleFilter !== "all" && p.accountRole !== roleFilter) return false;
      if (!q) return true;
      return (
        String(p.displayName || "").toLowerCase().includes(q) ||
        String(p.email || "").toLowerCase().includes(q) ||
        String(p.partnerBusinessName || "").toLowerCase().includes(q) ||
        String(p.savedCity || "").toLowerCase().includes(q) ||
        String(p.savedLocality || "").toLowerCase().includes(q) ||
        String(p.phone || "").toLowerCase().includes(q)
      );
    });
  }, [normalizedPartners, statusFilter, roleFilter, searchQuery]);

  const handleDecision = async (partner, decision) => {
    if (!onReviewPartner) return;
    setActionError(null);
    setBusyUid(partner.uid);
    try {
      const note = (noteByUid[partner.uid] ?? partner.partnerApprovalNote ?? "").trim();
      const targetRestaurantId =
        selectedRestByUid[partner.uid] !== undefined
          ? selectedRestByUid[partner.uid]
          : partner.claimedRestaurantId || "";
      await onReviewPartner(partner, decision, note, targetRestaurantId);
      setNoteByUid((prev) => {
        const next = { ...prev };
        delete next[partner.uid];
        return next;
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to update partner approval status.");
    } finally {
      setBusyUid((curr) => (curr === partner.uid ? null : curr));
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800">
          <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">
            Pending Review
          </div>
          <div className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1 tabular-nums">
            {counts.pending}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800">
          <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">
            Approved Partners
          </div>
          <div className="text-2xl font-bold text-[#24963F] mt-1 tabular-nums">
            {counts.approved}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800">
          <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">
            Rejected Applications
          </div>
          <div className="text-2xl font-bold text-brand mt-1 tabular-nums">
            {counts.rejected}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800">
          <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">
            Total Registrations
          </div>
          <div className="text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100 mt-1 tabular-nums">
            {counts.total}
          </div>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-neutral-100 dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 rounded-xl">
            {[
              { id: "pending", label: `Pending (${counts.pending})` },
              { id: "approved", label: `Approved (${counts.approved})` },
              { id: "rejected", label: `Rejected (${counts.rejected})` },
              { id: "all", label: `All (${counts.total})` }
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                  statusFilter === tab.id
                    ? "bg-white dark:bg-[#252830] text-[#1C1C1C] dark:text-neutral-100 shadow-sm"
                    : "text-neutral-600 dark:text-neutral-400 hover:text-[#1C1C1C] dark:hover:text-neutral-100"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by partner role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#17191E] text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100"
          >
            <option value="all">All Partner Roles</option>
            <option value="restaurant">Restaurant Partners</option>
            <option value="delivery_partner">Delivery Partners</option>
          </select>
        </div>

        <div className="relative w-full lg:w-80">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search partner name, kitchen, city, email..."
            className="w-full pl-10 pr-3.5 py-2 text-xs bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 rounded-xl text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:border-brand"
          />
        </div>
      </div>

      {actionError && (
        <div className="p-3.5 rounded-xl bg-brand/10 border border-brand/25 text-xs font-semibold text-brand">
          {actionError}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="p-6 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 animate-pulse h-32"
            />
          ))}
        </div>
      ) : filteredPartners.length === 0 ? (
        <div className="p-10 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 text-center space-y-2">
          <ShieldCheck className="w-8 h-8 text-neutral-400 dark:text-neutral-500 mx-auto" />
          <h2 className="text-base font-bold text-[#1C1C1C] dark:text-neutral-100">
            {statusFilter === "pending"
              ? "No pending partner approvals"
              : "No matching partner registrations"}
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-md mx-auto">
            Whenever a new Restaurant Partner or Delivery Partner registers, their application will appear here for Admin approval or rejection.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredPartners.map((partner) => {
            const isRestaurant = partner.accountRole === "restaurant";
            const statusInfo = STATUS_META[partner.effectiveStatus] || STATUS_META.pending;
            const StatusIcon = statusInfo.icon;
            const isBusy = busyUid === partner.uid;
            const draftNote =
              noteByUid[partner.uid] !== undefined
                ? noteByUid[partner.uid]
                : partner.partnerApprovalNote || "";

            return (
              <article
                key={partner.uid}
                className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-4"
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className={`inline-flex items-center gap-1 font-bold ${statusInfo.textClass}`}>
                        <StatusIcon className="w-3.5 h-3.5" />
                        {statusInfo.label}
                      </span>
                      <span className="text-neutral-400" aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-[#1C1C1C] dark:text-neutral-200">
                        {isRestaurant ? (
                          <Store className="w-3.5 h-3.5 text-brand" />
                        ) : (
                          <Bike className="w-3.5 h-3.5 text-brand" />
                        )}
                        {isRestaurant ? "Restaurant Partner" : "Delivery Partner"}
                      </span>
                      <span className="text-neutral-400" aria-hidden="true">·</span>
                      <span className="text-neutral-500 dark:text-neutral-400 tabular-nums">
                        Registered {formatTimestamp(partner.createdAt)}
                      </span>
                    </div>

                    <h3 className="font-display text-lg font-bold text-[#1C1C1C] dark:text-neutral-100 truncate">
                      {isRestaurant
                        ? partner.partnerBusinessName || partner.displayName
                        : partner.displayName}
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-600 dark:text-neutral-400">
                      <span>Applicant: <strong className="text-[#1C1C1C] dark:text-neutral-200">{partner.displayName}</strong></span>
                      {partner.email && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{partner.email}</span>
                        </>
                      )}
                      {partner.phone && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Phone className="w-3 h-3" />
                            {partner.phone}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-brand" />
                        {partner.savedLocality}, {partner.savedCity}
                      </span>
                    </div>

                    {isRestaurant && partner.partnerCuisines && (
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        Cuisines: {partner.partnerCuisines}
                      </p>
                    )}
                    {isRestaurant && restaurants.length > 0 && (
                      <div className="pt-1 flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-neutral-600 dark:text-neutral-400">
                          Linked Restaurant:
                        </span>
                        <select
                          aria-label={`Assign restaurant for ${partner.displayName}`}
                          value={
                            selectedRestByUid[partner.uid] !== undefined
                              ? selectedRestByUid[partner.uid]
                              : partner.claimedRestaurantId || ""
                          }
                          onChange={(e) =>
                            setSelectedRestByUid((prev) => ({
                              ...prev,
                              [partner.uid]: e.target.value
                            }))
                          }
                          className="px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-xs font-medium text-[#1C1C1C] dark:text-neutral-100"
                        >
                          <option value="">Create new kitchen automatically</option>
                          {restaurants
                            .filter((r) => !r.ownerId || r.ownerId === partner.uid || r.id === partner.claimedRestaurantId)
                            .map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.name} ({r.locality}, {r.city})
                              </option>
                            ))}
                        </select>
                      </div>
                    )}
                    {!isRestaurant && partner.vehicleType && (
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        Vehicle: {partner.vehicleType}
                      </p>
                    )}
                    {partner.partnerReviewedAt && (
                      <p className="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
                        Last reviewed {formatTimestamp(partner.partnerReviewedAt)}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy || partner.effectiveStatus === "approved"}
                      onClick={() => handleDecision(partner, "approved")}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#24963F] hover:bg-[#1e7f34] disabled:opacity-50 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {isBusy ? "Saving..." : partner.effectiveStatus === "approved" ? "Approved" : "Approve Partner"}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy || partner.effectiveStatus === "rejected"}
                      onClick={() => handleDecision(partner, "rejected")}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-brand/40 bg-brand/10 hover:bg-brand hover:text-white disabled:opacity-50 text-brand text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      {partner.effectiveStatus === "rejected" ? "Rejected" : "Reject"}
                    </button>
                  </div>
                </div>

                <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800">
                  <label
                    htmlFor={`partner-note-${partner.uid}`}
                    className="block text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-1.5"
                  >
                    Admin Note / Rejection Reason (optional, visible to applicant if rejected)
                  </label>
                  <input
                    id={`partner-note-${partner.uid}`}
                    type="text"
                    maxLength={300}
                    value={draftNote}
                    onChange={(e) =>
                      setNoteByUid((prev) => ({
                        ...prev,
                        [partner.uid]: e.target.value
                      }))
                    }
                    placeholder="e.g., Verified kitchen details / Missing valid phone or incomplete info"
                    className="w-full px-3.5 py-2 text-xs bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200 dark:border-neutral-700 rounded-xl text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:border-brand"
                  />
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};

export { PartnerApprovalsTab };
