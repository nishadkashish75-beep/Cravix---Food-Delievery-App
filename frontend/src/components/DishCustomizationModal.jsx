import { useEffect, useMemo, useState } from "react";
import { Check, Minus, Plus, SlidersHorizontal, X } from "lucide-react";
import {
  CUSTOMIZATION_CATEGORY_LABELS,
  computeCustomizedUnitPrice,
  getEffectiveCustomizationGroups,
  getInitialSelectionsForGroups,
  resolveSelectedCustomizations
} from "../utils/customizationHelpers";
import { formatCurrency } from "../utils/validation";
import { FoodImage } from "./FoodImage";
import { VegBadge } from "./VegBadge";

const DishCustomizationModal = ({
  isOpen,
  item,
  restaurant,
  initialSelectedCustomizations = null,
  initialQuantity = 1,
  mode = "add",
  onClose,
  onConfirm
}) => {
  const effectiveGroups = useMemo(
    () => getEffectiveCustomizationGroups(item),
    [item]
  );

  const [selectionMap, setSelectionMap] = useState({});
  const [quantity, setQuantity] = useState(1);
  const [validationError, setValidationError] = useState(null);

  useEffect(() => {
    if (!isOpen || !item) return;
    if (Array.isArray(initialSelectedCustomizations) && initialSelectedCustomizations.length > 0) {
      const nextMap = {};
      for (const group of effectiveGroups) {
        nextMap[group.id] = initialSelectedCustomizations
          .filter((sel) => sel.groupId === group.id)
          .map((sel) => sel.optionId);
      }
      setSelectionMap(nextMap);
    } else {
      setSelectionMap(getInitialSelectionsForGroups(effectiveGroups));
    }
    setQuantity(Math.max(1, Number(initialQuantity || 1)));
    setValidationError(null);
  }, [isOpen, item, effectiveGroups, initialSelectedCustomizations, initialQuantity]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, onClose]);

  const resolved = useMemo(
    () => resolveSelectedCustomizations(effectiveGroups, selectionMap),
    [effectiveGroups, selectionMap]
  );

  if (!isOpen || !item) return null;

  const basePrice = Number(item.price || 0);
  const unitPrice = computeCustomizedUnitPrice(basePrice, resolved.customizationTotal);
  const totalLinePrice = unitPrice * quantity;

  const handleToggleOption = (group, option) => {
    if (option.isAvailable === false) return;
    setValidationError(null);
    setSelectionMap((prev) => {
      const current = Array.isArray(prev[group.id]) ? prev[group.id] : [];
      if (group.selectionType === "single") {
        if (current.includes(option.id) && !group.required) {
          return { ...prev, [group.id]: [] };
        }
        return { ...prev, [group.id]: [option.id] };
      }
      if (current.includes(option.id)) {
        return { ...prev, [group.id]: current.filter((id) => id !== option.id) };
      }
      const maxAllowed = group.maxSelections || group.options.length;
      if (current.length >= maxAllowed) {
        setValidationError(
          `You can pick up to ${maxAllowed} ${group.title.toLowerCase()} option${maxAllowed > 1 ? "s" : ""}.`
        );
        return prev;
      }
      return { ...prev, [group.id]: [...current, option.id] };
    });
  };

  const handleConfirmClick = () => {
    if (resolved.missingRequiredGroups.length > 0) {
      setValidationError(
        `Please select an option for "${resolved.missingRequiredGroups[0].title}".`
      );
      return;
    }
    onConfirm({
      restaurant,
      item,
      quantity,
      selectedCustomizations: resolved.selectedCustomizations,
      customizationTotal: resolved.customizationTotal,
      customizationSummary: resolved.customizationSummary,
      customizationKey: resolved.customizationKey,
      unitPrice
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[2px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Customize ${item.name}`}
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[90vh] bg-white dark:bg-[#17191E] rounded-t-3xl sm:rounded-2xl shadow-2xl border border-neutral-200 dark:border-neutral-800 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-xl overflow-hidden bg-neutral-100 dark:bg-neutral-800 shrink-0">
              <FoodImage
                src={item.imageUrl}
                alt={item.name}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <VegBadge isVeg={item.isVeg} size="sm" />
                <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 truncate">
                  {restaurant?.name || "Kitchen"}
                </span>
              </div>
              <h3 className="font-display text-base sm:text-lg font-bold text-[#1C1C1C] dark:text-neutral-100 truncate">
                {item.name}
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                Base price {formatCurrency(basePrice)}
                {resolved.customizationTotal > 0 && (
                  <span className="text-[#24963F] font-semibold">
                    {" "}
                    + {formatCurrency(resolved.customizationTotal)} add-ons
                  </span>
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close customization modal"
            className="w-8 h-8 rounded-full border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 flex items-center justify-center text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Groups List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {effectiveGroups.length === 0 ? (
            <div className="p-6 rounded-xl bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200 dark:border-neutral-800 text-center space-y-2">
              <SlidersHorizontal className="w-6 h-6 text-neutral-400 mx-auto" />
              <p className="text-sm font-semibold text-[#1C1C1C] dark:text-neutral-100">
                Standard kitchen preparation
              </p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                No extra modifications are configured for this dish.
              </p>
            </div>
          ) : (
            effectiveGroups.map((group) => {
              const selectedForGroup = selectionMap[group.id] || [];
              const categoryLabel =
                CUSTOMIZATION_CATEGORY_LABELS[group.categoryType] || "Customizations";
              const isSingle = group.selectionType === "single";
              return (
                <section
                  key={group.id}
                  className="p-4 rounded-xl bg-neutral-50/80 dark:bg-[#1F2229] border border-neutral-200/80 dark:border-neutral-800 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
                        {group.title}
                      </h4>
                      <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                        {categoryLabel} ·{" "}
                        {isSingle
                          ? "Select 1"
                          : `Select up to ${group.maxSelections || group.options.length}`}
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-bold shrink-0 ${
                        group.required
                          ? selectedForGroup.length > 0
                            ? "text-[#24963F]"
                            : "text-brand"
                          : "text-neutral-500 dark:text-neutral-400"
                      }`}
                    >
                      {group.required ? "Required" : "Optional"}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {group.options.map((option) => {
                      const isSelected = selectedForGroup.includes(option.id);
                      const isUnavailable = option.isAvailable === false;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          disabled={isUnavailable}
                          onClick={() => handleToggleOption(group, option)}
                          className={`w-full px-3 py-2.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                            isSelected
                              ? "border-brand bg-brand/[0.06] dark:bg-brand/10"
                              : "border-neutral-200 dark:border-neutral-700/80 bg-white dark:bg-[#17191E] hover:border-neutral-300 dark:hover:border-neutral-600"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-4 h-4 shrink-0 flex items-center justify-center border transition-colors ${
                                isSingle ? "rounded-full" : "rounded"
                              } ${
                                isSelected
                                  ? "border-brand bg-brand text-white"
                                  : "border-neutral-400 dark:border-neutral-600 bg-transparent"
                              }`}
                            >
                              {isSelected &&
                                (isSingle ? (
                                  <span className="w-1.5 h-1.5 rounded-full bg-white" />
                                ) : (
                                  <Check className="w-3 h-3 stroke-[3]" />
                                ))}
                            </span>
                            <VegBadge isVeg={option.isVeg} size="sm" />
                            <span className="text-xs sm:text-sm font-semibold text-[#1C1C1C] dark:text-neutral-100 truncate">
                              {option.name}
                            </span>
                            {isUnavailable && (
                              <span className="text-[10px] font-semibold text-neutral-400">
                                (Unavailable)
                              </span>
                            )}
                          </div>

                          <span className="text-xs font-bold text-neutral-700 dark:text-neutral-200 tabular-nums shrink-0">
                            {option.price > 0 ? `+${formatCurrency(option.price)}` : "Included"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })
          )}
        </div>

        {/* Footer Action */}
        <div className="px-5 py-4 border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#17191E] shrink-0 space-y-2.5">
          {validationError && (
            <p role="alert" className="text-xs font-semibold text-brand">
              {validationError}
            </p>
          )}
          {resolved.customizationSummary && (
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
              Selected: <span className="text-[#1C1C1C] dark:text-neutral-200 font-medium">{resolved.customizationSummary}</span>
            </p>
          )}

          <div className="flex items-center gap-3">
            <div className="inline-flex items-center border border-neutral-300 dark:border-neutral-700 rounded-xl bg-neutral-50 dark:bg-[#1F2229] shrink-0">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="Decrease quantity"
                className="px-3 py-2.5 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/60 dark:hover:bg-neutral-800 rounded-l-xl cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="px-3 text-sm font-bold text-[#1C1C1C] dark:text-neutral-100 tabular-nums">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(20, q + 1))}
                aria-label="Increase quantity"
                className="px-3 py-2.5 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/60 dark:hover:bg-neutral-800 rounded-r-xl cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleConfirmClick}
              className="flex-1 py-3 px-4 rounded-xl bg-brand hover:bg-brand-dark text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer tabular-nums"
            >
              <span>
                {mode === "edit" ? "Update Item" : "Add Item"} · {formatCurrency(totalLinePrice)}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export { DishCustomizationModal };
