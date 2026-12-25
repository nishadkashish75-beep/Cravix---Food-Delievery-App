import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Clock,
  MapPin,
  Plus,
  Search,
  Sparkles,
  Star,
  Store,
  UtensilsCrossed,
  X
} from "lucide-react";
import { hasCustomizableOptions } from "../utils/customizationHelpers";
import { fuzzyMatchText, splitHighlightSegments } from "../utils/fuzzySearch";
import { formatCurrency } from "../utils/validation";
import { FoodImage } from "./FoodImage";
import { VegBadge } from "./VegBadge";

const RECENT_SEARCHES_KEY = "cravix_recent_searches_v1";

function loadRecentSearches() {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((item) => typeof item === "string" && item.trim()).slice(0, 5)
      : [];
  } catch {
    return [];
  }
}

function saveRecentSearch(term) {
  const clean = String(term || "").trim();
  if (!clean || typeof window === "undefined") return loadRecentSearches();
  try {
    const current = loadRecentSearches().filter(
      (item) => item.toLowerCase() !== clean.toLowerCase()
    );
    const next = [clean, ...current].slice(0, 5);
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [clean];
  }
}

function clearRecentSearchesStorage() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(RECENT_SEARCHES_KEY);
  } catch {
    // Ignore storage errors
  }
}

function HighlightedText({ text, ranges }) {
  const segments = splitHighlightSegments(text, ranges);
  return (
    <>
      {segments.map((seg, idx) =>
        seg.highlight ? (
          <mark
            key={`${idx}-${seg.text}`}
            className="bg-brand/15 text-brand dark:bg-rose-500/25 dark:text-rose-300 rounded-xs px-0.5 font-bold"
          >
            {seg.text}
          </mark>
        ) : (
          <span key={`${idx}-${seg.text}`}>{seg.text}</span>
        )
      )}
    </>
  );
}

