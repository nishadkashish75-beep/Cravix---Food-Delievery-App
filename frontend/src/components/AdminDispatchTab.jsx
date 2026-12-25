import { useEffect, useMemo, useState } from "react";
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin
} from "@vis.gl/react-google-maps";
import {
  AlertTriangle,
  Bike,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  History,
  KeyRound,
  MapPin,
  Radar,
  RefreshCw,
  Search,
  Store,
  UserCheck,
  UserPlus,
  Users
} from "lucide-react";
import { CITIES_CONFIG } from "../data/seedCatalog";
import { isSeededFleetPartner, SEED_DELIVERY_FLEET } from "../data/deliveryFleetSeed";
import {
  formatDistanceKm,
  rankEligiblePartners,
  resolveOrderPickupAndDropCoords
} from "../utils/dispatchHelpers";
import { getOrderStatusMeta } from "../utils/orderStatus";
import { provisionDeliveryPartnerAccount } from "../utils/passwordProvisioning";
import { extractReadableError, formatCurrency } from "../utils/validation";
import { AssignmentLogsList } from "./AssignmentLogsDrawer";

function formatShortTime(isoStr) {
  if (!isoStr) return "Recently";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "Recently";
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit"
  }).format(d);
}

const FLEET_PAGE_SIZE = 24;

