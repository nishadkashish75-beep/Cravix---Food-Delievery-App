const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
function sanitizeId(raw) {
  const cleaned = raw.toLowerCase().trim().replace(/[^a-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}
function clampString(value, maxLen) {
  return value.trim().slice(0, maxLen);
}
function clampNumber(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}
function formatCurrency(amount) {
  return `\u20B9${Math.round(amount).toLocaleString("en-IN")}`;
}
function validateRestaurantInput(input) {
  if (!input.name.trim() || input.name.trim().length > 100) {
    return "Restaurant name must be between 1 and 100 characters.";
  }
  if (!input.city.trim() || input.city.trim().length > 60) {
    return "Please select a valid city.";
  }
  if (!input.locality.trim() || input.locality.trim().length > 80) {
    return "Please select a valid locality.";
  }
  if (!input.cuisines.trim() || input.cuisines.trim().length > 140) {
    return "Cuisines must be between 1 and 140 characters.";
  }
  if (!input.featuredDish.trim() || input.featuredDish.trim().length > 100) {
    return "Featured dish must be between 1 and 100 characters.";
  }
  if (input.deliveryTimeMins < 5 || input.deliveryTimeMins > 120) {
    return "Delivery time must be between 5 and 120 minutes.";
  }
  if (input.costForTwo < 50 || input.costForTwo > 2e4) {
    return "Cost for two must be between \u20B950 and \u20B920,000.";
  }
  return null;
}
function validateMenuItemInput(input) {
  if (!input.name.trim() || input.name.trim().length > 100) {
    return "Dish name must be between 1 and 100 characters.";
  }
  if (!input.category.trim() || input.category.trim().length > 60) {
    return "Category must be between 1 and 60 characters.";
  }
  if (input.description.trim().length > 280) {
    return "Description cannot exceed 280 characters.";
  }
  if (input.price < 1 || input.price > 5e4) {
    return "Price must be between \u20B91 and \u20B950,000.";
  }
  return null;
}
function validateAddressInput(input) {
  if (!input.label.trim() || input.label.trim().length > 40) {
    return "Address label (e.g., Home, Office) is required.";
  }
  if (input.street.trim().length < 3 || input.street.trim().length > 200) {
    return "Street / Flat details must be between 3 and 200 characters.";
  }
  if (!input.locality.trim() || input.locality.trim().length > 80) {
    return "Locality is required.";
  }
  if (!input.city.trim() || input.city.trim().length > 60) {
    return "City is required.";
  }
  if (input.phone.trim().length < 7 || input.phone.trim().length > 20) {
    return "Phone number must be between 7 and 20 characters.";
  }
  return null;
}
function extractReadableError(err, fallback = "Operation failed. Please try again.") {
  if (!err) return fallback;
  const raw = err instanceof Error ? err.message : String(err);
  if (!raw || !raw.trim()) return fallback;
  if (raw.trim().startsWith("{")) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.error === "string" && parsed.error.trim()) {
        const msg = parsed.error.trim();
        if (/Missing or insufficient permissions/i.test(msg)) {
          return `Permission check failed${parsed.path ? ` (${parsed.path})` : ""}. Please verify your account role or retry.`;
        }
        return msg;
      }
    } catch {
      // fall through
    }
  }
  return raw;
}
export {
  ID_PATTERN,
  clampNumber,
  clampString,
  extractReadableError,
  formatCurrency,
  sanitizeId,
  validateAddressInput,
  validateMenuItemInput,
  validateRestaurantInput
};
