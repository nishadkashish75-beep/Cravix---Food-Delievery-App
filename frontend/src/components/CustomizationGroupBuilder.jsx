import { useState } from "react";
import { ChevronDown, ChevronUp, Plus, SlidersHorizontal, Sparkles, Trash2 } from "lucide-react";
import {
  CUSTOMIZATION_CATEGORY_LABELS,
  CUSTOMIZATION_CATEGORY_TYPES,
  getDefaultCustomizationsForDish,
  MAX_CUSTOMIZATION_GROUPS,
  MAX_OPTIONS_PER_GROUP,
  normalizeCustomizationGroups
} from "../utils/customizationHelpers";

const CustomizationGroupBuilder = ({
  groups = [],
  dishContext = {},
  onChange
}) => {
  const [expanded, setExpanded] = useState(groups.length > 0);

  const safeGroups = Array.isArray(groups) ? groups : [];

  const updateGroups = (next) => {
    onChange(next);
  };

  const handleLoadTemplate = () => {
    const template = getDefaultCustomizationsForDish({
      name: dishContext.name || "Signature Dish",
      category: dishContext.category || "Main Course",
      isVeg: dishContext.isVeg !== false
    });
    updateGroups(template);
    setExpanded(true);
  };

  const handleAddGroup = () => {
    if (safeGroups.length >= MAX_CUSTOMIZATION_GROUPS) return;
    const idx = safeGroups.length + 1;
    updateGroups([
      ...safeGroups,
      {
        id: `grp_${Date.now().toString(36)}_${idx}`,
        title: idx === 1 ? "Portion Size" : `Add-ons Group ${idx}`,
        categoryType: idx === 1 ? "size" : "addon",
        selectionType: idx === 1 ? "single" : "multiple",
        required: idx === 1,
        maxSelections: idx === 1 ? 1 : 3,
        options: [
          {
            id: `opt_${Date.now().toString(36)}_1`,
            name: idx === 1 ? "Regular" : "Extra Topping",
            price: idx === 1 ? 0 : 40,
            isVeg: dishContext.isVeg !== false,
            isDefault: idx === 1,
            isAvailable: true
          }
        ]
      }
    ]);
    setExpanded(true);
  };

  const handleRemoveGroup = (groupIdx) => {
    updateGroups(safeGroups.filter((_, i) => i !== groupIdx));
  };

  const handlePatchGroup = (groupIdx, patch) => {
    updateGroups(
      safeGroups.map((g, i) => {
        if (i !== groupIdx) return g;
        const merged = { ...g, ...patch };
        if (merged.selectionType === "single") {
          merged.maxSelections = 1;
        }
        return merged;
      })
    );
  };

  const handleAddOption = (groupIdx) => {
    const target = safeGroups[groupIdx];
    if (!target || (target.options || []).length >= MAX_OPTIONS_PER_GROUP) return;
    const nextOptions = [
      ...(target.options || []),
      {
        id: `opt_${Date.now().toString(36)}_${(target.options || []).length + 1}`,
        name: "",
        price: 0,
        isVeg: dishContext.isVeg !== false,
        isDefault: false,
        isAvailable: true
      }
    ];
    handlePatchGroup(groupIdx, { options: nextOptions });
  };

  const handlePatchOption = (groupIdx, optIdx, patch) => {
    const target = safeGroups[groupIdx];
    if (!target) return;
    const nextOptions = (target.options || []).map((opt, idx) =>
      idx === optIdx ? { ...opt, ...patch } : opt
    );
    handlePatchGroup(groupIdx, { options: nextOptions });
  };

  const handleRemoveOption = (groupIdx, optIdx) => {
    const target = safeGroups[groupIdx];
    if (!target) return;
    handlePatchGroup(groupIdx, {
      options: (target.options || []).filter((_, idx) => idx !== optIdx)
    });
  };

  const validCount = normalizeCustomizationGroups(safeGroups).length;

  return (
    <div className="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50/70 dark:bg-[#1F2229] p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-2 text-xs font-bold text-[#1C1C1C] dark:text-neutral-100 cursor-pointer"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-brand" />
          <span>
            Food Customizations — Size, Toppings, Add-ons &amp; Extras ({validCount})
          </span>
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleLoadTemplate}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-[#17191E] text-[11px] font-semibold text-neutral-700 dark:text-neutral-200 hover:border-brand cursor-pointer"
          >
            <Sparkles className="w-3 h-3 text-brand" />
            Load Category Template
          </button>
          <button
            type="button"
            disabled={safeGroups.length >= MAX_CUSTOMIZATION_GROUPS}
            onClick={handleAddGroup}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1C1C1C] dark:bg-neutral-100 text-white dark:text-[#111318] text-[11px] font-bold disabled:opacity-40 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            Add Group
          </button>
        </div>
      </div>

      {expanded && (
        <div className="space-y-3">
          {safeGroups.length === 0 ? (
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
              No custom groups saved yet. Click &quot;Add Group&quot; or &quot;Load Category Template&quot; to configure sizes, toppings, add-ons, and pricing.
            </p>
          ) : (
            safeGroups.map((group, gIdx) => (
              <div
                key={group.id || gIdx}
                className="p-3 rounded-xl bg-white dark:bg-[#17191E] border border-neutral-200 dark:border-neutral-700 space-y-2.5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    value={group.title || ""}
                    maxLength={60}
                    onChange={(e) => handlePatchGroup(gIdx, { title: e.target.value })}
                    placeholder="Group title (e.g., Pizza Size, Extra Toppings)"
                    className="sm:col-span-5 px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-xs font-semibold"
                  />
                  <select
                    value={group.categoryType || "addon"}
                    onChange={(e) => handlePatchGroup(gIdx, { categoryType: e.target.value })}
                    className="sm:col-span-3 px-2 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-xs"
                  >
                    {CUSTOMIZATION_CATEGORY_TYPES.map((ct) => (
                      <option key={ct} value={ct}>
                        {CUSTOMIZATION_CATEGORY_LABELS[ct]}
                      </option>
                    ))}
                  </select>
                  <select
                    value={group.selectionType === "single" ? "single" : "multiple"}
                    onChange={(e) => handlePatchGroup(gIdx, { selectionType: e.target.value })}
                    className="sm:col-span-2 px-2 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-xs"
                  >
                    <option value="single">Single Choice</option>
                    <option value="multiple">Multi Choice</option>
                  </select>
                  <div className="sm:col-span-2 flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(group.required)}
                        onChange={(e) => handlePatchGroup(gIdx, { required: e.target.checked })}
                        className="accent-brand"
                      />
                      Req
                    </label>
                    <button
                      type="button"
                      onClick={() => handleRemoveGroup(gIdx)}
                      aria-label="Remove group"
                      className="p-1 rounded-md text-neutral-400 hover:text-brand cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 pl-2 border-l-2 border-neutral-200 dark:border-neutral-700">
                  {(group.options || []).map((opt, oIdx) => (
                    <div key={opt.id || oIdx} className="grid grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        value={opt.name || ""}
                        maxLength={60}
                        onChange={(e) => handlePatchOption(gIdx, oIdx, { name: e.target.value })}
                        placeholder="Option name (e.g., Large 12&quot;, Extra Cheese)"
                        className="col-span-6 px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-xs"
                      />
                      <div className="col-span-3 relative">
                        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] text-neutral-400">
                          +₹
                        </span>
                        <input
                          type="number"
                          min={0}
                          max={5000}
                          value={opt.price ?? 0}
                          onChange={(e) =>
                            handlePatchOption(gIdx, oIdx, { price: Number(e.target.value) || 0 })
                          }
                          className="w-full pl-6 pr-2 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#1F2229] text-xs tabular-nums"
                        />
                      </div>
                      <label className="col-span-2 inline-flex items-center gap-1 text-[11px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={opt.isVeg !== false}
                          onChange={(e) => handlePatchOption(gIdx, oIdx, { isVeg: e.target.checked })}
                          className="accent-[#24963F]"
                        />
                        Veg
                      </label>
                      <button
                        type="button"
                        onClick={() => handleRemoveOption(gIdx, oIdx)}
                        aria-label="Remove option"
                        className="col-span-1 p-1 text-neutral-400 hover:text-brand justify-self-end cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    disabled={(group.options || []).length >= MAX_OPTIONS_PER_GROUP}
                    onClick={() => handleAddOption(gIdx)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand hover:underline disabled:opacity-40 cursor-pointer pt-0.5"
                  >
                    <Plus className="w-3 h-3" />
                    Add Option
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};

export { CustomizationGroupBuilder };
