import { CITIES_CONFIG } from "../data/seedCatalog";
function getDistanceKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => deg * Math.PI / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
function getLocalityCoords(location) {
  if (typeof location.lat === "number" && typeof location.lng === "number" && Number.isFinite(location.lat) && Number.isFinite(location.lng)) {
    return { lat: location.lat, lng: location.lng };
  }
  const cityMatch = CITIES_CONFIG.find((c) => c.city.toLowerCase() === location.city.toLowerCase()) || CITIES_CONFIG[0];
  const locMatch = cityMatch.localities.find(
    (l) => l.name.toLowerCase() === location.locality.toLowerCase()
  ) || cityMatch.localities[0];
  return { lat: locMatch.lat, lng: locMatch.lng };
}
function getRestaurantCoords(restaurant) {
  if (typeof restaurant.lat === "number" && typeof restaurant.lng === "number" && Number.isFinite(restaurant.lat) && Number.isFinite(restaurant.lng)) {
    return { lat: restaurant.lat, lng: restaurant.lng };
  }
  const base = getLocalityCoords({ city: restaurant.city, locality: restaurant.locality });
  let hash = 2166136261;
  for (let i = 0; i < restaurant.id.length; i++) {
    hash ^= restaurant.id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const uhash = hash >>> 0;
  const angle = uhash % 360 * Math.PI / 180;
  const radiusKm = 0.65 + (uhash >> 8) % 270 / 100;
  const latDegPerKm = 1 / 110.574;
  const lngDegPerKm = 1 / (111.32 * Math.max(0.2, Math.cos(base.lat * Math.PI / 180)));
  return {
    lat: Number((base.lat + Math.sin(angle) * radiusKm * latDegPerKm).toFixed(6)),
    lng: Number((base.lng + Math.cos(angle) * radiusKm * lngDegPerKm).toFixed(6))
  };
}
function offsetCoordsByKm(center, distanceKm, bearingDeg) {
  const rad = bearingDeg * Math.PI / 180;
  const latDegPerKm = 1 / 110.574;
  const lngDegPerKm = 1 / (111.32 * Math.max(0.2, Math.cos(center.lat * Math.PI / 180)));
  return {
    lat: Number((center.lat + Math.sin(rad) * distanceKm * latDegPerKm).toFixed(6)),
    lng: Number((center.lng + Math.cos(rad) * distanceKm * lngDegPerKm).toFixed(6))
  };
}
function enrichRestaurantWithRealDistance(restaurant, userCoords) {
  const restCoords = getRestaurantCoords(restaurant);
  const rawKm = getDistanceKm(userCoords.lat, userCoords.lng, restCoords.lat, restCoords.lng);
  const distanceKm = Number(Math.max(0.4, rawKm).toFixed(1));
  const deliveryTimeMins = Math.min(58, Math.max(14, Math.round(13 + distanceKm * 3.1)));
  return {
    ...restaurant,
    lat: restCoords.lat,
    lng: restCoords.lng,
    distanceKm,
    deliveryTimeMins
  };
}
function findNearestHub(lat, lng) {
  let closestCity = CITIES_CONFIG[0].city;
  let closestLocality = CITIES_CONFIG[0].localities[0].name;
  let minDistance = Infinity;
  for (const city of CITIES_CONFIG) {
    for (const loc of city.localities) {
      const dist = getDistanceKm(lat, lng, loc.lat, loc.lng);
      if (dist < minDistance) {
        minDistance = dist;
        closestCity = city.city;
        closestLocality = loc.name;
      }
    }
  }
  return {
    city: closestCity,
    locality: closestLocality,
    distanceKm: Number(minDistance.toFixed(1))
  };
}
function isMapsQuotaError(err) {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes("OVER_QUERY_LIMIT") || msg.includes("RESOURCE_EXHAUSTED") || msg.includes("OverQuotaMapError") || msg.includes("QuotaExceededError") || msg.includes("429");
}
function dispatchMapsQuotaExceeded() {
  window.dispatchEvent(new CustomEvent("gmp-quota-exceeded"));
}
export {
  dispatchMapsQuotaExceeded,
  enrichRestaurantWithRealDistance,
  findNearestHub,
  getDistanceKm,
  getLocalityCoords,
  getRestaurantCoords,
  isMapsQuotaError,
  offsetCoordsByKm
};