const AdminDispatchTab = ({
  user = null,
  orders = [],
  deliveryPartners = [],
  mapsEnabled = false,
  quotaExceeded = false,
  focusedOrderId = null,
  onClearFocusedOrder,
  onAdminAssignPartner,
  onAdminAutoDispatchOrder,
  onSeedDeliveryFleet
}) => {
  const [selectedPartnerByOrderId, setSelectedPartnerByOrderId] = useState({});
  const [busyOrderId, setBusyOrderId] = useState(null);
  const [seedingFleet, setSeedingFleet] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [actionSuccess, setActionSuccess] = useState(null);
  const [expandedLogsOrderId, setExpandedLogsOrderId] = useState(null);
  const [selectedMarker, setSelectedMarker] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [showCreateRider, setShowCreateRider] = useState(false);
  const [creatingRider, setCreatingRider] = useState(false);
  const [riderName, setRiderName] = useState("");
  const [riderEmail, setRiderEmail] = useState("");
  const [riderPhone, setRiderPhone] = useState("+91 98765 43210");
  const [riderVehicle, setRiderVehicle] = useState("Motorcycle / Scooter");
  const [riderCity, setRiderCity] = useState(CITIES_CONFIG[0]?.city || "Bengaluru");
  const [riderLocality, setRiderLocality] = useState(CITIES_CONFIG[0]?.localities?.[0]?.name || "Indiranagar");
  const [riderPassword, setRiderPassword] = useState("");
  const [showRiderPassword, setShowRiderPassword] = useState(false);
  const [riderRequirePwdChange, setRiderRequirePwdChange] = useState(false);
  const [createdRiderCreds, setCreatedRiderCreds] = useState(null);
  const [copiedRiderCreds, setCopiedRiderCreds] = useState(false);

  useEffect(() => {
    if (!focusedOrderId) return undefined;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(`dispatch-order-${focusedOrderId}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 80);
    return () => window.clearTimeout(timer);
  }, [focusedOrderId]);

  // Fleet Directory filters & pagination
  const [fleetSearch, setFleetSearch] = useState("");
  const [fleetCityFilter, setFleetCityFilter] = useState("All");
  const [fleetStatusFilter, setFleetStatusFilter] = useState("all");
  const [fleetPage, setFleetPage] = useState(1);

  const unassignedOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status !== "delivered" &&
          o.status !== "cancelled" &&
          (!o.riderUid || o.riderUid === "")
      ),
    [orders]
  );

  const assignedActiveOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status !== "delivered" &&
          o.status !== "cancelled" &&
          Boolean(o.riderUid)
      ),
    [orders]
  );

  const hasActiveOffers = useMemo(
    () => unassignedOrders.some((o) => o.pendingOfferRiderUid && o.offerExpiresAtMs > 0),
    [unassignedOrders]
  );

  useEffect(() => {
    if (!hasActiveOffers) return undefined;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasActiveOffers]);

  const availablePartners = useMemo(
    () =>
      deliveryPartners.filter(
        (p) => p.isOnline === true && p.isAvailable === true && !p.activeOrderId
      ),
    [deliveryPartners]
  );

  const busyPartners = useMemo(
    () =>
      deliveryPartners.filter(
        (p) => p.isOnline === true && (p.isAvailable === false || Boolean(p.activeOrderId))
      ),
    [deliveryPartners]
  );

  const coveredCitiesCount = useMemo(() => {
    const citySet = new Set(
      availablePartners.map((p) => String(p.city || "").trim()).filter(Boolean)
    );
    return citySet.size;
  }, [availablePartners]);

  const missingFleetCount = useMemo(() => {
    const existingIds = new Set(deliveryPartners.map((p) => p.uid || p.id));
    return SEED_DELIVERY_FLEET.filter((p) => !existingIds.has(p.uid)).length;
  }, [deliveryPartners]);

  const noPartnerAlerts = useMemo(
    () =>
      unassignedOrders.filter((o) => o.assignmentStatus === "no_partner_available"),
    [unassignedOrders]
  );

  const mapCenter = useMemo(() => {
    const firstOrder = unassignedOrders[0] || assignedActiveOrders[0];
    if (firstOrder) {
      return resolveOrderPickupAndDropCoords(firstOrder).pickup;
    }
    const firstPartner = deliveryPartners.find(
      (p) => Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng))
    );
    if (firstPartner) {
      return { lat: Number(firstPartner.lat), lng: Number(firstPartner.lng) };
    }
    return { lat: 12.9716, lng: 77.5946 };
  }, [unassignedOrders, assignedActiveOrders, deliveryPartners]);

  const cityFilterOptions = useMemo(() => {
    const fromConfig = CITIES_CONFIG.map((c) => c.city);
    const fromPartners = deliveryPartners.map((p) => p.city).filter(Boolean);
    return ["All", ...Array.from(new Set([...fromConfig, ...fromPartners])).sort()];
  }, [deliveryPartners]);

  const filteredFleet = useMemo(() => {
    const q = fleetSearch.trim().toLowerCase();
    const list = deliveryPartners.filter((p) => {
      if (fleetCityFilter !== "All" && String(p.city || "") !== fleetCityFilter) {
        return false;
      }
      const isBusyPartner = Boolean(p.activeOrderId) || p.isAvailable === false;
      const isSeeded = isSeededFleetPartner(p);
      if (fleetStatusFilter === "available" && !(p.isOnline === true && !isBusyPartner)) {
        return false;
      }
      if (fleetStatusFilter === "busy" && !(p.isOnline === true && isBusyPartner)) {
        return false;
      }
      if (fleetStatusFilter === "offline" && p.isOnline === true) {
        return false;
      }
      if (fleetStatusFilter === "live_human" && isSeeded) {
        return false;
      }
      if (fleetStatusFilter === "regional_seed" && !isSeeded) {
        return false;
      }
      if (q) {
        const hay = `${p.displayName || ""} ${p.city || ""} ${p.locality || ""} ${p.vehicleType || ""} ${p.phone || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    // Sort live registered human riders first, then by city and name
    return [...list].sort((a, b) => {
      const aSeed = isSeededFleetPartner(a) ? 1 : 0;
      const bSeed = isSeededFleetPartner(b) ? 1 : 0;
      if (aSeed !== bSeed) return aSeed - bSeed;
      return String(a.city || "").localeCompare(String(b.city || "")) ||
        String(a.displayName || "").localeCompare(String(b.displayName || ""));
    });
  }, [deliveryPartners, fleetSearch, fleetCityFilter, fleetStatusFilter]);

  useEffect(() => {
    setFleetPage(1);
  }, [fleetSearch, fleetCityFilter, fleetStatusFilter]);

  const totalFleetPages = Math.max(1, Math.ceil(filteredFleet.length / FLEET_PAGE_SIZE));
  const paginatedFleet = useMemo(() => {
    const start = (fleetPage - 1) * FLEET_PAGE_SIZE;
    return filteredFleet.slice(start, start + FLEET_PAGE_SIZE);
  }, [filteredFleet, fleetPage]);

  const mapPartners = useMemo(() => {
    const filtered = filteredFleet.filter(
      (p) => Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng))
    );
    return filtered.slice(0, 120);
  }, [filteredFleet]);

  const handleManualAssign = async (order, isReassign = false) => {
    setActionError(null);
    setActionSuccess(null);
    const chosenUid = selectedPartnerByOrderId[order.id];
    const partner = deliveryPartners.find((p) => p.uid === chosenUid);
    if (!partner) {
      setActionError("Select an online, available delivery partner first.");
      return;
    }
    setBusyOrderId(order.id);
    try {
      await onAdminAssignPartner(order, partner, isReassign);
      setActionSuccess(
        `${isReassign ? "Reassigned" : "Assigned"} order #${order.id.slice(-6).toUpperCase()} to ${partner.displayName}.`
      );
      setSelectedPartnerByOrderId((prev) => {
        const next = { ...prev };
        delete next[order.id];
        return next;
      });
    } catch (err) {
      setActionError(extractReadableError(err, "Failed to assign delivery partner."));
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleAutoDispatch = async (order) => {
    if (!onAdminAutoDispatchOrder) return;
    setActionError(null);
    setActionSuccess(null);
    setBusyOrderId(order.id);
    try {
      await onAdminAutoDispatchOrder(order);
      setActionSuccess(`Triggered automatic nearest-partner search for #${order.id.slice(-6).toUpperCase()}.`);
    } catch (err) {
      setActionError(extractReadableError(err, "Failed to trigger auto-dispatch."));
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleDeployFleet = async () => {
    if (!onSeedDeliveryFleet || seedingFleet) return;
    setActionError(null);
    setActionSuccess(null);
    setSeedingFleet(true);
    try {
      const added = await onSeedDeliveryFleet();
      setActionSuccess(
        added > 0
          ? `Deployed ${added} delivery partners across all Cravix cities & localities.`
          : `All ${SEED_DELIVERY_FLEET.length} pan-India delivery partners are already active.`
      );
    } catch (err) {
      setActionError(extractReadableError(err, "Failed to deploy regional delivery fleet."));
    } finally {
      setSeedingFleet(false);
    }
  };

  const selectedCityLocalities = useMemo(() => {
    const match = CITIES_CONFIG.find((c) => c.city === riderCity);
    return Array.isArray(match?.localities) ? match.localities : [];
  }, [riderCity]);

  const handleRiderCityChange = (nextCity) => {
    setRiderCity(nextCity);
    const match = CITIES_CONFIG.find((c) => c.city === nextCity);
    const firstLoc = match?.localities?.[0]?.name || "";
    setRiderLocality(firstLoc);
  };

  const handleCreateRiderSubmit = async (e) => {
    e.preventDefault();
    if (!user?.uid) {
      setActionError("Admin sign-in is required to create delivery partner credentials.");
      return;
    }
    setActionError(null);
    setActionSuccess(null);
    setCreatingRider(true);
    try {
      const creds = await provisionDeliveryPartnerAccount({
        adminUser: user,
        displayName: riderName,
        email: riderEmail,
        phone: riderPhone,
        vehicleType: riderVehicle,
        city: riderCity,
        locality: riderLocality,
        tempPasswordOverride: riderPassword,
        requirePasswordChange: riderPassword.trim().length > 0 ? riderRequirePwdChange : true,
        startOnline: true
      });
      setCreatedRiderCreds(creds);
      setActionSuccess(`Created approved delivery partner account for ${creds.displayName} (${creds.email}).`);
      setRiderName("");
      setRiderEmail("");
      setRiderPassword("");
      setShowCreateRider(false);
    } catch (err) {
      setActionError(extractReadableError(err, "Failed to create delivery partner account."));
    } finally {
      setCreatingRider(false);
    }
  };

  const handleCopyRiderCreds = async () => {
    if (!createdRiderCreds) return;
    const text = `Cravix Delivery Partner Login\nPartner ID: ${createdRiderCreds.uid}\nName: ${createdRiderCreds.displayName}\nEmail: ${createdRiderCreds.email}\nPassword: ${createdRiderCreds.tempPassword}\nLogin URL: ${window.location.origin}/`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedRiderCreds(true);
      window.setTimeout(() => setCopiedRiderCreds(false), 2000);
    } catch {
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip + Coverage Action */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800">
          <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">
            Unassigned Orders
          </div>
          <div className="text-2xl font-bold text-brand mt-1 tabular-nums">
            {unassignedOrders.length}
          </div>
          {noPartnerAlerts.length > 0 && (
            <div className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 mt-0.5 tabular-nums">
              {noPartnerAlerts.length} awaiting manual dispatch
            </div>
          )}
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800">
          <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">
            Available Online Partners
          </div>
          <div className="text-2xl font-bold text-[#24963F] mt-1 tabular-nums">
            {availablePartners.length}
          </div>
          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 tabular-nums">
            {coveredCitiesCount} / {CITIES_CONFIG.length} cities covered
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800">
          <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">
            Busy on Active Orders
          </div>
          <div className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1 tabular-nums">
            {busyPartners.length}
          </div>
          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 tabular-nums">
            {deliveryPartners.length} total fleet size
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800">
          <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">
            Assigned In-Flight Orders
          </div>
          <div className="text-2xl font-bold text-[#1C1C1C] dark:text-neutral-100 mt-1 tabular-nums">
            {assignedActiveOrders.length}
          </div>
        </div>
      </div>

      {onSeedDeliveryFleet && (
        <div className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100 flex items-center gap-2">
              <Users className="w-4 h-4 text-brand" />
              Pan-India Location Fleet Coverage ({coveredCitiesCount}/{CITIES_CONFIG.length} Hubs Active)
            </div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              {missingFleetCount > 0
                ? `${missingFleetCount} regional rider positions are ready to deploy across remaining cities & localities.`
                : `All ${SEED_DELIVERY_FLEET.length} regional delivery partners across 28 States & 8 UTs are synced and ready for orders.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {user && (
              <button
                type="button"
                onClick={() => setShowCreateRider((s) => !s)}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#1F2229] hover:bg-neutral-50 dark:hover:bg-neutral-800 text-[#1C1C1C] dark:text-neutral-100 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UserPlus className="w-4 h-4 text-[#24963F]" />
                {showCreateRider ? "Close Rider Form" : "Create Rider Login"}
              </button>
            )}
            <button
              type="button"
              disabled={seedingFleet}
              onClick={handleDeployFleet}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-brand hover:bg-brand-dark disabled:opacity-60 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${seedingFleet ? "animate-spin" : ""}`} />
              {seedingFleet
                ? "Deploying Fleet..."
                : missingFleetCount > 0
                  ? `Deploy ${missingFleetCount} Partners Across All Locations`
                  : "Verify & Sync All-Location Fleet"}
            </button>
          </div>
        </div>
      )}

      {showCreateRider && user && (
        <form
          onSubmit={handleCreateRiderSubmit}
          className="p-5 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-4"
        >
          <div>
            <h3 className="font-display text-base font-bold text-[#1C1C1C] dark:text-neutral-100">
              Create Approved Delivery Partner Login
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Creates a live, pre-approved rider account ready to go online and accept deliveries without signing you out.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
            <div>
              <label className="block font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Full Name
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={riderName}
                onChange={(e) => setRiderName(e.target.value)}
                placeholder="e.g., Arjun Kumar"
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100"
              />
            </div>

            <div>
              <label className="block font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Login Email
              </label>
              <input
                type="email"
                required
                value={riderEmail}
                onChange={(e) => setRiderEmail(e.target.value)}
                placeholder="e.g., rider.blr1@cravix.in"
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100"
              />
            </div>

            <div>
              <label className="block font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Phone Number
              </label>
              <input
                type="tel"
                value={riderPhone}
                onChange={(e) => setRiderPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100"
              />
            </div>

            <div>
              <label className="block font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                City
              </label>
              <select
                value={riderCity}
                onChange={(e) => handleRiderCityChange(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100"
              >
                {CITIES_CONFIG.map((c) => (
                  <option key={c.city} value={c.city}>
                    {c.city}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Locality
              </label>
              <select
                value={riderLocality}
                onChange={(e) => setRiderLocality(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100"
              >
                {selectedCityLocalities.map((loc) => (
                  <option key={loc.name} value={loc.name}>
                    {loc.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Vehicle Type
              </label>
              <select
                value={riderVehicle}
                onChange={(e) => setRiderVehicle(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100"
              >
                <option value="Motorcycle / Scooter">Motorcycle / Scooter</option>
                <option value="Electric Two-Wheeler">Electric Two-Wheeler</option>
                <option value="Bicycle">Bicycle</option>
              </select>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-1">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
              <div className="w-full sm:max-w-xs text-xs">
                <label className="block font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Optional Initial Password (blank = auto-generate)
                </label>
                <div className="relative">
                  <KeyRound className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showRiderPassword ? "text" : "password"}
                    value={riderPassword}
                    onChange={(e) => setRiderPassword(e.target.value)}
                    placeholder="Min 6 chars (optional)"
                    autoComplete="new-password"
                    className="w-full pl-9 pr-9 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRiderPassword((s) => !s)}
                    aria-label={showRiderPassword ? "Hide password" : "Show password"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 cursor-pointer"
                  >
                    {showRiderPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
              {riderPassword.trim().length > 0 && (
                <label className="inline-flex items-center gap-2 text-xs font-medium text-neutral-600 dark:text-neutral-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={riderRequirePwdChange}
                    onChange={(e) => setRiderRequirePwdChange(e.target.checked)}
                    className="rounded border-neutral-300 text-brand focus:ring-brand"
                  />
                  Require password change on first login
                </label>
              )}
            </div>

            <button
              type="submit"
              disabled={creatingRider}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#24963F] hover:bg-[#1e7f34] disabled:opacity-60 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              {creatingRider ? "Creating Rider..." : "Create Delivery Partner Login"}
            </button>
          </div>
        </form>
      )}

      {createdRiderCreds && (
        <div className="p-4 rounded-2xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-amber-950 dark:text-amber-200 flex items-center gap-1.5">
              <KeyRound className="w-4 h-4 text-amber-700 dark:text-amber-400" />
              New Delivery Partner Credentials (Save Now)
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyRiderCreds}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white dark:bg-[#17191E] border border-amber-300 dark:border-amber-700 text-[11px] font-bold text-[#1C1C1C] dark:text-neutral-100 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                {copiedRiderCreds ? "Copied" : "Copy Credentials"}
              </button>
              <button
                type="button"
                onClick={() => setCreatedRiderCreds(null)}
                className="text-[11px] font-semibold text-amber-900 dark:text-amber-300 underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs bg-white dark:bg-[#17191E] p-3 rounded-xl border border-amber-200 dark:border-amber-800/60">
            <div>
              <span className="text-neutral-500 dark:text-neutral-400 block text-[10px]">Partner UID / ID</span>
              <span className="font-mono font-semibold text-[#1C1C1C] dark:text-neutral-100 break-all">{createdRiderCreds.uid}</span>
            </div>
            <div>
              <span className="text-neutral-500 dark:text-neutral-400 block text-[10px]">Login Email</span>
              <span className="font-mono font-semibold text-[#1C1C1C] dark:text-neutral-100 break-all">{createdRiderCreds.email}</span>
            </div>
            <div>
              <span className="text-neutral-500 dark:text-neutral-400 block text-[10px]">Initial Password</span>
              <span className="font-mono font-bold text-brand break-all">{createdRiderCreds.tempPassword}</span>
            </div>
          </div>
        </div>
      )}

      {actionError && (
        <div className="p-3.5 rounded-xl bg-brand/10 border border-brand/30 text-xs font-semibold text-brand">
          {actionError}
        </div>
      )}
      {actionSuccess && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-[#24963F]">
          {actionSuccess}
        </div>
      )}

      {/* Live Fleet GPS Map */}
      <section className="rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#1C1C1C] dark:text-neutral-100">
              Live Fleet &amp; Pickup Dispatch Map
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Real-time GPS markers for delivery partners ({mapPartners.length} shown) and unassigned kitchen pickups
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold">
            <span className="inline-flex items-center gap-1.5 text-[#24963F]">
              <span className="w-2.5 h-2.5 rounded-full bg-[#24963F]" />
              Online &amp; Available
            </span>
            <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-600" />
              Busy on Order
            </span>
            <span className="inline-flex items-center gap-1.5 text-neutral-500">
              <span className="w-2.5 h-2.5 rounded-full bg-neutral-500" />
              Offline
            </span>
            <span className="inline-flex items-center gap-1.5 text-brand">
              <span className="w-2.5 h-2.5 rounded-full bg-brand" />
              Unassigned Pickup
            </span>
          </div>
        </div>

        {mapsEnabled && !quotaExceeded ? (
          <div className="w-full h-[340px] sm:h-[400px]">
            <GoogleMap
              mapId="DEMO_MAP_ID"
              defaultCenter={mapCenter}
              defaultZoom={fleetCityFilter === "All" ? 5 : 12}
              gestureHandling="greedy"
              streetViewControl={false}
              mapTypeControl={false}
              internalUsageAttributionIds={["gmp_mcp_codeassist_v1_aistudio"]}
              className="w-full h-full"
            >
              {mapPartners.map((partner) => {
                const isBusyPartner = Boolean(partner.activeOrderId) || partner.isAvailable === false;
                const pinColor = !partner.isOnline
                  ? "#6B7280"
                  : isBusyPartner
                    ? "#D97706"
                    : "#24963F";
                return (
                  <AdvancedMarker
                    key={`fleet-${partner.uid}`}
                    position={{ lat: partner.lat, lng: partner.lng }}
                    title={`${partner.displayName} (${partner.locality}, ${partner.city})`}
                    onClick={() => setSelectedMarker({ type: "partner", data: partner, position: { lat: partner.lat, lng: partner.lng } })}
                  >
                    <Pin background={pinColor} borderColor="#FFFFFF" glyphColor="#FFFFFF" scale={0.95} />
                  </AdvancedMarker>
                );
              })}

              {unassignedOrders.map((order) => {
                const { pickup } = resolveOrderPickupAndDropCoords(order);
                return (
                  <AdvancedMarker
                    key={`pickup-${order.id}`}
                    position={pickup}
                    title={`Pickup: ${order.restaurantName} (#${order.id.slice(-6).toUpperCase()})`}
                    onClick={() => setSelectedMarker({ type: "order", data: order, position: pickup })}
                  >
                    <Pin background="#E23744" borderColor="#7F1D1D" glyphColor="#FFFFFF" scale={1.05} />
                  </AdvancedMarker>
                );
              })}

              {selectedMarker && (
                <InfoWindow
                  position={selectedMarker.position}
                  onCloseClick={() => setSelectedMarker(null)}
                >
                  {selectedMarker.type === "partner" ? (
                    <div className="text-xs text-neutral-900 space-y-1 max-w-[220px]">
                      <div className="font-bold">{selectedMarker.data.displayName}</div>
                      <div>{selectedMarker.data.vehicleType || "Rider"} · {selectedMarker.data.locality}, {selectedMarker.data.city}</div>
                      <div className="font-semibold">
                        {!selectedMarker.data.isOnline
                          ? "Offline"
                          : selectedMarker.data.activeOrderId
                            ? `Busy on #${selectedMarker.data.activeOrderId.slice(-6).toUpperCase()}`
                            : "Online & Available"}
                      </div>
                      <div className="text-[11px] text-neutral-500">
                        GPS: {formatShortTime(selectedMarker.data.locationUpdatedAt)}
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-neutral-900 space-y-1 max-w-[220px]">
                      <div className="font-bold">
                        {selectedMarker.data.restaurantName} (#{selectedMarker.data.id.slice(-6).toUpperCase()})
                      </div>
                      <div>Status: {getOrderStatusMeta(selectedMarker.data.status).label}</div>
                      <div>Customer: {selectedMarker.data.customerName}</div>
                    </div>
                  )}
                </InfoWindow>
              )}
            </GoogleMap>
          </div>
        ) : (
          <div className="p-6 text-xs text-neutral-500 dark:text-neutral-400">
            Interactive map unavailable right now — use the live GPS coordinates and distance rankings below to assign partners.
          </div>
        )}
      </section>

      {/* Unassigned Orders & Manual Assignment */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-[#1C1C1C] dark:text-neutral-100">
            Unassigned &amp; Pending Dispatch Orders ({unassignedOrders.length})
          </h2>
        </div>

        {unassignedOrders.length === 0 ? (
          <div className="p-8 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 text-center text-xs text-neutral-500 dark:text-neutral-400">
            All active orders currently have a delivery partner assigned.
          </div>
        ) : (
          <div className="space-y-4">
            {unassignedOrders.map((order) => {
              const { pickup } = resolveOrderPickupAndDropCoords(order);
              const rankedEligible = rankEligiblePartners({
                partners: deliveryPartners,
                restaurantLat: pickup.lat,
                restaurantLng: pickup.lng,
                excludedRiderUids: [],
                cityFilter: order.deliveryCity
              });
              const selectedUid = selectedPartnerByOrderId[order.id] || "";
              const statusMeta = getOrderStatusMeta(order.status);
              const isBusy = busyOrderId === order.id;
              const logsOpen = expandedLogsOrderId === order.id;
              const offerSecLeft =
                order.pendingOfferRiderUid && order.offerExpiresAtMs > 0
                  ? Math.max(0, Math.ceil((order.offerExpiresAtMs - nowMs) / 1000))
                  : 0;

              const isFocused = focusedOrderId === order.id;
              return (
                <article
                  id={`dispatch-order-${order.id}`}
                  key={order.id}
                  className={`p-5 rounded-2xl bg-white dark:bg-[#17191E] border space-y-4 transition-shadow ${
                    isFocused
                      ? "border-brand ring-2 ring-brand/25"
                      : order.assignmentStatus === "no_partner_available"
                        ? "border-amber-400 dark:border-amber-700"
                        : "border-neutral-200 dark:border-neutral-800"
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                        <span className="font-mono font-bold text-[#1C1C1C] dark:text-neutral-100">
                          #{order.id.slice(-6).toUpperCase()}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-semibold ${statusMeta.colorClass}`}>
                          {statusMeta.label}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums font-semibold">
                          {formatCurrency(order.totalAmount)}
                        </span>
                        {order.assignmentStatus === "no_partner_available" && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 font-bold text-amber-600 dark:text-amber-400">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              No Partner Available — Manual Dispatch Required
                            </span>
                          </>
                        )}
                        {order.pendingOfferRiderUid && offerSecLeft > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 font-semibold text-sky-600 dark:text-sky-400 tabular-nums">
                              <Clock className="w-3.5 h-3.5" />
                              Offering to {order.pendingOfferRiderName} ({offerSecLeft}s left)
                            </span>
                          </>
                        )}
                      </div>

                      <div className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100 flex items-center gap-2">
                        <Store className="w-4 h-4 text-brand" />
                        {order.restaurantName} ({order.restaurantLocality}, {order.deliveryCity})
                      </div>
                      <div className="text-xs text-neutral-600 dark:text-neutral-400 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#24963F]" />
                        Drop: {order.customerName} — {order.deliveryAddress}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={`Select partner for order ${order.id}`}
                        value={selectedUid}
                        onChange={(e) =>
                          setSelectedPartnerByOrderId((prev) => ({
                            ...prev,
                            [order.id]: e.target.value
                          }))
                        }
                        className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-xs font-medium text-[#1C1C1C] dark:text-neutral-100 min-w-[230px]"
                      >
                        <option value="">
                          {rankedEligible.length === 0
                            ? "No online available partners right now"
                            : `Select available partner (${rankedEligible.length})...`}
                        </option>
                        {rankedEligible.slice(0, 40).map((p) => (
                          <option key={p.uid} value={p.uid}>
                            {isSeededFleetPartner(p) ? "[Fleet Hub]" : "[Live Rider]"} {p.displayName} · {formatDistanceKm(p.distanceKm)} · {p.locality}, {p.city}{p.sameCity === false ? " (Cross-City)" : ""}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        disabled={isBusy || !selectedUid}
                        onClick={() => handleManualAssign(order, false)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#24963F] hover:bg-[#1e7f34] disabled:opacity-50 text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        Assign Partner
                      </button>

                      {onAdminAutoDispatchOrder && rankedEligible.length > 0 && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleAutoDispatch(order)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1C1C1C] dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-neutral-200 disabled:opacity-50 text-white dark:text-[#111318] text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Radar className="w-3.5 h-3.5" />
                          Auto-Dispatch
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setExpandedLogsOrderId(logsOpen ? null : order.id)}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-600 dark:text-neutral-300 cursor-pointer"
                      >
                        <History className="w-3.5 h-3.5" />
                        Logs
                      </button>
                      {isFocused && onClearFocusedOrder && (
                        <button
                          type="button"
                          onClick={onClearFocusedOrder}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-brand/30 text-xs font-semibold text-brand cursor-pointer"
                        >
                          Clear Focus
                        </button>
                      )}
                    </div>
                  </div>

                  {logsOpen && <AssignmentLogsList orderId={order.id} />}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Assigned Orders — Reassignment */}
      {assignedActiveOrders.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-lg font-bold text-[#1C1C1C] dark:text-neutral-100">
            Assigned Deliveries &amp; Reassignment ({assignedActiveOrders.length})
          </h2>
          <div className="space-y-3">
            {assignedActiveOrders.map((order) => {
              const { pickup } = resolveOrderPickupAndDropCoords(order);
              const eligibleReplacement = rankEligiblePartners({
                partners: deliveryPartners,
                restaurantLat: pickup.lat,
                restaurantLng: pickup.lng,
                excludedRiderUids: order.riderUid ? [order.riderUid] : [],
                cityFilter: order.deliveryCity
              });
              const canReassign = !["picked_up", "out_for_delivery", "delivered", "cancelled"].includes(order.status);
              const isFocused = focusedOrderId === order.id;
              const selectedUid = selectedPartnerByOrderId[order.id] || "";
              const isBusy = busyOrderId === order.id;
              const logsOpen = expandedLogsOrderId === order.id;
              const statusMeta = getOrderStatusMeta(order.status);

              return (
                <article
                  id={`dispatch-order-${order.id}`}
                  key={`assigned-${order.id}`}
                  className={`p-5 rounded-2xl bg-white dark:bg-[#17191E] border space-y-3 transition-shadow ${
                    isFocused ? "border-brand ring-2 ring-brand/25" : "border-neutral-200 dark:border-neutral-800"
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                        <span className="font-mono font-bold text-[#1C1C1C] dark:text-neutral-100">
                          #{order.id.slice(-6).toUpperCase()}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-semibold ${statusMeta.colorClass}`}>
                          {statusMeta.label}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#1C1C1C] dark:text-neutral-200">
                          Assigned Rider: {order.riderName}
                        </span>
                      </div>
                      <div className="text-xs text-neutral-600 dark:text-neutral-400">
                        {order.restaurantName} ({order.restaurantLocality}) → {order.customerName}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {canReassign && (
                        <>
                          <select
                            aria-label={`Reassign order ${order.id}`}
                            value={selectedUid}
                            onChange={(e) =>
                              setSelectedPartnerByOrderId((prev) => ({
                                ...prev,
                                [order.id]: e.target.value
                              }))
                            }
                            className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-xs font-medium text-[#1C1C1C] dark:text-neutral-100 min-w-[220px]"
                          >
                            <option value="">
                              {eligibleReplacement.length === 0
                                ? "No other available partner"
                                : `Reassign to partner (${eligibleReplacement.length})...`}
                            </option>
                            {eligibleReplacement.slice(0, 35).map((p) => (
                              <option key={p.uid} value={p.uid}>
                                {isSeededFleetPartner(p) ? "[Fleet Hub]" : "[Live Rider]"} {p.displayName} · {formatDistanceKm(p.distanceKm)} away · {p.locality}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            disabled={isBusy || !selectedUid}
                            onClick={() => handleManualAssign(order, true)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-brand/40 bg-brand/10 hover:bg-brand hover:text-white disabled:opacity-50 text-brand text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            Reassign Partner
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => setExpandedLogsOrderId(logsOpen ? null : order.id)}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-600 dark:text-neutral-300 cursor-pointer"
                      >
                        <History className="w-3.5 h-3.5" />
                        Logs
                      </button>
                    </div>
                  </div>

                  {logsOpen && <AssignmentLogsList orderId={order.id} />}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Partner Fleet Directory with Search, City Filter & Pagination */}
      <section className="space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#1C1C1C] dark:text-neutral-100">
              Delivery Partner Fleet Directory ({filteredFleet.length}
              {filteredFleet.length !== deliveryPartners.length ? ` of ${deliveryPartners.length}` : ""})
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Filter by city, locality, or duty availability across all Cravix regions
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={fleetSearch}
                onChange={(e) => setFleetSearch(e.target.value)}
                placeholder="Search rider, locality, phone..."
                className="pl-8 pr-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#17191E] text-xs text-[#1C1C1C] dark:text-neutral-100 w-52 focus:outline-none focus:border-brand"
              />
            </div>

            <select
              aria-label="Filter fleet by city"
              value={fleetCityFilter}
              onChange={(e) => setFleetCityFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#17191E] text-xs font-medium text-[#1C1C1C] dark:text-neutral-100"
            >
              {cityFilterOptions.map((c) => (
                <option key={c} value={c}>
                  {c === "All" ? `All Cities (${cityFilterOptions.length - 1})` : c}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter fleet by status"
              value={fleetStatusFilter}
              onChange={(e) => setFleetStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#17191E] text-xs font-medium text-[#1C1C1C] dark:text-neutral-100"
            >
              <option value="all">All Partners</option>
              <option value="available">Available Online</option>
              <option value="busy">Busy on Delivery</option>
              <option value="offline">Offline</option>
              <option value="live_human">Registered Riders</option>
              <option value="regional_seed">Regional Fleet Hubs</option>
            </select>
          </div>
        </div>

        {filteredFleet.length === 0 ? (
          <div className="p-8 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 text-center text-xs text-neutral-500 dark:text-neutral-400">
            No delivery partners match the selected city or search filter.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {paginatedFleet.map((p) => {
                const isBusyPartner = Boolean(p.activeOrderId) || p.isAvailable === false;
                const isSeeded = isSeededFleetPartner(p);
                return (
                  <div
                    key={`dir-${p.uid}`}
                    className="p-4 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-[#1C1C1C] dark:text-neutral-100 truncate flex items-center gap-1.5">
                          <Bike className="w-4 h-4 text-brand shrink-0" />
                          <span className="truncate">{p.displayName}</span>
                        </div>
                        <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                          {p.vehicleType || "Rider"} · {p.locality}, {p.city}
                        </div>
                      </div>

                      <span
                        className={`text-[11px] font-bold shrink-0 ${
                          !p.isOnline
                            ? "text-neutral-500"
                            : isBusyPartner
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-[#24963F]"
                        }`}
                      >
                        {!p.isOnline
                          ? "Offline"
                          : isBusyPartner
                            ? "Busy"
                            : "Available"}
                      </span>
                    </div>

                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums space-y-0.5">
                      <div>
                        {p.phone ? `${p.phone} · ` : ""}GPS:{" "}
                        {Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng))
                          ? `${Number(p.lat).toFixed(4)}, ${Number(p.lng).toFixed(4)}`
                          : "Pending"}
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span>{isSeeded ? "Regional Fleet Hub" : "Registered Partner App"}</span>
                        <span>{formatShortTime(p.locationUpdatedAt)}</span>
                      </div>
                      {p.activeOrderId && (
                        <div className="font-semibold text-brand">
                          Active Order: #{p.activeOrderId.slice(-6).toUpperCase()}
                        </div>
                      )}
                      {!p.activeOrderId && p.isOnline && p.isAvailable && (
                        <div className="inline-flex items-center gap-1 text-[#24963F] font-semibold">
                          <CheckCircle2 className="w-3 h-3" />
                          Ready for auto &amp; manual dispatch
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {totalFleetPages > 1 && (
              <div className="flex items-center justify-between gap-3 pt-2 text-xs text-neutral-600 dark:text-neutral-400">
                <span className="tabular-nums">
                  Page {fleetPage} of {totalFleetPages} ({filteredFleet.length} riders)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={fleetPage <= 1}
                    onClick={() => setFleetPage((p) => Math.max(1, p - 1))}
                    className="px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#17191E] font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={fleetPage >= totalFleetPages}
                    onClick={() => setFleetPage((p) => Math.min(totalFleetPages, p + 1))}
                    className="px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#17191E] font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
};

export { AdminDispatchTab };
