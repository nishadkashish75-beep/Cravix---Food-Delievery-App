import { getDistanceKm, getLocalityCoords } from "./coordinates";

const OFFER_TIMEOUT_MS = 30000;

function isSeededFleetPartnerId(uid) {
  return String(uid || "").startsWith("dp_seed_");
}

function isPartnerEligibleForDispatch(partner, excludedRiderUids = [], { excludeSeeded = false } = {}) {
  if (!partner || !partner.uid) return false;
  if (excludeSeeded && isSeededFleetPartnerId(partner.uid)) return false;
  if (partner.isOnline !== true) return false;
  if (partner.isAvailable !== true) return false;
  if (partner.activeOrderId && String(partner.activeOrderId).trim() !== "") return false;
  if (Array.isArray(excludedRiderUids) && excludedRiderUids.includes(partner.uid)) return false;
  return true;
}

function getPartnerDistanceToRestaurantKm(partner, restaurantLat, restaurantLng) {
  if (
    !partner ||
    typeof partner.lat !== "number" ||
    typeof partner.lng !== "number" ||
    !Number.isFinite(partner.lat) ||
    !Number.isFinite(partner.lng) ||
    typeof restaurantLat !== "number" ||
    typeof restaurantLng !== "number" ||
    !Number.isFinite(restaurantLat) ||
    !Number.isFinite(restaurantLng)
  ) {
    return Infinity;
  }
  return Number(getDistanceKm(partner.lat, partner.lng, restaurantLat, restaurantLng).toFixed(2));
}

function rankEligiblePartners({
  partners = [],
  restaurantLat,
  restaurantLng,
  excludedRiderUids = [],
  cityFilter = "",
  preferLivePartners = true,
  includeSeeded = true
}) {
  const candidates = (partners || [])
    .filter((partner) =>
      isPartnerEligibleForDispatch(partner, excludedRiderUids, {
        excludeSeeded: !includeSeeded
      })
    )
    .map((partner) => {
      const distanceKm = getPartnerDistanceToRestaurantKm(partner, restaurantLat, restaurantLng);
      const sameCity =
        !cityFilter ||
        String(partner.city || "").trim().toLowerCase() === String(cityFilter).trim().toLowerCase();
      const isSeededFleet = isSeededFleetPartnerId(partner.uid);
      return {
        ...partner,
        distanceKm,
        sameCity,
        isSeededFleet
      };
    })
    .filter((partner) => Number.isFinite(partner.distanceKm));

  candidates.sort((a, b) => {
    if (preferLivePartners && a.isSeededFleet !== b.isSeededFleet) {
      return a.isSeededFleet ? 1 : -1;
    }
    if (a.sameCity !== b.sameCity) {
      return a.sameCity ? -1 : 1;
    }
    return a.distanceKm - b.distanceKm;
  });

  return candidates;
}

function resolveOrderPickupAndDropCoords(order) {
  const pickup =
    typeof order?.restaurantLat === "number" &&
    typeof order?.restaurantLng === "number" &&
    Number.isFinite(order.restaurantLat) &&
    Number.isFinite(order.restaurantLng)
      ? { lat: order.restaurantLat, lng: order.restaurantLng }
      : getLocalityCoords({
          city: order?.deliveryCity || "Bengaluru",
          locality: order?.restaurantLocality || "Indiranagar"
        });

  const drop =
    typeof order?.deliveryLat === "number" &&
    typeof order?.deliveryLng === "number" &&
    Number.isFinite(order.deliveryLat) &&
    Number.isFinite(order.deliveryLng)
      ? { lat: order.deliveryLat, lng: order.deliveryLng }
      : getLocalityCoords({
          city: order?.deliveryCity || "Bengaluru",
          locality: order?.restaurantLocality || "Indiranagar"
        });

  return { pickup, drop };
}

function estimatePickupAndDropDistances(order, partner) {
  const { pickup, drop } = resolveOrderPickupAndDropCoords(order);
  const pickupToDropKm = Number(
    Math.max(0.4, getDistanceKm(pickup.lat, pickup.lng, drop.lat, drop.lng)).toFixed(1)
  );
  const riderToPickupKm =
    partner && typeof partner.lat === "number" && typeof partner.lng === "number"
      ? Number(getDistanceKm(partner.lat, partner.lng, pickup.lat, pickup.lng).toFixed(1))
      : typeof order?.pendingOfferDistanceKm === "number"
        ? Number(order.pendingOfferDistanceKm.toFixed(1))
        : null;
  const totalTripKm = Number(
    ((riderToPickupKm || 0) + pickupToDropKm).toFixed(1)
  );
  return {
    pickup,
    drop,
    riderToPickupKm,
    pickupToDropKm,
    totalTripKm
  };
}

function formatDistanceKm(km) {
  if (typeof km !== "number" || !Number.isFinite(km)) return "—";
  if (km < 1) {
    return `${Math.round(km * 1000)} m`;
  }
  return `${km.toFixed(1)} km`;
}

export {
  OFFER_TIMEOUT_MS,
  estimatePickupAndDropDistances,
  formatDistanceKm,
  getPartnerDistanceToRestaurantKm,
  isPartnerEligibleForDispatch,
  isSeededFleetPartnerId,
  rankEligiblePartners,
  resolveOrderPickupAndDropCoords
};