export const GlobalSearchBar = ({
  value = "",
  onChange,
  restaurants = [],
  localZoneRestaurants = [],
  getMenuItemsForRestaurant,
  location,
  radiusKm = 10,
  pureVegFilter = false,
  onSelectRestaurant,
  onQuickAddDish,
  onSubmitSearch,
  onOpenAssistant,
  variant = "hero",
  placeholder = "Search restaurants or dishes (e.g., Double Cheese Pizza, Biryani, Paneer)..."
}) => {
  const [open, setOpen] = useState(false);
  const [scopeTab, setScopeTab] = useState("all");
  const [activeIndex, setActiveIndex] = useState(-1);
  const [recentSearches, setRecentSearches] = useState(() => loadRecentSearches());
  const containerRef = useRef(null);
  const inputRef = useRef(null);
  const listboxId = useId();

  // Close on click outside
  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [open]);

  // Global "/" or Cmd/Ctrl+K keyboard shortcut to focus search
  useEffect(() => {
    const handleGlobalKey = (event) => {
      const targetTag = event.target?.tagName?.toLowerCase();
      const isEditingText =
        targetTag === "input" ||
        targetTag === "textarea" ||
        targetTag === "select" ||
        event.target?.isContentEditable;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
        return;
      }
      if (!isEditingText && event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", handleGlobalKey);
    return () => window.removeEventListener("keydown", handleGlobalKey);
  }, []);

  // Build unified pool prioritizing in-zone kitchens while keeping catalog reachable
  const searchCatalog = useMemo(() => {
    const seen = new Set();
    const pool = [];

    for (const r of localZoneRestaurants) {
      if (!r?.id || seen.has(r.id)) continue;
      seen.add(r.id);
      pool.push({
        restaurant: r,
        inZone: true,
        items: getMenuItemsForRestaurant ? getMenuItemsForRestaurant(r) : []
      });
    }

    for (const r of restaurants) {
      if (!r?.id || seen.has(r.id)) continue;
      seen.add(r.id);
      const inZone =
        location?.locality === "All Localities"
          ? r.city === location?.city
          : Number(r.distanceKm ?? 999) <= radiusKm;
      pool.push({
        restaurant: r,
        inZone,
        items: getMenuItemsForRestaurant ? getMenuItemsForRestaurant(r) : []
      });
    }

    return pool;
  }, [localZoneRestaurants, restaurants, getMenuItemsForRestaurant, location, radiusKm]);

  // Popular cravings derived dynamically from the active local kitchens
  const popularSuggestions = useMemo(() => {
    const picked = [];
    const seenTerms = new Set();
    const source = localZoneRestaurants.length > 0 ? localZoneRestaurants : restaurants;

    for (const r of source) {
      const items = getMenuItemsForRestaurant ? getMenuItemsForRestaurant(r) : [];
      for (const dish of items) {
        if (pureVegFilter && !dish.isVeg) continue;
        if (dish.isBestseller && dish.isAvailable !== false) {
          const clean = String(dish.name || "").trim();
          const key = clean.toLowerCase();
          if (clean && !seenTerms.has(key)) {
            seenTerms.add(key);
            picked.push(clean);
          }
        }
        if (picked.length >= 6) break;
      }
      if (picked.length >= 6) break;
    }

    if (picked.length < 6) {
      for (const r of source) {
        const clean = String(r.featuredDish || "").trim();
        const key = clean.toLowerCase();
        if (clean && !seenTerms.has(key)) {
          seenTerms.add(key);
          picked.push(clean);
        }
        if (picked.length >= 6) break;
      }
    }

    return picked.slice(0, 6);
  }, [localZoneRestaurants, restaurants, getMenuItemsForRestaurant, pureVegFilter]);

  // Compute fuzzy restaurant + dish matches in real time
  const { restaurantMatches, dishMatches } = useMemo(() => {
    const q = String(value || "").trim();
    if (!q) {
      return { restaurantMatches: [], dishMatches: [] };
    }

    const rHits = [];
    const dHits = [];

    for (const entry of searchCatalog) {
      const { restaurant, inZone, items } = entry;
      if (pureVegFilter && !restaurant.isPureVeg) continue;

      const nameMatch = fuzzyMatchText(q, restaurant.name);
      const cuisineMatch = fuzzyMatchText(q, restaurant.cuisines);
      const featuredMatch = fuzzyMatchText(q, restaurant.featuredDish);
      const localityMatch = fuzzyMatchText(q, `${restaurant.locality || ""} ${restaurant.city || ""}`);

      const rawRestScore = Math.max(
        nameMatch.matched ? nameMatch.score + 10 : 0,
        featuredMatch.matched ? Math.round(featuredMatch.score * 0.92) : 0,
        cuisineMatch.matched ? Math.round(cuisineMatch.score * 0.9) : 0,
        localityMatch.matched ? Math.round(localityMatch.score * 0.84) : 0
      );

      if (rawRestScore >= 52) {
        const rankScore =
          rawRestScore +
          (inZone ? 16 : 0) +
          (restaurant.isOpen !== false ? 4 : -12) +
          Number(restaurant.rating || 0);
        rHits.push({
          type: "restaurant",
          id: `rest-${restaurant.id}`,
          restaurant,
          inZone,
          score: rankScore,
          nameRanges: nameMatch.matched ? nameMatch.ranges : [],
          cuisineRanges: !nameMatch.matched && cuisineMatch.matched ? cuisineMatch.ranges : [],
          matchedBy: nameMatch.matched
            ? "name"
            : featuredMatch.matched
              ? "featured"
              : cuisineMatch.matched
                ? "cuisine"
                : "locality"
        });
      }

      for (const item of items) {
        if (!item?.id) continue;
        if (pureVegFilter && item.isVeg !== true) continue;

        const dishNameMatch = fuzzyMatchText(q, item.name);
        const dishCatMatch = fuzzyMatchText(q, item.category);
        const dishDescMatch = fuzzyMatchText(q, item.description);

        const rawDishScore = Math.max(
          dishNameMatch.matched ? dishNameMatch.score + 10 : 0,
          dishCatMatch.matched ? Math.round(dishCatMatch.score * 0.86) : 0,
          dishDescMatch.matched ? Math.round(dishDescMatch.score * 0.78) : 0
        );

        if (rawDishScore >= 54) {
          const rankScore =
            rawDishScore +
            (inZone ? 16 : 0) +
            (item.isBestseller ? 5 : 0) +
            (item.isAvailable !== false && restaurant.isOpen !== false ? 4 : -15) +
            Number(item.rating || 0) * 0.5;
          dHits.push({
            type: "dish",
            id: `dish-${restaurant.id}-${item.id}`,
            item,
            restaurant,
            inZone,
            score: rankScore,
            nameRanges: dishNameMatch.matched ? dishNameMatch.ranges : []
          });
        }
      }
    }

    rHits.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (a.restaurant.distanceKm ?? 99) - (b.restaurant.distanceKm ?? 99);
    });

    dHits.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (a.restaurant.distanceKm ?? 99) - (b.restaurant.distanceKm ?? 99);
    });

    return {
      restaurantMatches: rHits.slice(0, 5),
      dishMatches: dHits.slice(0, 6)
    };
  }, [value, searchCatalog, pureVegFilter]);

  const visibleRestaurants = scopeTab === "dishes" ? [] : restaurantMatches;
  const visibleDishes = scopeTab === "restaurants" ? [] : dishMatches;

  const flatVisibleSuggestions = useMemo(
    () => [...visibleRestaurants, ...visibleDishes],
    [visibleRestaurants, visibleDishes]
  );

  const commitQueryHistory = useCallback((term) => {
    const updated = saveRecentSearch(term);
    setRecentSearches(updated);
  }, []);

  const handleChooseRestaurant = useCallback(
    (entry) => {
      commitQueryHistory(entry.restaurant.name);
      setOpen(false);
      setActiveIndex(-1);
      onSelectRestaurant?.(entry.restaurant, "");
    },
    [commitQueryHistory, onSelectRestaurant]
  );

  const handleChooseDish = useCallback(
    (entry) => {
      commitQueryHistory(entry.item.name);
      setOpen(false);
      setActiveIndex(-1);
      onSelectRestaurant?.(entry.restaurant, entry.item.name);
    },
    [commitQueryHistory, onSelectRestaurant]
  );

  const handleApplySuggestionTerm = useCallback(
    (term) => {
      onChange?.(term);
      commitQueryHistory(term);
      setScopeTab("all");
      setActiveIndex(-1);
      setOpen(true);
      inputRef.current?.focus();
    },
    [onChange, commitQueryHistory]
  );

  const handleKeyDown = (event) => {
    if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      setOpen(true);
      return;
    }

    if (event.key === "ArrowDown") {
      if (flatVisibleSuggestions.length === 0) return;
      event.preventDefault();
      setActiveIndex((prev) =>
        prev < flatVisibleSuggestions.length - 1 ? prev + 1 : 0
      );
      return;
    }

    if (event.key === "ArrowUp") {
      if (flatVisibleSuggestions.length === 0) return;
      event.preventDefault();
      setActiveIndex((prev) =>
        prev > 0 ? prev - 1 : flatVisibleSuggestions.length - 1
      );
      return;
    }

    if (event.key === "Enter") {
      if (open && activeIndex >= 0 && flatVisibleSuggestions[activeIndex]) {
        event.preventDefault();
        const selected = flatVisibleSuggestions[activeIndex];
        if (selected.type === "restaurant") {
          handleChooseRestaurant(selected);
        } else {
          handleChooseDish(selected);
        }
        return;
      }

      if (value.trim()) {
        event.preventDefault();
        commitQueryHistory(value.trim());
        setOpen(false);
        setActiveIndex(-1);
        onSubmitSearch?.(value.trim());
      }
      return;
    }

    if (event.key === "Escape") {
      if (open) {
        event.preventDefault();
        setOpen(false);
        setActiveIndex(-1);
      } else if (value) {
        onChange?.("");
      }
    }
  };

  const trimmedQuery = String(value || "").trim();
  const totalMatches = restaurantMatches.length + dishMatches.length;

  return (
    <div
      ref={containerRef}
      className={`relative flex-1 min-w-0 ${variant === "toolbar" ? "w-full" : ""}`}
    >
      <div
        className={`relative flex items-center ${
          variant === "toolbar"
            ? "bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-xs focus-within:border-brand"
            : ""
        }`}
      >
        <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 pointer-events-none shrink-0" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={
            open && activeIndex >= 0 && flatVisibleSuggestions[activeIndex]
              ? `${listboxId}-opt-${activeIndex}`
              : undefined
          }
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange?.(e.target.value);
            setActiveIndex(-1);
            if (!open) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className={`w-full pl-10 ${
            trimmedQuery ? "pr-16" : "pr-12"
          } py-2.5 text-sm text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 bg-transparent focus:outline-none`}
        />

        {!trimmedQuery ? (
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-md border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-[10px] font-mono text-neutral-500 dark:text-neutral-400 mr-2.5 pointer-events-none select-none shrink-0">
            /
          </kbd>
        ) : (
          <button
            type="button"
            onClick={() => {
              onChange?.("");
              setActiveIndex(-1);
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
            className="absolute right-2.5 p-1 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Live Fuzzy Search Suggestions Popover */}
      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-label="Search suggestions for restaurants and dishes"
          className="absolute left-0 right-0 top-[calc(100%+8px)] z-50 rounded-2xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 shadow-2xl overflow-hidden"
        >
          {!trimmedQuery ? (
            <div className="p-4 space-y-4 max-h-[65vh] overflow-y-auto">
              {recentSearches.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                      <Clock className="w-3.5 h-3.5" />
                      Recent Searches
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        clearRecentSearchesStorage();
                        setRecentSearches([]);
                      }}
                      className="text-[11px] font-semibold text-neutral-500 hover:text-brand cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {recentSearches.map((term) => (
                      <button
                        key={term}
                        type="button"
                        onClick={() => handleApplySuggestionTerm(term)}
                        className="px-3 py-1.5 rounded-xl bg-neutral-100 dark:bg-[#1F2229] hover:bg-neutral-200/80 dark:hover:bg-neutral-800 text-xs font-medium text-[#1C1C1C] dark:text-neutral-200 transition-colors cursor-pointer"
                      >
                        {term}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {popularSuggestions.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                    Popular in {location?.locality || "your area"}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {popularSuggestions.map((term) => (
                      <button
                        key={term}
                        type="button"
                        onClick={() => handleApplySuggestionTerm(term)}
                        className="px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#1F2229] hover:border-brand text-xs font-medium text-[#1C1C1C] dark:text-neutral-200 transition-colors cursor-pointer"
                      >
                        {term}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col max-h-[70vh]">
              {/* Scope Filter Bar */}
              <div className="px-3.5 py-2.5 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-2 bg-neutral-50/70 dark:bg-[#14161B] shrink-0">
                <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-neutral-200/70 dark:bg-neutral-800">
                  {[
                    { id: "all", label: `All (${totalMatches})` },
                    { id: "restaurants", label: `Restaurants (${restaurantMatches.length})` },
                    { id: "dishes", label: `Dishes (${dishMatches.length})` }
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setScopeTab(tab.id);
                        setActiveIndex(-1);
                      }}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                        scopeTab === tab.id
                          ? "bg-white dark:bg-[#17191E] text-[#1C1C1C] dark:text-neutral-100 shadow-xs"
                          : "text-neutral-600 dark:text-neutral-400 hover:text-[#1C1C1C] dark:hover:text-neutral-200"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <span className="hidden sm:inline text-[11px] text-neutral-500 dark:text-neutral-400">
                  Fuzzy matching active
                </span>
              </div>

              {flatVisibleSuggestions.length === 0 ? (
                <div className="px-6 py-8 text-center space-y-3">
                  <div className="text-sm font-semibold text-[#1C1C1C] dark:text-neutral-100">
                    No restaurants or dishes matched &ldquo;{trimmedQuery}&rdquo;
                  </div>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-sm mx-auto">
                    Try another spelling, cuisine name, or browse all nearby kitchens in {location?.locality || "your zone"}.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onChange?.("");
                        inputRef.current?.focus();
                      }}
                      className="px-3.5 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer"
                    >
                      Clear search
                    </button>
                    {onOpenAssistant && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          onOpenAssistant();
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#1C1C1C] dark:bg-neutral-100 text-white dark:text-[#111318] text-xs font-semibold cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        Ask Dining AI
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800">
                  {visibleRestaurants.length > 0 && (
                    <div className="py-2">
                      <div className="px-4 py-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                        <Store className="w-3.5 h-3.5 text-brand" />
                        <span>Restaurants</span>
                      </div>
                      <div>
                        {visibleRestaurants.map((entry, idx) => {
                          const flatIdx = idx;
                          const isActive = activeIndex === flatIdx;
                          const r = entry.restaurant;
                          return (
                            <button
                              key={entry.id}
                              id={`${listboxId}-opt-${flatIdx}`}
                              type="button"
                              role="option"
                              aria-selected={isActive}
                              onMouseEnter={() => setActiveIndex(flatIdx)}
                              onClick={() => handleChooseRestaurant(entry)}
                              className={`w-full px-4 py-2.5 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                                isActive
                                  ? "bg-neutral-100 dark:bg-[#1F2229]"
                                  : "hover:bg-neutral-50 dark:hover:bg-[#1F2229]/70"
                              }`}
                            >
                              <div className="w-11 h-11 rounded-xl overflow-hidden bg-neutral-100 dark:bg-neutral-800 shrink-0">
                                <FoodImage
                                  src={r.imageUrl}
                                  alt={r.name}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-sm font-semibold text-[#1C1C1C] dark:text-neutral-100 truncate">
                                    <HighlightedText
                                      text={r.name}
                                      ranges={entry.nameRanges}
                                    />
                                  </span>
                                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#24963F] tabular-nums shrink-0">
                                    {Number(r.rating || 0).toFixed(1)}
                                    <Star className="w-3 h-3 fill-current" />
                                  </span>
                                </div>
                                <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate mt-0.5 tabular-nums">
                                  <HighlightedText
                                    text={r.cuisines}
                                    ranges={entry.cuisineRanges}
                                  />{" "}
                                  · {r.locality} · {r.deliveryTimeMins} mins ·{" "}
                                  {Number(r.distanceKm ?? 0).toFixed(1)} km
                                  {!entry.inZone && (
                                    <span className="text-amber-600 dark:text-amber-400 font-medium">
                                      {" "}
                                      · Outside {radiusKm} km zone
                                    </span>
                                  )}
                                </div>
                              </div>
                              <ArrowRight className="w-4 h-4 text-neutral-400 shrink-0" />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {visibleDishes.length > 0 && (
                    <div className="py-2">
                      <div className="px-4 py-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                        <UtensilsCrossed className="w-3.5 h-3.5 text-brand" />
                        <span>Dishes &amp; Food Items</span>
                      </div>
                      <div>
                        {visibleDishes.map((entry, idx) => {
                          const flatIdx = visibleRestaurants.length + idx;
                          const isActive = activeIndex === flatIdx;
                          const { item, restaurant } = entry;
                          const customizable = hasCustomizableOptions(item);
                          const canQuickAdd =
                            !customizable &&
                            restaurant.isOpen !== false &&
                            item.isAvailable !== false;

                          return (
                            <div
                              key={entry.id}
                              id={`${listboxId}-opt-${flatIdx}`}
                              role="option"
                              aria-selected={isActive}
                              onMouseEnter={() => setActiveIndex(flatIdx)}
                              className={`w-full px-4 py-2.5 flex items-center gap-3 transition-colors ${
                                isActive
                                  ? "bg-neutral-100 dark:bg-[#1F2229]"
                                  : "hover:bg-neutral-50 dark:hover:bg-[#1F2229]/70"
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => handleChooseDish(entry)}
                                className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer"
                              >
                                <div className="w-11 h-11 rounded-xl overflow-hidden bg-neutral-100 dark:bg-neutral-800 shrink-0">
                                  <FoodImage
                                    src={item.imageUrl}
                                    alt={item.name}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <VegBadge isVeg={item.isVeg} size="sm" />
                                    <span className="text-sm font-semibold text-[#1C1C1C] dark:text-neutral-100 truncate">
                                      <HighlightedText
                                        text={item.name}
                                        ranges={entry.nameRanges}
                                      />
                                    </span>
                                    {item.isBestseller && (
                                      <span className="text-[11px] font-semibold text-brand shrink-0">
                                        Bestseller
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate mt-0.5 tabular-nums">
                                    at {restaurant.name} · {restaurant.locality}
                                    {!entry.inZone && (
                                      <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400 font-medium">
                                        {" "}
                                        · <MapPin className="w-3 h-3 inline" /> Outside zone
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </button>

                              <div className="flex items-center gap-2.5 shrink-0">
                                <span className="text-xs font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
                                  {formatCurrency(item.price)}
                                </span>
                                {canQuickAdd && onQuickAddDish ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      commitQueryHistory(item.name);
                                      onQuickAddDish(restaurant, item);
                                    }}
                                    aria-label={`Add ${item.name} from ${restaurant.name}`}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-brand text-brand hover:bg-brand hover:text-white text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap"
                                  >
                                    <Plus className="w-3 h-3" />
                                    Add
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleChooseDish(entry)}
                                    className="px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:border-brand hover:text-brand text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                                  >
                                    View
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {flatVisibleSuggestions.length > 0 && onSubmitSearch && (
                <button
                  type="button"
                  onClick={() => {
                    commitQueryHistory(trimmedQuery);
                    setOpen(false);
                    setActiveIndex(-1);
                    onSubmitSearch(trimmedQuery);
                  }}
                  className="px-4 py-2.5 border-t border-neutral-100 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#14161B] hover:bg-neutral-100 dark:hover:bg-neutral-800/80 text-xs font-semibold text-brand flex items-center justify-between transition-colors cursor-pointer shrink-0"
                >
                  <span>
                    Filter full catalog for &ldquo;{trimmedQuery}&rdquo;
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
