import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Clock, MapPin, Minus, Plus, Search, ShoppingBag, Star, X } from "lucide-react";
import { hasCustomizableOptions } from "../utils/customizationHelpers";
import { fuzzyMatchText } from "../utils/fuzzySearch";
import { formatCurrency } from "../utils/validation";
import { DishCustomizationModal } from "./DishCustomizationModal";
import { FoodImage } from "./FoodImage";
import { RestaurantReviewsSection } from "./RestaurantReviewsSection";
import { VegBadge } from "./VegBadge";
const RestaurantMenuModal = ({
  restaurant,
  menuItems,
  loadingMenu,
  initialDishQuery = "",
  cart,
  cartRestaurantId,
  user,
  reviews = [],
  loadingReviews = false,
  onClose,
  onAddToCart,
  onUpdateQuantity,
  onOpenCart,
  onSignIn,
  onSubmitReview,
  onDeleteReview
}) => {
  const [activeDetailTab, setActiveDetailTab] = useState("menu");
  const [vegOnly, setVegOnly] = useState(false);
  const [dishQuery, setDishQuery] = useState(initialDishQuery || "");
  const [activeCategory, setActiveCategory] = useState("All");
  const [customizingItem, setCustomizingItem] = useState(null);
  useEffect(() => {
    setActiveDetailTab("menu");
    setVegOnly(false);
    setDishQuery(initialDishQuery || "");
    setActiveCategory("All");
    setCustomizingItem(null);
  }, [restaurant?.id, initialDishQuery]);
  const vegScopedItems = useMemo(
    () => vegOnly ? menuItems.filter((item) => item.isVeg === true) : menuItems,
    [menuItems, vegOnly]
  );
  const categories = useMemo(() => {
    const unique = Array.from(new Set(vegScopedItems.map((m) => m.category)));
    return ["All", ...unique];
  }, [vegScopedItems]);
  useEffect(() => {
    if (activeCategory !== "All" && !categories.includes(activeCategory)) {
      setActiveCategory("All");
    }
  }, [categories, activeCategory]);
  const filteredItems = useMemo(() => {
    const q = dishQuery.trim();
    return vegScopedItems.filter((item) => {
      if (vegOnly && item.isVeg !== true) return false;
      if (activeCategory !== "All" && item.category !== activeCategory) return false;
      if (!q) return true;
      const nameHit = fuzzyMatchText(q, item.name);
      if (nameHit.matched && nameHit.score >= 52) return true;
      const catHit = fuzzyMatchText(q, item.category);
      if (catHit.matched && catHit.score >= 60) return true;
      const descHit = fuzzyMatchText(q, item.description);
      return descHit.matched && descHit.score >= 65;
    });
  }, [vegScopedItems, vegOnly, activeCategory, dishQuery]);
  if (!restaurant) return null;
  const isSameCartRestaurant = cartRestaurantId === restaurant.id;
  const totalCartItems = cart.reduce((sum, c) => sum + c.quantity, 0);
  const totalCartPrice = cart.reduce(
    (sum, c) => sum + Number(c.unitPrice ?? c.item.price) * c.quantity,
    0
  );
  const getItemQuantity = (itemId) => {
    if (!isSameCartRestaurant) return 0;
    return cart
      .filter((c) => c.item.id === itemId)
      .reduce((sum, c) => sum + c.quantity, 0);
  };
  const getLastLineForItem = (itemId) => {
    if (!isSameCartRestaurant) return null;
    const matching = cart.filter((c) => c.item.id === itemId);
    return matching.length > 0 ? matching[matching.length - 1] : null;
  };
  return <div
    className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-0 sm:p-4"
    role="dialog"
    aria-modal="true"
    aria-labelledby="restaurant-menu-title"
  >
      <div className="w-full max-w-4xl h-full sm:h-[90vh] bg-white dark:bg-[#17191E] border border-transparent dark:border-neutral-800 sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {
    /* Top Modal Header */
  }
        <div className="px-4 sm:px-6 py-3.5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-4 bg-white dark:bg-[#17191E] shrink-0">
          <button
    type="button"
    onClick={onClose}
    className="inline-flex items-center gap-2 text-sm font-semibold text-neutral-700 dark:text-neutral-300 hover:text-[#1C1C1C] dark:hover:text-neutral-100 cursor-pointer"
  >
            <ArrowLeft className="w-4 h-4" />
            Back to restaurants
          </button>
          <button
    type="button"
    onClick={onClose}
    aria-label="Close menu"
    className="p-2 rounded-lg text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
  >
            <X className="w-5 h-5" />
          </button>
        </div>

        {
    /* Scrollable Content */
  }
        <div className="flex-1 overflow-y-auto">
          {
    /* Restaurant Hero Strip */
  }
          <div className="p-4 sm:p-6 bg-neutral-50 dark:bg-[#14161B] border-b border-neutral-200 dark:border-neutral-800">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start sm:items-center gap-4 min-w-0">
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden bg-neutral-200 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 shrink-0">
                  <FoodImage
    src={restaurant.imageUrl}
    alt={restaurant.featuredDish || restaurant.name}
    className="w-full h-full object-cover"
  />
                </div>
                <div className="space-y-1.5 min-w-0">
                  <h2
    id="restaurant-menu-title"
    className="font-display text-2xl sm:text-3xl font-bold text-[#1C1C1C] dark:text-neutral-100 leading-tight"
  >
                    {restaurant.name}
                  </h2>
                  <p className="text-sm text-neutral-600 dark:text-neutral-400">{restaurant.cuisines}</p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-brand" />
                    {restaurant.locality}, {restaurant.city} · {restaurant.distanceKm.toFixed(1)} km
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Clock className="w-3.5 h-3.5" />
                    {restaurant.deliveryTimeMins} mins
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{formatCurrency(restaurant.costForTwo)} for two</span>
                </div>
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveDetailTab("reviews")}
                  aria-label="View customer ratings and reviews"
                  className="px-3.5 py-2 rounded-xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 hover:border-[#24963F] transition-colors text-center cursor-pointer"
                >
                  <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#24963F] text-white text-sm font-bold tabular-nums">
                    {(() => {
                      const baseCount = Number(restaurant.ratingCount || 0);
                      const baseRating = Number(restaurant.rating || 0);
                      const revSum = reviews.reduce((s, r) => s + Number(r.rating || 0), 0);
                      const totalCount = baseCount + reviews.length;
                      const avg = totalCount > 0 ? (baseRating * baseCount + revSum) / totalCount : baseRating;
                      return avg.toFixed(1);
                    })()}
                    <Star className="w-3.5 h-3.5 fill-current" />
                  </div>
                  <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1 tabular-nums">
                    {(Number(restaurant.ratingCount || 0) + reviews.length).toLocaleString("en-IN")} ratings
                  </div>
                </button>
              </div>
            </div>

            {restaurant.offerText && <div className="mt-4 px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-brand flex items-center justify-between">
                <span>Active Offer: {restaurant.offerText}</span>
                <span className="text-neutral-500 dark:text-neutral-400 font-normal">
                  Applied automatically at checkout
                </span>
              </div>}

            {
    /* Restaurant Detail View Tabs (Menu / Reviews & Ratings) */
  }
            <div
              role="tablist"
              aria-label="Restaurant sections"
              className="mt-4 inline-flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-800"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeDetailTab === "menu"}
                onClick={() => setActiveDetailTab("menu")}
                className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                  activeDetailTab === "menu"
                    ? "bg-[#1C1C1C] dark:bg-neutral-100 text-white dark:text-[#111318]"
                    : "text-neutral-600 dark:text-neutral-400 hover:text-[#1C1C1C] dark:hover:text-neutral-100"
                }`}
              >
                Menu ({menuItems.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeDetailTab === "reviews"}
                onClick={() => setActiveDetailTab("reviews")}
                className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                  activeDetailTab === "reviews"
                    ? "bg-[#1C1C1C] dark:bg-neutral-100 text-white dark:text-[#111318]"
                    : "text-neutral-600 dark:text-neutral-400 hover:text-[#1C1C1C] dark:hover:text-neutral-100"
                }`}
              >
                Reviews &amp; Ratings ({reviews.length})
              </button>
            </div>
          </div>

          {activeDetailTab === "reviews" ? (
            <RestaurantReviewsSection
              restaurant={restaurant}
              user={user}
              reviews={reviews}
              loadingReviews={loadingReviews}
              onSignIn={onSignIn}
              onSubmitReview={onSubmitReview}
              onDeleteReview={onDeleteReview}
            />
          ) : (
            <>
          {
    /* Menu Filter Toolbar */
  }
          <div className="sticky top-0 z-10 bg-white/95 dark:bg-[#17191E]/95 backdrop-blur-sm px-4 sm:px-6 py-3.5 border-b border-neutral-200 dark:border-neutral-800 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
    type="text"
    value={dishQuery}
    onChange={(e) => setDishQuery(e.target.value)}
    placeholder="Search dishes in this menu..."
    className="w-full pl-10 pr-4 py-2 text-sm bg-neutral-50 dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-brand"
  />
              </div>

              <button
    type="button"
    role="switch"
    aria-checked={vegOnly}
    aria-label="Veg Only"
    onClick={() => setVegOnly((v) => !v)}
    className={`inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${vegOnly ? "border-[#24963F] bg-[#24963F]/10 text-[#24963F]" : "border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1F2229] text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800"}`}
  >
                <VegBadge isVeg={true} size="sm" />
                <span>Veg Only</span>
                <span
    aria-hidden="true"
    className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${vegOnly ? "bg-[#24963F]" : "bg-neutral-300 dark:bg-neutral-600"}`}
  >
                  <span
    className={`inline-block h-3 w-3 transform rounded-full bg-white shadow-sm transition-transform ${vegOnly ? "translate-x-3.5" : "translate-x-0.5"}`}
  />
                </span>
              </button>
            </div>

            {
    /* Category Tabs */
  }
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              {categories.map((cat) => <button
    key={cat}
    type="button"
    onClick={() => setActiveCategory(cat)}
    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${activeCategory === cat ? "bg-[#1C1C1C] dark:bg-neutral-100 text-white dark:text-[#111318]" : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700"}`}
  >
                  {cat}
                </button>)}
            </div>
          </div>

          {
    /* Menu Items List */
  }
          <div className="p-4 sm:p-6 divide-y divide-neutral-200 dark:divide-neutral-800">
            {loadingMenu ? <div className="space-y-4 py-4">
                {[1, 2, 3].map((n) => <div
    key={n}
    className="h-28 rounded-xl bg-neutral-100 dark:bg-neutral-800 animate-pulse"
  />)}
              </div> : filteredItems.length === 0 ? <div className="py-12 text-center space-y-2">
                <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">
                  No dishes match your current filter
                </p>
                <button
    type="button"
    onClick={() => {
      setVegOnly(false);
      setDishQuery("");
      setActiveCategory("All");
    }}
    className="text-xs font-semibold text-brand hover:underline cursor-pointer"
  >
                  Reset menu filters
                </button>
              </div> : filteredItems.map((item) => {
    const qty = getItemQuantity(item.id);
    const customizable = hasCustomizableOptions(item);
    const lastLine = getLastLineForItem(item.id);
    return <div
      key={item.id}
      className="py-5 first:pt-1 last:pb-2 flex items-start justify-between gap-4 sm:gap-6"
    >
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex items-center gap-2">
                        <VegBadge isVeg={item.isVeg} size="sm" />
                        {item.isBestseller && <span className="text-xs font-semibold text-brand">
                            Bestseller
                          </span>}
                        <span className="text-xs text-neutral-400">·</span>
                        <span className="text-xs text-neutral-500 dark:text-neutral-400">
                          {item.category}
                        </span>
                      </div>

                      <h4 className="text-base font-bold text-[#1C1C1C] dark:text-neutral-100">
                        {item.name}
                      </h4>

                      <div className="flex items-center gap-3">
                        <span className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
                          {formatCurrency(item.price)}
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#24963F] tabular-nums">
                          <Star className="w-3 h-3 fill-current" />
                          {item.rating.toFixed(1)}
                        </span>
                        {customizable && (
                          <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                            · Customizable
                          </span>
                        )}
                      </div>

                      <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed max-w-xl">
                        {item.description}
                      </p>
                    </div>

                    {
      /* Dish Photo + Add Button */
    }
                    <div className="relative w-32 sm:w-36 shrink-0 flex flex-col items-center">
                      <div className="w-32 h-24 sm:w-36 sm:h-28 rounded-xl overflow-hidden bg-neutral-100 dark:bg-neutral-800 border border-neutral-200/70 dark:border-neutral-800">
                        <FoodImage
      src={item.imageUrl}
      alt={item.name}
      className="w-full h-full object-cover"
    />
                      </div>

                      <div className="-mt-4 relative z-10 flex flex-col items-center gap-1">
                        {!restaurant.isOpen || !item.isAvailable ? <span className="inline-block px-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                            Unavailable
                          </span> : qty === 0 ? <button
      type="button"
      onClick={() => customizable ? setCustomizingItem(item) : onAddToCart(restaurant, item)}
      className="px-5 py-1.5 rounded-lg bg-white dark:bg-[#17191E] border border-brand text-brand hover:bg-brand hover:text-white shadow-sm text-xs font-bold transition-colors cursor-pointer"
    >
                            ADD
                          </button> : <div className="inline-flex items-center bg-brand text-white rounded-lg shadow-sm overflow-hidden">
                            <button
      type="button"
      onClick={() => onUpdateQuantity(lastLine?.cartLineId || item.id, -1)}
      aria-label={`Decrease ${item.name} quantity`}
      className="px-2.5 py-1.5 hover:bg-brand-dark transition-colors cursor-pointer"
    >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="px-2 text-xs font-bold tabular-nums">{qty}</span>
                            <button
      type="button"
      onClick={() =>
        customizable
          ? setCustomizingItem(item)
          : onUpdateQuantity(lastLine?.cartLineId || item.id, 1)
      }
      aria-label={`Increase ${item.name} quantity`}
      className="px-2.5 py-1.5 hover:bg-brand-dark transition-colors cursor-pointer"
    >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>}
                        {customizable && restaurant.isOpen && item.isAvailable && (
                          <span className="text-[10px] font-medium text-neutral-500 dark:text-neutral-400">
                            Customisable
                          </span>
                        )}
                      </div>
                    </div>
                  </div>;
  })}
          </div>
            </>
          )}
        </div>

        {
    /* Sticky Bottom Cart Summary inside Menu */
  }
        {totalCartItems > 0 && <div className="px-4 sm:px-6 py-3.5 bg-brand text-white flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <ShoppingBag className="w-5 h-5 shrink-0" />
              <div className="text-sm font-bold tabular-nums truncate">
                {totalCartItems} {totalCartItems === 1 ? "item" : "items"} added ·{" "}
                {formatCurrency(totalCartPrice)}
              </div>
            </div>
            <button
    type="button"
    onClick={onOpenCart}
    className="px-4 py-2 rounded-lg bg-white text-brand text-xs font-bold hover:bg-neutral-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
  >
              View Cart & Checkout
            </button>
          </div>}
      </div>
      <DishCustomizationModal
        isOpen={Boolean(customizingItem)}
        item={customizingItem}
        restaurant={restaurant}
        mode="add"
        onClose={() => setCustomizingItem(null)}
        onConfirm={(payload) => onAddToCart(payload)}
      />
    </div>;
};
export {
  RestaurantMenuModal
};
