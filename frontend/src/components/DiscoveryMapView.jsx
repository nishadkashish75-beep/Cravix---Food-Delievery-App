import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AdvancedMarker,
  Circle,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary
} from "@vis.gl/react-google-maps";
import { ExternalLink, Loader2, MapPin, Navigation, Search, Star } from "lucide-react";
import {
  dispatchMapsQuotaExceeded,
  findNearestHub,
  getLocalityCoords,
  getRestaurantCoords,
  isMapsQuotaError
} from "../utils/coordinates";
import { formatCurrency } from "../utils/validation";
import { FoodImage } from "./FoodImage";

const MapViewportSync = ({ center, zoom }) => {
  const map = useMap();
  const prevRef = useRef({ lat: center.lat, lng: center.lng, zoom });
  useEffect(() => {
    if (!map) return;
    const prev = prevRef.current;
    if (prev.lat !== center.lat || prev.lng !== center.lng) {
      map.panTo(center);
    }
    if (prev.zoom !== zoom) {
      map.setZoom(zoom);
    }
    prevRef.current = { lat: center.lat, lng: center.lng, zoom };
  }, [map, center, zoom]);
  return null;
};

const RestaurantPin = ({
  restaurant,
  isSelected,
  routeEstimate,
  onSelectMarker,
  onCloseInfo,
  onOpenMenu
}) => {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const coords = useMemo(() => getRestaurantCoords(restaurant), [restaurant]);
  return <>
      <AdvancedMarker
    ref={markerRef}
    position={coords}
    title={`${restaurant.name} \xB7 ${restaurant.distanceKm.toFixed(1)} km \xB7 ${restaurant.rating.toFixed(1)}\u2605`}
    onClick={() => onSelectMarker(restaurant.id)}
  >
        <Pin
    background={isSelected ? "#1C1C1C" : "#E23744"}
    borderColor={isSelected ? "#000000" : "#9B1C26"}
    glyphColor="#FFFFFF"
    scale={isSelected ? 1.25 : 1}
  />
      </AdvancedMarker>

      {isSelected && marker && <InfoWindow anchor={marker} maxWidth={270} onCloseClick={onCloseInfo}>
          <div className="p-1 space-y-2 text-[#1C1C1C]">
            <div className="flex items-start gap-2.5">
              <div className="w-14 h-14 rounded-lg overflow-hidden shrink-0 bg-neutral-100">
                <FoodImage
    src={restaurant.imageUrl}
    alt={restaurant.name}
    className="w-full h-full object-cover"
  />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold leading-snug">{restaurant.name}</div>
                <div className="text-[11px] text-neutral-500 truncate">{restaurant.cuisines}</div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs font-semibold tabular-nums">
                  <span className="inline-flex items-center gap-0.5 text-[#24963F]">
                    <Star className="w-3 h-3 fill-current" />
                    {restaurant.rating.toFixed(1)}
                  </span>
                  <span className="text-neutral-300">·</span>
                  <span className="text-brand">{restaurant.distanceKm.toFixed(1)} km</span>
                  <span className="text-neutral-300">·</span>
                  <span>{restaurant.deliveryTimeMins} mins</span>
                </div>
                <div className="text-[11px] text-neutral-600 font-medium tabular-nums">
                  {formatCurrency(restaurant.costForTwo)} for 2
                </div>
              </div>
            </div>

            {routeEstimate && <div className="px-2 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-800 font-medium tabular-nums">
                Road route: {routeEstimate.distanceKm} km · ~{routeEstimate.durationMins} min drive
              </div>}

            <button
    type="button"
    onClick={() => onOpenMenu(restaurant)}
    className="w-full py-1.5 px-3 rounded-lg bg-brand hover:bg-brand-dark text-white text-xs font-bold cursor-pointer"
  >
              Order from Menu
            </button>
          </div>
        </InfoWindow>}
    </>;
};
const QUICK_GROUNDING_PROMPTS = [
  "Top-rated biryani and North Indian spots nearby",
  "Popular specialty cafes and dessert bars",
  "Best pure vegetarian restaurants open nearby"
];
const DiscoveryMapView = ({
  location,
  restaurants,
  maxRadiusKm,
  onChangeRadiusKm,
  onChangeLocation,
  onSelectRestaurant,
  mapsEnabled,
  quotaExceeded,
  compact = false
}) => {
  const routesLib = useMapsLibrary("routes");
  const [selectedRestId, setSelectedRestId] = useState(null);
  const [routeCache, setRouteCache] = useState({});
  const routeCacheRef = useRef(routeCache);
  routeCacheRef.current = routeCache;
  const groundingAbortRef = useRef(null);
  const [nearbyQuery, setNearbyQuery] = useState(QUICK_GROUNDING_PROMPTS[0]);
  const [groundedText, setGroundedText] = useState("");
  const [groundedPlaces, setGroundedPlaces] = useState([]);
  const [groundingLoading, setGroundingLoading] = useState(false);
  const [groundingError, setGroundingError] = useState(null);
  const centerCoords = useMemo(() => getLocalityCoords(location), [location]);
  useEffect(() => {
    setRouteCache({});
    setSelectedRestId(null);
  }, [centerCoords.lat, centerCoords.lng]);
  useEffect(() => {
    if (!selectedRestId || !routesLib || !mapsEnabled || quotaExceeded) return;
    const cacheKey = `${selectedRestId}_${centerCoords.lat.toFixed(4)}_${centerCoords.lng.toFixed(4)}`;
    if (routeCacheRef.current[cacheKey]) return;
    const selectedRest = restaurants.find((r) => r.id === selectedRestId);
    if (!selectedRest) return;
    const restCoords = getRestaurantCoords(selectedRest);
    const RouteClass = routesLib.Route;
    if (!RouteClass?.computeRoutes) return;
    let cancelled = false;
    RouteClass.computeRoutes({
      origin: restCoords,
      destination: centerCoords,
      travelMode: "DRIVING",
      fields: ["distanceMeters", "durationMillis"]
    }).then((res) => {
      if (cancelled) return;
      const primary = res?.routes?.[0];
      if (!primary) return;
      const est = {
        distanceKm: Number(((primary.distanceMeters ?? selectedRest.distanceKm * 1e3) / 1e3).toFixed(1)),
        durationMins: Math.max(6, Math.round((primary.durationMillis ?? 9e5) / 6e4))
      };
      setRouteCache((prev) => ({ ...prev, [cacheKey]: est }));
    }).catch((err) => {
      if (cancelled || err?.name === "AbortError") return;
      if (isMapsQuotaError(err)) {
        dispatchMapsQuotaExceeded();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [selectedRestId, routesLib, mapsEnabled, quotaExceeded, restaurants, centerCoords]);
  const handlePinDrop = useCallback(
    (lat, lng) => {
      if (!onChangeLocation) return;
      const nearest = findNearestHub(lat, lng);
      const label = nearest.distanceKm <= 8 ? nearest.locality : `Pinned Spot (${nearest.locality})`;
      onChangeLocation({
        city: nearest.city,
        locality: label,
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6))
      });
    },
    [onChangeLocation]
  );
  const fetchMapsGrounding = useCallback(
    async (customQuery = "") => {
      const q = (customQuery || nearbyQuery).trim();
      if (!q) return;
      if (groundingAbortRef.current) {
        groundingAbortRef.current.abort();
      }
      const controller = new AbortController();
      groundingAbortRef.current = controller;
      setGroundingLoading(true);
      setGroundingError(null);
      try {
        const res = await fetch("/api/gemini/maps-nearby", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            city: location.city,
            locality: location.locality,
            latitude: centerCoords.lat,
            longitude: centerCoords.lng,
            query: q
          })
        });
        const data = await res.json();
        if (controller.signal.aborted) return;
        if (!res.ok) {
          throw new Error(data.error || "Unable to load nearby Google Maps places.");
        }
        setGroundedText(data.text || "");
        setGroundedPlaces(Array.isArray(data.places) ? data.places : []);
      } catch (err) {
        if (controller.signal.aborted || err?.name === "AbortError") return;
        setGroundingError(
          err instanceof Error ? err.message : "Unable to reach Maps Grounding service."
        );
      } finally {
        if (!controller.signal.aborted) {
          setGroundingLoading(false);
        }
      }
    },
    [location.city, location.locality, centerCoords.lat, centerCoords.lng, nearbyQuery]
  );
  useEffect(() => {
    if (compact) return;
    fetchMapsGrounding(QUICK_GROUNDING_PROMPTS[0]);
    return () => {
      if (groundingAbortRef.current) {
        groundingAbortRef.current.abort();
        groundingAbortRef.current = null;
      }
    };
  }, [compact, location.city, location.locality, centerCoords.lat, centerCoords.lng]);
  const mapBox = <div className="bg-white dark:bg-[#17191E] rounded-2xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
      <div className="px-4 sm:px-5 py-3 border-b border-neutral-100 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100 truncate">
            Real Google Map · Nearby Kitchens in {location.locality} (within {maxRadiusKm} km)
          </h3>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
            Showing {restaurants.length} partner pin(s) inside your {maxRadiusKm} km delivery circle · Tap or drag green pin to move location
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {onChangeRadiusKm && <div className="flex items-center gap-1 p-0.5 bg-neutral-100 dark:bg-neutral-800 rounded-lg text-[11px] font-semibold">
              <button
    type="button"
    onClick={() => onChangeRadiusKm(5)}
    className={`px-2 py-1 rounded-md cursor-pointer transition-colors ${maxRadiusKm === 5 ? "bg-brand text-white" : "text-neutral-600 dark:text-neutral-300"}`}
  >
                5 km
              </button>
              <button
    type="button"
    onClick={() => onChangeRadiusKm(10)}
    className={`px-2 py-1 rounded-md cursor-pointer transition-colors ${maxRadiusKm === 10 ? "bg-brand text-white" : "text-neutral-600 dark:text-neutral-300"}`}
  >
                10 km
              </button>
            </div>}
          <span className="hidden sm:inline text-xs font-mono text-neutral-500 dark:text-neutral-400 tabular-nums">
            {centerCoords.lat.toFixed(3)}, {centerCoords.lng.toFixed(3)}
          </span>
        </div>
      </div>

      {mapsEnabled && !quotaExceeded ? <div className={`w-full relative ${compact ? "h-[260px] sm:h-[300px]" : "h-[420px] sm:h-[500px]"}`}>
          <GoogleMap
    mapId="DEMO_MAP_ID"
    defaultCenter={centerCoords}
    defaultZoom={maxRadiusKm <= 5 ? 13 : 12}
    gestureHandling="greedy"
    disableDefaultUI={false}
    streetViewControl={false}
    mapTypeControl={false}
    internalUsageAttributionIds={["gmp_mcp_codeassist_v1_aistudio"]}
    onClick={(ev) => {
      if (ev.detail.latLng) {
        handlePinDrop(ev.detail.latLng.lat, ev.detail.latLng.lng);
      }
    }}
    className="w-full h-full"
  >
            <MapViewportSync center={centerCoords} zoom={maxRadiusKm <= 5 ? 13 : 12} />
            {
    /* Hyperlocal Delivery Zone Circle (5 km or 10 km) */
  }
            <Circle
    center={centerCoords}
    radius={maxRadiusKm * 1e3}
    clickable={false}
    strokeColor="#E23744"
    strokeOpacity={0.7}
    strokeWeight={2}
    fillColor="#E23744"
    fillOpacity={0.07}
  />

            {
    /* Draggable Delivery Location Pin */
  }
            <AdvancedMarker
    position={centerCoords}
    draggable={Boolean(onChangeLocation)}
    onDragEnd={(ev) => {
      if (ev.latLng) {
        handlePinDrop(ev.latLng.lat(), ev.latLng.lng());
      }
    }}
    title={`Your delivery pin: ${location.locality} (drag to adjust)`}
  >
              <Pin background="#24963F" borderColor="#166534" glyphColor="#FFFFFF" scale={1.15} />
            </AdvancedMarker>

            {
    /* Partner Kitchen Markers Strictly Within Radius */
  }
            {restaurants.map((rest) => {
    const cacheKey = `${rest.id}_${centerCoords.lat.toFixed(4)}_${centerCoords.lng.toFixed(4)}`;
    return <RestaurantPin
      key={rest.id}
      restaurant={rest}
      userCenter={centerCoords}
      isSelected={selectedRestId === rest.id}
      routeEstimate={routeCache[cacheKey] || null}
      onSelectMarker={(id) => setSelectedRestId(id)}
      onCloseInfo={() => setSelectedRestId(null)}
      onOpenMenu={onSelectRestaurant}
    />;
  })}
          </GoogleMap>
        </div> : <div className="p-8 h-[240px] flex flex-col items-center justify-center text-center bg-neutral-50 dark:bg-[#14161B] space-y-2.5">
          <MapPin className="w-7 h-7 text-brand" />
          <div className="space-y-1 max-w-sm">
            <p className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
              {quotaExceeded ? "Interactive Map paused due to quota limit" : "Loading Interactive Google Map..."}
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Nearby restaurants within {maxRadiusKm} km are still filtered and ready to order below.
            </p>
          </div>
        </div>}
    </div>;
  if (compact) {
    return mapBox;
  }
  return <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {
    /* Interactive Google Map */
  }
      <div className="lg:col-span-7">{mapBox}</div>

      {
    /* Real-World Nearby Places via Gemini Maps Grounding */
  }
      <div className="lg:col-span-5 bg-white dark:bg-[#17191E] rounded-2xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-100 dark:border-neutral-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
                Explore Nearby with Google Maps Data
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Real-world spots &amp; reviews around {location.locality} grounded via Gemini
              </p>
            </div>
            <Navigation className="w-4 h-4 text-brand shrink-0" />
          </div>

          <form
    onSubmit={(e) => {
      e.preventDefault();
      fetchMapsGrounding();
    }}
    className="flex gap-2"
  >
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
    type="text"
    value={nearbyQuery}
    onChange={(e) => setNearbyQuery(e.target.value)}
    placeholder="Ask about real spots nearby..."
    className="w-full pl-8 pr-3 py-2 text-xs bg-neutral-50 dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-brand"
  />
            </div>
            <button
    type="submit"
    disabled={groundingLoading}
    className="px-3.5 py-2 rounded-xl bg-brand hover:bg-brand-dark disabled:opacity-60 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
  >
              {groundingLoading ? "Searching..." : "Find Spots"}
            </button>
          </form>

          <div className="flex flex-wrap gap-1.5">
            {QUICK_GROUNDING_PROMPTS.map((preset) => <button
    key={preset}
    type="button"
    onClick={() => {
      setNearbyQuery(preset);
      fetchMapsGrounding(preset);
    }}
    className="px-2.5 py-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-[11px] font-medium text-neutral-700 dark:text-neutral-300 cursor-pointer"
  >
                {preset}
              </button>)}
          </div>
        </div>

        <div className="p-5 space-y-4 max-h-[420px] overflow-y-auto">
          {groundingLoading && <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
              <Loader2 className="w-5 h-5 animate-spin text-brand" />
              <span>Checking Google Maps places near {location.locality}...</span>
            </div>}

          {!groundingLoading && groundingError && <div className="p-3.5 rounded-xl bg-brand/10 text-brand text-xs font-medium">
              {groundingError}
            </div>}

          {!groundingLoading && !groundingError && groundedText && <div className="text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed whitespace-pre-line">
              {groundedText}
            </div>}

          {
    /* Mandatory Grounding Chunks Display: Clickable Google Maps URIs + Review Snippets */
  }
          {!groundingLoading && groundedPlaces.length > 0 && <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 space-y-2.5">
              <h4 className="text-xs font-bold text-[#1C1C1C] dark:text-neutral-100">
                Google Maps Sources ({groundedPlaces.length})
              </h4>
              <div className="space-y-2.5">
                {groundedPlaces.map((place, idx) => <div
    key={`${place.uri}_${idx}`}
    className="p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#1F2229] space-y-1.5"
  >
                    <a
    href={place.uri}
    target="_blank"
    rel="noopener noreferrer"
    className="inline-flex items-center gap-1.5 text-xs font-bold text-brand hover:underline"
  >
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      <span>{place.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>

                    {place.reviewSnippets && place.reviewSnippets.length > 0 && <div className="space-y-1 pl-5">
                        {place.reviewSnippets.map((snip, sIdx) => <div key={sIdx} className="text-[11px] text-neutral-600 dark:text-neutral-400 leading-snug">
                            "{snip.text}"
                            {snip.author && <span className="text-neutral-400 dark:text-neutral-500">
                                {" "}
                                — {snip.author}
                              </span>}
                          </div>)}
                      </div>}
                  </div>)}
              </div>
            </div>}
        </div>
      </div>
    </div>;
};
export {
  DiscoveryMapView
};
