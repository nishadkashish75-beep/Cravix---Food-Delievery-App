import { Clock, Star } from "lucide-react";
import { formatCurrency } from "../utils/validation";
import { FoodImage } from "./FoodImage";
const RestaurantCard = ({ restaurant, onSelect }) => {
  return <button
    type="button"
    onClick={() => onSelect(restaurant)}
    className="group w-full text-left bg-white dark:bg-[#17191E] rounded-2xl border border-neutral-200/80 dark:border-neutral-800 overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg dark:hover:border-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand cursor-pointer"
  >
      {
    /* 4:3 Food Photography Container */
  }
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-neutral-100 dark:bg-neutral-800">
        <FoodImage
    src={restaurant.imageUrl}
    alt={restaurant.featuredDish || restaurant.name}
    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
  />
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />

        {!restaurant.isOpen && <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
            <span className="px-3 py-1.5 rounded-md bg-white/95 dark:bg-[#17191E]/95 text-xs font-bold text-[#1C1C1C] dark:text-neutral-100">
              Currently Closed
            </span>
          </div>}

        {
    /* Measured Bottom Scrim Overlay */
  }
        <div className="absolute bottom-3 left-3.5 right-3.5 flex items-end justify-between gap-2 text-white">
          <div className="min-w-0">
            {restaurant.offerText && <p className="text-xs font-bold tracking-tight text-white truncate">
                {restaurant.offerText}
              </p>}
          </div>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/95 dark:bg-[#17191E]/95 text-[#1C1C1C] dark:text-neutral-100 text-xs font-semibold tabular-nums shrink-0">
            <Clock className="w-3 h-3 text-neutral-600 dark:text-neutral-400" />
            {restaurant.deliveryTimeMins} min
          </span>
        </div>
      </div>

      {
    /* Card Body: Identical Field Order */
  }
      <div className="p-4 space-y-2">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-base font-bold text-[#1C1C1C] dark:text-neutral-100 leading-snug truncate">
            {restaurant.name}
          </h3>
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#24963F] text-white text-xs font-bold tabular-nums shrink-0">
            {restaurant.rating.toFixed(1)}
            <Star className="w-3 h-3 fill-current" />
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 text-xs text-neutral-600 dark:text-neutral-400">
          <p className="truncate">{restaurant.cuisines}</p>
          <span className="font-medium text-neutral-800 dark:text-neutral-200 tabular-nums shrink-0">
            {formatCurrency(restaurant.costForTwo)} for two
          </span>
        </div>

        <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400">
          <span className="truncate">
            {restaurant.locality}, {restaurant.city}
            <span aria-hidden="true"> · </span>
            <span className="tabular-nums">{restaurant.distanceKm.toFixed(1)} km</span>
          </span>
          {restaurant.isPureVeg && <span className="font-semibold text-[#24963F] shrink-0">Pure Veg</span>}
        </div>
      </div>
    </button>;
};
export {
  RestaurantCard
};
