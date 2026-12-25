const CUSTOMIZATION_CATEGORY_TYPES = ["size", "topping", "addon", "extra"];
const CUSTOMIZATION_CATEGORY_LABELS = {
  size: "Size / Portion",
  topping: "Toppings",
  addon: "Add-ons",
  extra: "Extras & Sides"
};
const MAX_CUSTOMIZATION_GROUPS = 8;
const MAX_OPTIONS_PER_GROUP = 12;
function roundMoney(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}
function slugifyCustomizationId(raw, fallbackPrefix = "opt", idx = 0) {
  const cleaned = String(raw || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 42);
  return cleaned || `${fallbackPrefix}_${idx + 1}`;
}
function normalizeCustomizationOption(rawOpt, idx = 0) {
  if (!rawOpt || typeof rawOpt !== "object") return null;
  const name = String(rawOpt.name || "").trim().slice(0, 60);
  if (!name) return null;
  const rawPrice = Number(rawOpt.price ?? 0);
  const price = Number.isFinite(rawPrice) ? Math.min(5000, Math.max(0, roundMoney(rawPrice))) : 0;
  const id = slugifyCustomizationId(rawOpt.id || name, "opt", idx);
  return {
    id,
    name,
    price,
    isVeg: rawOpt.isVeg !== false,
    isDefault: Boolean(rawOpt.isDefault),
    isAvailable: rawOpt.isAvailable !== false
  };
}
function normalizeCustomizationGroups(rawGroups) {
  if (!Array.isArray(rawGroups)) return [];
  const usedGroupIds = new Set();
  const normalized = [];
  for (let gIdx = 0; gIdx < rawGroups.length && normalized.length < MAX_CUSTOMIZATION_GROUPS; gIdx += 1) {
    const rawGroup = rawGroups[gIdx];
    if (!rawGroup || typeof rawGroup !== "object") continue;
    const title = String(rawGroup.title || "").trim().slice(0, 60);
    if (!title) continue;
    let id = slugifyCustomizationId(rawGroup.id || title, "grp", gIdx);
    while (usedGroupIds.has(id)) {
      id = `${id.slice(0, 38)}_${gIdx + 1}`;
    }
    usedGroupIds.add(id);
    const categoryType = CUSTOMIZATION_CATEGORY_TYPES.includes(rawGroup.categoryType)
      ? rawGroup.categoryType
      : title.toLowerCase().includes("size") || title.toLowerCase().includes("portion")
        ? "size"
        : title.toLowerCase().includes("topping") || title.toLowerCase().includes("cheese")
          ? "topping"
          : title.toLowerCase().includes("extra") || title.toLowerCase().includes("dip") || title.toLowerCase().includes("side")
            ? "extra"
            : "addon";
    const selectionType = rawGroup.selectionType === "single" ? "single" : "multiple";
    const required = Boolean(rawGroup.required);
    const rawOptions = Array.isArray(rawGroup.options) ? rawGroup.options : [];
    const usedOptIds = new Set();
    const options = [];
    for (let oIdx = 0; oIdx < rawOptions.length && options.length < MAX_OPTIONS_PER_GROUP; oIdx += 1) {
      const opt = normalizeCustomizationOption(rawOptions[oIdx], oIdx);
      if (!opt) continue;
      let optId = opt.id;
      while (usedOptIds.has(optId)) {
        optId = `${optId.slice(0, 38)}_${oIdx + 1}`;
      }
      usedOptIds.add(optId);
      options.push({ ...opt, id: optId });
    }
    if (options.length === 0) continue;
    if (selectionType === "single") {
      let seenDefault = false;
      for (const opt of options) {
        if (opt.isDefault && opt.isAvailable && !seenDefault) {
          seenDefault = true;
        } else {
          opt.isDefault = false;
        }
      }
      if (required && !seenDefault) {
        const firstAvail = options.find((o) => o.isAvailable) || options[0];
        if (firstAvail) firstAvail.isDefault = true;
      }
    }
    const maxSelectionsRaw = Number(rawGroup.maxSelections ?? (selectionType === "single" ? 1 : options.length));
    const maxSelections = selectionType === "single"
      ? 1
      : Math.max(1, Math.min(options.length, Number.isFinite(maxSelectionsRaw) ? Math.round(maxSelectionsRaw) : options.length));
    normalized.push({
      id,
      title,
      categoryType,
      selectionType,
      required,
      maxSelections,
      options
    });
  }
  return normalized;
}
function getDefaultCustomizationsForDish(item) {
  if (!item || typeof item !== "object") return [];
  const cat = String(item.category || "").toLowerCase();
  const name = String(item.name || "").toLowerCase();
  const dishIsVeg = item.isVeg !== false;
  if (cat.includes("pizza") || name.includes("pizza")) {
    return normalizeCustomizationGroups([
      {
        id: "pizza_size",
        title: "Choose Pizza Size",
        categoryType: "size",
        selectionType: "single",
        required: true,
        options: [
          { id: "regular_7", name: 'Regular (7")', price: 0, isVeg: true, isDefault: true, isAvailable: true },
          { id: "medium_10", name: 'Medium (10")', price: 90, isVeg: true, isAvailable: true },
          { id: "large_12", name: 'Large (12")', price: 160, isVeg: true, isAvailable: true }
        ]
      },
      {
        id: "pizza_toppings",
        title: "Extra Toppings",
        categoryType: "topping",
        selectionType: "multiple",
        required: false,
        maxSelections: 4,
        options: [
          { id: "extra_mozzarella", name: "Extra Mozzarella Cheese", price: 45, isVeg: true, isAvailable: true },
          { id: "jalapeno_olives", name: "Jalapenos & Black Olives", price: 35, isVeg: true, isAvailable: true },
          { id: "roasted_peppers", name: "Roasted Bell Peppers & Corn", price: 35, isVeg: true, isAvailable: true },
          ...dishIsVeg
            ? [{ id: "peri_paneer", name: "Peri-Peri Paneer Cubes", price: 59, isVeg: true, isAvailable: true }]
            : [{ id: "smoked_chicken", name: "Charred Herb Chicken", price: 69, isVeg: false, isAvailable: true }]
        ]
      },
      {
        id: "pizza_extras",
        title: "Crust & Dip Extras",
        categoryType: "extra",
        selectionType: "multiple",
        required: false,
        maxSelections: 3,
        options: [
          { id: "cheese_burst_crust", name: "Cheese Burst Crust Upgrade", price: 75, isVeg: true, isAvailable: true },
          { id: "garlic_herb_dip", name: "Creamy Garlic Herb Dip", price: 25, isVeg: true, isAvailable: true },
          { id: "chilli_oil_drizzle", name: "Truffle Chilli Oil Drizzle", price: 20, isVeg: true, isAvailable: true }
        ]
      }
    ]);
  }
  if (cat.includes("biryani") || name.includes("biryani") || name.includes("pulao")) {
    return normalizeCustomizationGroups([
      {
        id: "biryani_portion",
        title: "Portion Size",
        categoryType: "size",
        selectionType: "single",
        required: true,
        options: [
          { id: "regular_pack", name: "Regular (Serves 1)", price: 0, isVeg: true, isDefault: true, isAvailable: true },
          { id: "handi_pack", name: "Royal Handi (Serves 2)", price: 120, isVeg: true, isAvailable: true },
          { id: "family_bucket", name: "Family Feast Bucket", price: 250, isVeg: true, isAvailable: true }
        ]
      },
      {
        id: "biryani_addons",
        title: "Add-ons",
        categoryType: "addon",
        selectionType: "multiple",
        required: false,
        maxSelections: 3,
        options: [
          ...dishIsVeg
            ? [{ id: "extra_paneer_pieces", name: "Extra Tandoori Paneer Cubes", price: 55, isVeg: true, isAvailable: true }]
            : [{ id: "extra_boiled_egg", name: "Spiced Masala Egg (2 pcs)", price: 39, isVeg: false, isAvailable: true }],
          { id: "extra_ghee_cashews", name: "Saffron Ghee & Roasted Cashews", price: 45, isVeg: true, isAvailable: true },
          { id: "caramel_birista", name: "Extra Crispy Birista Onions", price: 25, isVeg: true, isAvailable: true }
        ]
      },
      {
        id: "biryani_extras",
        title: "Accompaniments & Extras",
        categoryType: "extra",
        selectionType: "multiple",
        required: false,
        maxSelections: 3,
        options: [
          { id: "burhani_raita", name: "Extra Burhani Garlic Raita", price: 30, isVeg: true, isAvailable: true },
          { id: "mirchi_salan", name: "Hyderabadi Mirchi Ka Salan", price: 35, isVeg: true, isAvailable: true },
          { id: "gulab_jamun_duo", name: "Warm Gulab Jamun (2 pcs)", price: 49, isVeg: true, isAvailable: true }
        ]
      }
    ]);
  }
  if (cat.includes("burger") || name.includes("burger")) {
    return normalizeCustomizationGroups([
      {
        id: "burger_size",
        title: "Burger Stack Size",
        categoryType: "size",
        selectionType: "single",
        required: true,
        options: [
          { id: "single_patty", name: "Classic Single Stack", price: 0, isVeg: true, isDefault: true, isAvailable: true },
          { id: "double_patty", name: "Double Patty Stack", price: 79, isVeg: dishIsVeg, isAvailable: true }
        ]
      },
      {
        id: "burger_toppings",
        title: "Cheese & Toppings",
        categoryType: "topping",
        selectionType: "multiple",
        required: false,
        maxSelections: 4,
        options: [
          { id: "cheddar_slice", name: "Aged Cheddar Cheese Slice", price: 29, isVeg: true, isAvailable: true },
          { id: "caramel_onion_jalapeno", name: "Caramelized Onion & Jalapenos", price: 25, isVeg: true, isAvailable: true },
          { id: "crispy_hashbrown", name: "Golden Hashbrown Layer", price: 39, isVeg: true, isAvailable: true }
        ]
      },
      {
        id: "burger_extras",
        title: "Meal Extras & Dips",
        categoryType: "extra",
        selectionType: "multiple",
        required: false,
        maxSelections: 3,
        options: [
          { id: "peri_fries_addon", name: "Peri-Peri Crinkle Fries", price: 69, isVeg: true, isAvailable: true },
          { id: "chipotle_dip", name: "Smoky Chipotle Dip", price: 25, isVeg: true, isAvailable: true },
          { id: "iced_cola_cup", name: "Chilled Lime Mint Cooler", price: 49, isVeg: true, isAvailable: true }
        ]
      }
    ]);
  }
  if (cat.includes("north indian") || cat.includes("tandoor") || cat.includes("meal") || name.includes("thali") || name.includes("paneer") || name.includes("chicken")) {
    return normalizeCustomizationGroups([
      {
        id: "curry_portion",
        title: "Portion Size",
        categoryType: "size",
        selectionType: "single",
        required: true,
        options: [
          { id: "regular_bowl", name: "Regular Bowl (300g)", price: 0, isVeg: true, isDefault: true, isAvailable: true },
          { id: "large_handi", name: "Full Sharing Portion (500g)", price: 110, isVeg: true, isAvailable: true }
        ]
      },
      {
        id: "curry_addons",
        title: "Breads & Add-ons",
        categoryType: "addon",
        selectionType: "multiple",
        required: false,
        maxSelections: 4,
        options: [
          { id: "butter_naan_pc", name: "Garlic Butter Naan (1 pc)", price: 45, isVeg: true, isAvailable: true },
          { id: "tandoori_roti_pc", name: "Whole Wheat Tandoori Roti", price: 30, isVeg: true, isAvailable: true },
          { id: "jeera_rice_cup", name: "Fragrant Jeera Basmati Rice", price: 75, isVeg: true, isAvailable: true }
        ]
      },
      {
        id: "curry_extras",
        title: "Extras",
        categoryType: "extra",
        selectionType: "multiple",
        required: false,
        maxSelections: 3,
        options: [
          { id: "extra_white_butter", name: "Amul Makkhan & Cream Swirl", price: 25, isVeg: true, isAvailable: true },
          { id: "mint_chutney_onions", name: "Sirka Onions & Mint Chutney", price: 15, isVeg: true, isAvailable: true }
        ]
      }
    ]);
  }
  if (cat.includes("south indian") || name.includes("dosa") || name.includes("idli") || name.includes("vada")) {
    return normalizeCustomizationGroups([
      {
        id: "tiffin_size",
        title: "Preparation & Size",
        categoryType: "size",
        selectionType: "single",
        required: true,
        options: [
          { id: "classic_style", name: "Classic Crisp Style", price: 0, isVeg: true, isDefault: true, isAvailable: true },
          { id: "ghee_roast_style", name: "Pure Cow Ghee Roast", price: 35, isVeg: true, isAvailable: true },
          { id: "jumbo_family_style", name: "Family Jumbo Paper Style", price: 65, isVeg: true, isAvailable: true }
        ]
      },
      {
        id: "tiffin_toppings",
        title: "Podi, Cheese & Toppings",
        categoryType: "topping",
        selectionType: "multiple",
        required: false,
        maxSelections: 3,
        options: [
          { id: "gunpowder_podi", name: "Milagai Gunpowder Podi", price: 25, isVeg: true, isAvailable: true },
          { id: "melted_cheese_top", name: "Grated Cheddar & Paneer", price: 40, isVeg: true, isAvailable: true }
        ]
      },
      {
        id: "tiffin_extras",
        title: "Sides & Extras",
        categoryType: "extra",
        selectionType: "multiple",
        required: false,
        maxSelections: 3,
        options: [
          { id: "medu_vada_pc", name: "Crispy Medu Vada (1 pc)", price: 39, isVeg: true, isAvailable: true },
          { id: "extra_sambar_chutney", name: "Extra Hot Sambar & Chutney Trio", price: 20, isVeg: true, isAvailable: true }
        ]
      }
    ]);
  }
  if (cat.includes("chinese") || cat.includes("sushi") || name.includes("noodle") || name.includes("momo") || name.includes("sushi")) {
    return normalizeCustomizationGroups([
      {
        id: "wok_portion",
        title: "Portion Size",
        categoryType: "size",
        selectionType: "single",
        required: true,
        options: [
          { id: "regular_box", name: "Regular Box", price: 0, isVeg: true, isDefault: true, isAvailable: true },
          { id: "large_sharing_box", name: "Large Sharing Pack", price: 95, isVeg: true, isAvailable: true }
        ]
      },
      {
        id: "wok_addons",
        title: "Toppings & Add-ons",
        categoryType: "addon",
        selectionType: "multiple",
        required: false,
        maxSelections: 3,
        options: [
          { id: "burnt_garlic_crisp", name: "Crispy Burnt Garlic & Sesame", price: 25, isVeg: true, isAvailable: true },
          ...dishIsVeg
            ? [{ id: "crispy_paneer_toss", name: "Crispy Wok-Tossed Paneer", price: 55, isVeg: true, isAvailable: true }]
            : [{ id: "shredded_chilli_chicken", name: "Extra Wok Chicken Topping", price: 65, isVeg: false, isAvailable: true }]
        ]
      },
      {
        id: "wok_extras",
        title: "Dips & Extras",
        categoryType: "extra",
        selectionType: "multiple",
        required: false,
        maxSelections: 3,
        options: [
          { id: "schezwan_chilli_oil", name: "House Schezwan Chilli Oil Dip", price: 25, isVeg: true, isAvailable: true },
          { id: "steamed_momos_2pc", name: "Steamed Veg Momos (2 pcs)", price: 45, isVeg: true, isAvailable: true }
        ]
      }
    ]);
  }
  if (cat.includes("cafe") || cat.includes("dessert") || name.includes("coffee") || name.includes("brownie") || name.includes("jamun")) {
    return normalizeCustomizationGroups([
      {
        id: "cafe_size",
        title: "Serving Size",
        categoryType: "size",
        selectionType: "single",
        required: true,
        options: [
          { id: "regular_serve", name: "Regular Serving", price: 0, isVeg: true, isDefault: true, isAvailable: true },
          { id: "large_serve", name: "Large / Double Serving", price: 60, isVeg: true, isAvailable: true }
        ]
      },
      {
        id: "cafe_toppings",
        title: "Toppings & Drizzles",
        categoryType: "topping",
        selectionType: "multiple",
        required: false,
        maxSelections: 3,
        options: [
          { id: "dark_choco_drizzle", name: "Belgian Dark Chocolate Drizzle", price: 30, isVeg: true, isAvailable: true },
          { id: "roasted_nuts_saffron", name: "Roasted Pistachio & Almond Flakes", price: 35, isVeg: true, isAvailable: true }
        ]
      },
      {
        id: "cafe_extras",
        title: "Extras",
        categoryType: "extra",
        selectionType: "multiple",
        required: false,
        maxSelections: 2,
        options: [
          { id: "vanilla_scoop", name: "Vanilla Bean Ice Cream Scoop", price: 45, isVeg: true, isAvailable: true },
          { id: "espresso_shot", name: "Extra Arabica Espresso Shot", price: 35, isVeg: true, isAvailable: true }
        ]
      }
    ]);
  }
  return normalizeCustomizationGroups([
    {
      id: "dish_size",
      title: "Portion Size",
      categoryType: "size",
      selectionType: "single",
      required: true,
      options: [
        { id: "regular", name: "Regular Portion", price: 0, isVeg: true, isDefault: true, isAvailable: true },
        { id: "large", name: "Large Portion", price: 85, isVeg: true, isAvailable: true }
      ]
    },
    {
      id: "dish_addons",
      title: "Add-ons & Extras",
      categoryType: "addon",
      selectionType: "multiple",
      required: false,
      maxSelections: 3,
      options: [
        { id: "extra_dip_side", name: "House Chutney & Dip Side", price: 25, isVeg: true, isAvailable: true },
        { id: "chef_special_topping", name: "Chef's Extra Garnish & Butter", price: 35, isVeg: true, isAvailable: true }
      ]
    }
  ]);
}
function getEffectiveCustomizationGroups(item) {
  if (!item || typeof item !== "object") return [];
  if (Array.isArray(item.customizationGroups)) {
    return normalizeCustomizationGroups(item.customizationGroups);
  }
  return getDefaultCustomizationsForDish(item);
}
function hasCustomizableOptions(item) {
  const groups = getEffectiveCustomizationGroups(item);
  return groups.some((g) => g.options.some((o) => o.isAvailable !== false));
}
function getInitialSelectionsForGroups(groups) {
  const map = {};
  for (const group of groups || []) {
    const availableOpts = (group.options || []).filter((o) => o.isAvailable !== false);
    if (availableOpts.length === 0) {
      map[group.id] = [];
      continue;
    }
    if (group.selectionType === "single") {
      const def = availableOpts.find((o) => o.isDefault) || (group.required ? availableOpts[0] : null);
      map[group.id] = def ? [def.id] : [];
    } else {
      map[group.id] = availableOpts.filter((o) => o.isDefault).slice(0, group.maxSelections || availableOpts.length).map((o) => o.id);
    }
  }
  return map;
}
function resolveSelectedCustomizations(effectiveGroups, rawSelected) {
  const groups = Array.isArray(effectiveGroups) ? effectiveGroups : [];
  const selectionMap = new Map();
  if (Array.isArray(rawSelected)) {
    for (const entry of rawSelected) {
      if (!entry || typeof entry !== "object") continue;
      const gId = String(entry.groupId || "").trim();
      const oId = String(entry.optionId || "").trim();
      if (!gId || !oId) continue;
      if (!selectionMap.has(gId)) selectionMap.set(gId, []);
      selectionMap.get(gId).push(oId);
    }
  } else if (rawSelected && typeof rawSelected === "object") {
    for (const [gId, optList] of Object.entries(rawSelected)) {
      if (!Array.isArray(optList)) continue;
      selectionMap.set(String(gId), optList.map((v) => String(v || "").trim()).filter(Boolean));
    }
  }
  const selectedCustomizations = [];
  const missingRequiredGroups = [];
  const invalidSelections = [];
  let customizationTotal = 0;
  for (const group of groups) {
    const requestedIds = Array.from(new Set(selectionMap.get(group.id) || []));
    const validForGroup = [];
    for (const optId of requestedIds) {
      const opt = group.options.find((o) => o.id === optId);
      if (!opt) {
        invalidSelections.push({ groupId: group.id, optionId: optId, reason: "Unknown customization option." });
        continue;
      }
      if (opt.isAvailable === false) {
        invalidSelections.push({ groupId: group.id, optionId: optId, reason: `${opt.name} is currently unavailable.` });
        continue;
      }
      validForGroup.push(opt);
    }
    const maxAllowed = group.selectionType === "single" ? 1 : (group.maxSelections || group.options.length);
    if (validForGroup.length > maxAllowed) {
      invalidSelections.push({
        groupId: group.id,
        optionId: validForGroup[maxAllowed].id,
        reason: `You can select at most ${maxAllowed} option(s) for ${group.title}.`
      });
    }
    const clampedForGroup = validForGroup.slice(0, maxAllowed);
    if (group.required && clampedForGroup.length === 0) {
      missingRequiredGroups.push({ id: group.id, title: group.title });
    }
    for (const opt of clampedForGroup) {
      const price = roundMoney(opt.price);
      customizationTotal = roundMoney(customizationTotal + price);
      selectedCustomizations.push({
        groupId: group.id,
        groupTitle: group.title,
        categoryType: group.categoryType,
        optionId: opt.id,
        name: opt.name,
        price
      });
    }
  }
  for (const [gId, optIds] of selectionMap.entries()) {
    if (!groups.some((g) => g.id === gId) && optIds.length > 0) {
      invalidSelections.push({
        groupId: gId,
        optionId: optIds[0],
        reason: "Customization group is no longer offered for this dish."
      });
    }
  }
  const keyParts = selectedCustomizations
    .map((s) => `${s.groupId}:${s.optionId}`)
    .sort();
  const customizationKey = keyParts.length > 0 ? keyParts.join("|") : "default";
  const customizationSummary = selectedCustomizations
    .map((s) => s.price > 0 ? `${s.name} (+₹${s.price})` : s.name)
    .join(" · ")
    .slice(0, 220);
  return {
    selectedCustomizations,
    customizationTotal,
    customizationSummary,
    customizationKey,
    missingRequiredGroups,
    invalidSelections
  };
}
function buildCartLineId(itemId, customizationKey = "default") {
  const cleanId = String(itemId || "item").trim();
  const cleanKey = String(customizationKey || "default").trim() || "default";
  return `${cleanId}__${cleanKey}`;
}
function computeCustomizedUnitPrice(basePrice, customizationTotal = 0) {
  return roundMoney(Math.max(1, Number(basePrice || 0) + Number(customizationTotal || 0)));
}
function validateOrderCustomizations({ items, authoritativeItemsMap }) {
  if (!Array.isArray(items) || items.length === 0) {
    return {
      valid: false,
      code: "EMPTY_CART",
      error: "At least one item is required for order validation.",
      verifiedItems: [],
      subtotal: 0
    };
  }
  if (items.length > 20) {
    return {
      valid: false,
      code: "TOO_MANY_ITEMS",
      error: "Cart cannot exceed 20 line items.",
      verifiedItems: [],
      subtotal: 0
    };
  }
  const verifiedItems = [];
  let subtotal = 0;
  for (const rawEntry of items) {
    const itemId = String(rawEntry?.itemId || rawEntry?.id || "").trim();
    const quantity = Math.round(Number(rawEntry?.quantity || 0));
    if (!itemId || !Number.isFinite(quantity) || quantity < 1 || quantity > 50) {
      return {
        valid: false,
        code: "INVALID_LINE_ITEM",
        error: "Each cart item must have a valid itemId and quantity between 1 and 50.",
        verifiedItems: [],
        subtotal: 0
      };
    }
    const dish = authoritativeItemsMap instanceof Map
      ? authoritativeItemsMap.get(itemId)
      : authoritativeItemsMap?.[itemId];
    if (!dish) {
      return {
        valid: false,
        code: "ITEM_NOT_FOUND",
        error: `Dish "${rawEntry?.name || itemId}" was not found on this restaurant's active menu.`,
        verifiedItems: [],
        subtotal: 0
      };
    }
    if (dish.isAvailable === false) {
      return {
        valid: false,
        code: "ITEM_UNAVAILABLE",
        error: `"${dish.name}" is currently marked out of stock by the kitchen.`,
        verifiedItems: [],
        subtotal: 0
      };
    }
    const authoritativeBasePrice = roundMoney(dish.price);
    if (rawEntry.basePrice !== undefined && rawEntry.basePrice !== null) {
      const clientBase = roundMoney(rawEntry.basePrice);
      if (Math.abs(clientBase - authoritativeBasePrice) > 0.01) {
        return {
          valid: false,
          code: "PRICE_MISMATCH",
          error: `Menu price mismatch detected for "${dish.name}". Expected ₹${authoritativeBasePrice}, received ₹${clientBase}.`,
          verifiedItems: [],
          subtotal: 0
        };
      }
    }
    const effectiveGroups = getEffectiveCustomizationGroups(dish);
    const rawSelectedList = Array.isArray(rawEntry.selectedCustomizations)
      ? rawEntry.selectedCustomizations
      : Array.isArray(rawEntry.selectedOptions)
        ? rawEntry.selectedOptions
        : [];
    const resolved = resolveSelectedCustomizations(effectiveGroups, rawSelectedList);
    if (resolved.invalidSelections.length > 0) {
      return {
        valid: false,
        code: "INVALID_CUSTOMIZATION",
        error: resolved.invalidSelections[0].reason,
        verifiedItems: [],
        subtotal: 0
      };
    }
    if (resolved.missingRequiredGroups.length > 0) {
      return {
        valid: false,
        code: "MISSING_REQUIRED_CUSTOMIZATION",
        error: `Please select a required option for "${resolved.missingRequiredGroups[0].title}" on ${dish.name}.`,
        verifiedItems: [],
        subtotal: 0
      };
    }
    for (const clientOpt of rawSelectedList) {
      if (clientOpt && clientOpt.price !== undefined && clientOpt.price !== null) {
        const matched = resolved.selectedCustomizations.find(
          (s) => s.groupId === String(clientOpt.groupId || "") && s.optionId === String(clientOpt.optionId || "")
        );
        if (!matched || Math.abs(roundMoney(clientOpt.price) - matched.price) > 0.01) {
          return {
            valid: false,
            code: "PRICE_MISMATCH",
            error: `Customization price mismatch detected on "${dish.name}" (${clientOpt.name || clientOpt.optionId}).`,
            verifiedItems: [],
            subtotal: 0
          };
        }
      }
    }
    const unitPrice = computeCustomizedUnitPrice(authoritativeBasePrice, resolved.customizationTotal);
    if (rawEntry.unitPrice !== undefined && rawEntry.unitPrice !== null) {
      const clientUnit = roundMoney(rawEntry.unitPrice);
      if (Math.abs(clientUnit - unitPrice) > 0.01) {
        return {
          valid: false,
          code: "PRICE_MISMATCH",
          error: `Total unit price mismatch on "${dish.name}". Expected ₹${unitPrice}, received ₹${clientUnit}.`,
          verifiedItems: [],
          subtotal: 0
        };
      }
    }
    const lineTotal = roundMoney(unitPrice * quantity);
    subtotal = roundMoney(subtotal + lineTotal);
    verifiedItems.push({
      itemId: dish.id || itemId,
      name: dish.name,
      isVeg: dish.isVeg !== false,
      basePrice: authoritativeBasePrice,
      customizationTotal: resolved.customizationTotal,
      price: unitPrice,
      unitPrice,
      quantity,
      lineTotal,
      customizationKey: resolved.customizationKey,
      customizationSummary: resolved.customizationSummary,
      selectedCustomizations: resolved.selectedCustomizations
    });
  }
  return {
    valid: true,
    code: "OK",
    error: null,
    verifiedItems,
    subtotal
  };
}
export {
  CUSTOMIZATION_CATEGORY_LABELS,
  CUSTOMIZATION_CATEGORY_TYPES,
  MAX_CUSTOMIZATION_GROUPS,
  MAX_OPTIONS_PER_GROUP,
  buildCartLineId,
  computeCustomizedUnitPrice,
  getDefaultCustomizationsForDish,
  getEffectiveCustomizationGroups,
  getInitialSelectionsForGroups,
  hasCustomizableOptions,
  normalizeCustomizationGroups,
  resolveSelectedCustomizations,
  validateOrderCustomizations
};
