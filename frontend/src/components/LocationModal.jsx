import { useEffect, useMemo, useRef, useState } from "react";
import { Compass, Loader2, MapPin, Navigation, Search, X } from "lucide-react";
import {
  AdvancedMarker,
  Circle,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary
} from "@vis.gl/react-google-maps";
import { CITIES_CONFIG } from "../data/seedCatalog";
import { useAutocompleteSuggestions } from "../hooks/useAutocompleteSuggestions";
import {
  dispatchMapsQuotaExceeded,
  findNearestHub,
  getLocalityCoords,
  isMapsQuotaError
} from "../utils/coordinates";
const LocationMapViewportSync = ({ center, zoom }) => {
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
const PlacesSearchBox = ({ selectedCity, onPickPlace }) => {
  const placesLib = useMapsLibrary("places");
  const [query, setQuery] = useState("");
  const [resolving, setResolving] = useState(false);
  const [placeErr, setPlaceErr] = useState(null);
  const cityBias = useMemo(
    () => getLocalityCoords({ city: selectedCity, locality: "All Localities" }),
    [selectedCity]
  );
  const { suggestions, isLoading, error, resetSession } = useAutocompleteSuggestions(
    query,
    Boolean(placesLib),
    cityBias
  );
  const handleSelectSuggestion = async (suggestion) => {
    if (!placesLib || !suggestion.placePrediction) return;
    setResolving(true);
    setPlaceErr(null);
    try {
      const place = suggestion.placePrediction.toPlace();
      await place.fetchFields({
        fields: ["displayName", "formattedAddress", "location"]
      });
      const loc = place.location;
      const lat = typeof loc?.lat === "function" ? loc.lat() : Number(loc?.lat);
      const lng = typeof loc?.lng === "function" ? loc.lng() : Number(loc?.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        setPlaceErr("Selected place did not include coordinates. Please try another address.");
        setResolving(false);
        return;
      }
      const nearest = findNearestHub(lat, lng);
      const displayLabel = place.displayName || suggestion.placePrediction.mainText?.text || nearest.locality;
      resetSession();
      setQuery("");
      setResolving(false);
      onPickPlace({
        city: nearest.city,
        locality: displayLabel,
        lat,
        lng,
        formattedAddress: place.formattedAddress || void 0
      });
    } catch (err) {
      setResolving(false);
      if (isMapsQuotaError(err)) {
        dispatchMapsQuotaExceeded();
      }
      setPlaceErr("Unable to fetch place details. Please pick a locality below.");
    }
  };
  return <div className="space-y-2">
      <label className="block text-xs font-semibold text-neutral-500 dark:text-neutral-400">
        Search any street, landmark, or neighborhood (Google Places)
      </label>
      <div className="relative">
        <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
    type="text"
    value={query}
    onChange={(e) => setQuery(e.target.value)}
    placeholder="Search e.g. 100 Feet Road Indiranagar, Linking Road Bandra..."
    className="w-full pl-10 pr-9 py-2.5 text-sm bg-neutral-50 dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-brand"
  />
        {(isLoading || resolving) && <Loader2 className="w-4 h-4 text-brand animate-spin absolute right-3 top-1/2 -translate-y-1/2" />}
      </div>

      {(error || placeErr) && <p className="text-xs text-brand font-medium">{placeErr || error}</p>}

      {suggestions.length > 0 && <ul className="border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-[#1F2229] divide-y divide-neutral-100 dark:divide-neutral-800 shadow-lg max-h-56 overflow-y-auto">
          {suggestions.map((suggestion, idx) => {
    const pred = suggestion.placePrediction;
    if (!pred) return null;
    return <li key={`${pred.placeId}_${idx}`}>
                <button
      type="button"
      disabled={resolving}
      onClick={() => handleSelectSuggestion(suggestion)}
      className="w-full px-3.5 py-2.5 text-left hover:bg-neutral-50 dark:hover:bg-neutral-800 flex items-start gap-2.5 transition-colors cursor-pointer"
    >
                  <MapPin className="w-4 h-4 text-brand shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#1C1C1C] dark:text-neutral-100 truncate">
                      {pred.mainText?.text || pred.text.text}
                    </div>
                    {pred.secondaryText?.text && <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                        {pred.secondaryText.text}
                      </div>}
                  </div>
                </button>
              </li>;
  })}
        </ul>}
    </div>;
};
const LocationModal = ({
  isOpen,
  onClose,
  currentLocation,
  onSelectLocation,
  savedAddresses,
  mapsEnabled,
  maxRadiusKm = 10
}) => {
  const [selectedCity, setSelectedCity] = useState(currentLocation.city);
  const [citySearch, setCitySearch] = useState("");
  const [localitySearch, setLocalitySearch] = useState("");
  const [detecting, setDetecting] = useState(false);
  const [geoMessage, setGeoMessage] = useState(null);
  const [pinnedCoords, setPinnedCoords] = useState(
    () => getLocalityCoords(currentLocation)
  );
  const [hasCustomPin, setHasCustomPin] = useState(false);
  useEffect(() => {
    if (!isOpen) return;
    setSelectedCity(currentLocation.city);
    setPinnedCoords(getLocalityCoords(currentLocation));
    setHasCustomPin(false);
    setGeoMessage(null);
  }, [isOpen, currentLocation]);
  const cityConfig = useMemo(
    () => CITIES_CONFIG.find((c) => c.city === selectedCity) || CITIES_CONFIG[0],
    [selectedCity]
  );
  const filteredCities = useMemo(() => {
    const q = citySearch.trim().toLowerCase();
    if (!q) return CITIES_CONFIG;
    return CITIES_CONFIG.filter(
      (c) => c.city.toLowerCase().includes(q) || c.state.toLowerCase().includes(q) || c.localities.some((l) => l.name.toLowerCase().includes(q))
    );
  }, [citySearch]);
  const filteredLocalities = useMemo(() => {
    const query = localitySearch.trim().toLowerCase();
    if (!query) return cityConfig.localities;
    return cityConfig.localities.filter(
      (loc) => loc.name.toLowerCase().includes(query) || cityConfig.city.toLowerCase().includes(query) || cityConfig.state.toLowerCase().includes(query)
    );
  }, [cityConfig, localitySearch]);
  const directLocalityMatches = useMemo(() => {
    const q = citySearch.trim().toLowerCase();
    if (q.length < 2) return [];
    const matches = [];
    for (const cfg of CITIES_CONFIG) {
      for (const loc of cfg.localities) {
        if (loc.name.toLowerCase().includes(q)) {
          matches.push({
            city: cfg.city,
            state: cfg.state,
            name: loc.name,
            lat: loc.lat,
            lng: loc.lng
          });
          if (matches.length >= 6) return matches;
        }
      }
    }
    return matches;
  }, [citySearch]);
  const totalTownVillageCount = useMemo(
    () => CITIES_CONFIG.reduce((sum, cfg) => sum + cfg.localities.length, 0),
    []
  );
  const pinnedNearest = useMemo(
    () => findNearestHub(pinnedCoords.lat, pinnedCoords.lng),
    [pinnedCoords.lat, pinnedCoords.lng]
  );
  if (!isOpen) return null;
  const handlePinMove = (lat, lng) => {
    const cleanLat = Number(lat.toFixed(6));
    const cleanLng = Number(lng.toFixed(6));
    setPinnedCoords({ lat: cleanLat, lng: cleanLng });
    setHasCustomPin(true);
    const nearest = findNearestHub(cleanLat, cleanLng);
    setSelectedCity(nearest.city);
  };
  const handleConfirmPin = () => {
    const nearest = findNearestHub(pinnedCoords.lat, pinnedCoords.lng);
    const label = nearest.distanceKm <= 8 ? nearest.locality : `Pinned Spot (${nearest.locality})`;
    onSelectLocation({
      city: nearest.city,
      locality: label,
      lat: pinnedCoords.lat,
      lng: pinnedCoords.lng
    });
    onClose();
  };
  const handleDetectGps = () => {
    if (!navigator.geolocation) {
      setGeoMessage("Browser geolocation is unavailable. Pick a city and locality below.");
      return;
    }
    setDetecting(true);
    setGeoMessage(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const cleanLat = Number(pos.coords.latitude.toFixed(6));
        const cleanLng = Number(pos.coords.longitude.toFixed(6));
        const nearest = findNearestHub(cleanLat, cleanLng);
        const label = nearest.distanceKm <= 8 ? nearest.locality : `Pinned Spot (${nearest.locality})`;
        setDetecting(false);
        setSelectedCity(nearest.city);
        setPinnedCoords({ lat: cleanLat, lng: cleanLng });
        onSelectLocation({
          city: nearest.city,
          locality: label,
          lat: cleanLat,
          lng: cleanLng
        });
        setGeoMessage(
          `Detected GPS (${cleanLat.toFixed(3)}, ${cleanLng.toFixed(3)}) \u2014 matched delivery zone near ${nearest.locality}, ${nearest.city}`
        );
        setTimeout(() => {
          onClose();
        }, 700);
      },
      () => {
        setDetecting(false);
        setGeoMessage("Location permission denied. Please choose your locality or drop a pin below.");
      },
      { enableHighAccuracy: false, timeout: 6e3 }
    );
  };
  return <div
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4"
    role="dialog"
    aria-modal="true"
    aria-labelledby="location-modal-title"
  >
      <div className="w-full max-w-xl bg-white dark:bg-[#17191E] rounded-2xl shadow-2xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between">
          <div>
            <h2 id="location-modal-title" className="text-lg font-bold text-[#1C1C1C] dark:text-neutral-100">
              Select Delivery Location
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Only kitchens within {maxRadiusKm} km of your selected locality or pin will be shown
            </p>
          </div>
          <button
    type="button"
    onClick={onClose}
    aria-label="Close location modal"
    className="p-2 rounded-lg text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
  >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {
    /* Google Places Real Address Autocomplete */
  }
          {mapsEnabled && <PlacesSearchBox
    selectedCity={selectedCity}
    onPickPlace={(loc) => {
      setSelectedCity(loc.city);
      onSelectLocation(loc);
      onClose();
    }}
  />}

          {
    /* Interactive Google Map Pin-Drop Preview */
  }
          {mapsEnabled && <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-hidden bg-neutral-50 dark:bg-[#1F2229]">
              <div className="px-3.5 py-2 border-b border-neutral-200/80 dark:border-neutral-800 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100">
                  Pin exact spot on Google Map ({maxRadiusKm} km zone)
                </span>
                <span className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 tabular-nums">
                  {pinnedCoords.lat.toFixed(4)}, {pinnedCoords.lng.toFixed(4)}
                </span>
              </div>
              <div className="h-44 sm:h-48 w-full">
                <GoogleMap
    mapId="DEMO_MAP_ID"
    defaultCenter={pinnedCoords}
    defaultZoom={maxRadiusKm <= 5 ? 13 : 12}
    gestureHandling="greedy"
    disableDefaultUI={true}
    zoomControl={true}
    internalUsageAttributionIds={["gmp_mcp_codeassist_v1_aistudio"]}
    onClick={(ev) => {
      if (ev.detail.latLng) {
        handlePinMove(ev.detail.latLng.lat, ev.detail.latLng.lng);
      }
    }}
    className="w-full h-full"
  >
                  <LocationMapViewportSync center={pinnedCoords} zoom={maxRadiusKm <= 5 ? 13 : 12} />
                  <Circle
    center={pinnedCoords}
    radius={maxRadiusKm * 1e3}
    clickable={false}
    strokeColor="#E23744"
    strokeOpacity={0.75}
    strokeWeight={2}
    fillColor="#E23744"
    fillOpacity={0.08}
  />
                  <AdvancedMarker
    position={pinnedCoords}
    draggable={true}
    onDragEnd={(ev) => {
      if (ev.latLng) {
        handlePinMove(ev.latLng.lat(), ev.latLng.lng());
      }
    }}
    title="Drag pin to set your exact delivery location"
  >
                    <Pin background="#24963F" borderColor="#166534" glyphColor="#FFFFFF" scale={1.1} />
                  </AdvancedMarker>
                </GoogleMap>
              </div>
              <div className="px-3.5 py-2 border-t border-neutral-200/80 dark:border-neutral-800 flex items-center justify-between gap-2 bg-white dark:bg-[#17191E]">
                <span className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                  {hasCustomPin ? `Near ${pinnedNearest.locality}, ${pinnedNearest.city} (${pinnedNearest.distanceKm} km from hub)` : "Tap map or drag green pin to set exact delivery spot"}
                </span>
                {hasCustomPin && <button
    type="button"
    onClick={handleConfirmPin}
    className="px-3 py-1.5 rounded-lg bg-brand hover:bg-brand-dark text-white text-xs font-bold shrink-0 cursor-pointer"
  >
                    Confirm Pin
                  </button>}
              </div>
            </div>}

          {
    /* Detect Current Location Button */
  }
          <button
    type="button"
    onClick={handleDetectGps}
    disabled={detecting}
    className="w-full flex items-center justify-between px-4 py-3.5 rounded-xl border border-brand/30 bg-brand/[0.05] dark:bg-brand/10 hover:bg-brand/[0.1] transition-colors text-left cursor-pointer"
  >
            <div className="flex items-center gap-3">
              <Navigation className="w-5 h-5 text-brand" />
              <div>
                <div className="text-sm font-semibold text-brand">
                  {detecting ? "Detecting GPS coordinates..." : "Detect current location"}
                </div>
                <div className="text-xs text-neutral-600 dark:text-neutral-400">
                  Using device GPS to match nearest Cravix delivery zone
                </div>
              </div>
            </div>
            <Compass className="w-4 h-4 text-brand" />
          </button>

          {geoMessage && <p className="text-xs font-medium text-neutral-700 dark:text-neutral-200 bg-neutral-100 dark:bg-neutral-800 px-3 py-2 rounded-lg">
              {geoMessage}
            </p>}

          {
    /* Saved Addresses if logged in */
  }
          {savedAddresses.length > 0 && <div className="space-y-2">
              <h3 className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                Saved Addresses
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {savedAddresses.map((addr) => <button
    key={addr.id}
    type="button"
    onClick={() => {
      const coords = getLocalityCoords({
        city: addr.city,
        locality: addr.locality
      });
      onSelectLocation({
        city: addr.city,
        locality: addr.locality,
        lat: coords.lat,
        lng: coords.lng,
        formattedAddress: addr.street
      });
      onClose();
    }}
    className="flex items-start gap-2.5 p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#1F2229] hover:border-brand text-left transition-colors cursor-pointer"
  >
                    <MapPin className="w-4 h-4 text-brand mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#1C1C1C] dark:text-neutral-100 truncate">
                        {addr.label}
                      </div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                        {addr.locality}, {addr.city}
                      </div>
                    </div>
                  </button>)}
              </div>
            </div>}

          {
    /* City & State Selector (All 28 States, 8 UTs, Districts & Villages) */
  }
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                Choose State / District / City ({CITIES_CONFIG.length} hubs · {totalTownVillageCount} towns &amp; villages)
              </h3>
              <span className="text-[11px] font-medium text-brand truncate">
                {cityConfig.city}, {cityConfig.state}
              </span>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
    type="text"
    value={citySearch}
    onChange={(e) => setCitySearch(e.target.value)}
    placeholder="Search state, district, city, or village (e.g., Himachal, Chamba, Kasol, Chitkul, Varanasi)..."
    className="w-full pl-9 pr-3 py-2 text-xs bg-neutral-50 dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-brand"
  />
            </div>

            {directLocalityMatches.length > 0 && <div className="space-y-1.5 pt-0.5">
                <p className="text-[11px] font-semibold text-brand">
                  Quick select matching towns &amp; villages
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {directLocalityMatches.map((m) => <button
    key={`${m.city}_${m.name}`}
    type="button"
    onClick={() => {
      setSelectedCity(m.city);
      onSelectLocation({
        city: m.city,
        locality: m.name,
        lat: m.lat,
        lng: m.lng
      });
      onClose();
    }}
    className="flex items-center gap-2 px-3 py-2 rounded-xl border border-brand/30 bg-brand/[0.04] hover:bg-brand/[0.1] text-left transition-colors cursor-pointer"
  >
                      <MapPin className="w-3.5 h-3.5 text-brand shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#1C1C1C] dark:text-neutral-100 truncate">
                          {m.name}
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                          {m.city}, {m.state}
                        </div>
                      </div>
                    </button>)}
                </div>
              </div>}

            <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto pr-1">
              {filteredCities.map((cfg) => {
    const active = selectedCity === cfg.city;
    return <button
      key={cfg.city}
      type="button"
      onClick={() => setSelectedCity(cfg.city)}
      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${active ? "bg-[#1C1C1C] dark:bg-neutral-100 text-white dark:text-[#111318]" : "bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700"}`}
    >
                    {cfg.city} · <span className="opacity-75 font-normal">{cfg.state}</span>
                  </button>;
  })}
              {filteredCities.length === 0 && <p className="text-xs text-neutral-500 dark:text-neutral-400 py-2">
                  No state, district, city, or village matched "{citySearch}".
                </p>}
            </div>
          </div>

          {
    /* Search Locality */
  }
          <div className="relative">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
    type="text"
    value={localitySearch}
    onChange={(e) => setLocalitySearch(e.target.value)}
    placeholder={`Filter cities, towns & villages in ${selectedCity}...`}
    className="w-full pl-10 pr-4 py-2.5 text-sm bg-neutral-50 dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-brand"
  />
          </div>

          {
    /* Localities Grid */
  }
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                Cities, Towns &amp; Villages in {selectedCity}, {cityConfig.state}
              </h3>
              <button
    type="button"
    onClick={() => {
      const coords = getLocalityCoords({
        city: selectedCity,
        locality: "All Localities"
      });
      onSelectLocation({
        city: selectedCity,
        locality: "All Localities",
        lat: coords.lat,
        lng: coords.lng
      });
      onClose();
    }}
    className="text-xs font-semibold text-brand hover:underline cursor-pointer"
  >
                Show all in {selectedCity}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filteredLocalities.map((loc) => {
    const isSelected = currentLocation.city === selectedCity && currentLocation.locality === loc.name;
    return <button
      key={loc.name}
      type="button"
      onClick={() => {
        onSelectLocation({
          city: selectedCity,
          locality: loc.name,
          lat: loc.lat,
          lng: loc.lng
        });
        onClose();
      }}
      className={`flex items-center justify-between px-3.5 py-3 rounded-xl border text-left transition-colors cursor-pointer ${isSelected ? "border-brand bg-brand/[0.06] dark:bg-brand/10" : "border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700 bg-white dark:bg-[#1F2229]"}`}
    >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <MapPin
      className={`w-4 h-4 shrink-0 ${isSelected ? "text-brand" : "text-neutral-400"}`}
    />
                      <span className="text-sm font-medium text-[#1C1C1C] dark:text-neutral-100 truncate">
                        {loc.name}
                      </span>
                    </div>
                    {isSelected && <span className="text-xs font-semibold text-brand shrink-0">
                        Active
                      </span>}
                  </button>;
  })}
              {filteredLocalities.length === 0 && <p className="col-span-2 text-sm text-neutral-500 dark:text-neutral-400 py-4 text-center">
                  No locality matched "{localitySearch}" in {selectedCity}.
                </p>}
            </div>
          </div>
        </div>
      </div>
    </div>;
};
export {
  LocationModal
};
