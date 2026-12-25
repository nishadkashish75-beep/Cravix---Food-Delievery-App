const DEFAULT_COMMISSION_CONFIG = {
  restaurantCommissionPct: 18,
  deliveryPlatformFeePct: 0,
  autoSettleOnlineOrders: false
};

const SETTLEMENT_STATUS_META = {
  pending: {
    label: "Pending",
    badgeClass: "bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800"
  },
  processing: {
    label: "Processing",
    badgeClass: "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800"
  },
  settled: {
    label: "Settled",
    badgeClass: "bg-[#24963F]/10 dark:bg-[#24963F]/20 text-[#24963F] border-[#24963F]/30"
  },
  voided: {
    label: "Voided",
    badgeClass: "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700"
  }
};

function roundToTwoDecimals(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

function normalizeCommissionConfig(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const rawRestPct = Number(source.restaurantCommissionPct);
  const rawDeliveryPct = Number(source.deliveryPlatformFeePct);
  const restaurantCommissionPct = Number.isFinite(rawRestPct)
    ? Math.min(50, Math.max(0, roundToTwoDecimals(rawRestPct)))
    : DEFAULT_COMMISSION_CONFIG.restaurantCommissionPct;
  const deliveryPlatformFeePct = Number.isFinite(rawDeliveryPct)
    ? Math.min(30, Math.max(0, roundToTwoDecimals(rawDeliveryPct)))
    : DEFAULT_COMMISSION_CONFIG.deliveryPlatformFeePct;
  const autoSettleOnlineOrders = Boolean(source.autoSettleOnlineOrders);
  return {
    restaurantCommissionPct,
    deliveryPlatformFeePct,
    autoSettleOnlineOrders
  };
}

function paiseToRupees(paise) {
  return Math.round(paise) / 100;
}

function calculatePaymentSplit({
  subtotal,
  discount = 0,
  deliveryFee = 0,
  taxes = 0,
  totalAmount,
  commissionConfig = DEFAULT_COMMISSION_CONFIG,
  restaurantCommissionOverridePct = null
}) {
  const baseConfig = normalizeCommissionConfig(commissionConfig);
  const hasOverride =
    restaurantCommissionOverridePct !== null &&
    restaurantCommissionOverridePct !== undefined &&
    restaurantCommissionOverridePct !== "" &&
    Number.isFinite(Number(restaurantCommissionOverridePct));
  const config = hasOverride
    ? {
        ...baseConfig,
        restaurantCommissionPct: Math.min(50, Math.max(0, roundToTwoDecimals(restaurantCommissionOverridePct)))
      }
    : baseConfig;

  const safeSubtotal = Math.max(0, Number(subtotal) || 0);
  const safeDiscount = Math.max(0, Math.min(safeSubtotal, Number(discount) || 0));
  const safeDeliveryFee = Math.max(0, Number(deliveryFee) || 0);
  const computedFoodGross = Math.max(0, safeSubtotal - safeDiscount);
  const safeTaxes = Math.max(0, Number(taxes) || 0);
  const fallbackTotal = Math.max(1, computedFoodGross + safeDeliveryFee + safeTaxes);
  const safeTotalAmount = Number.isFinite(Number(totalAmount)) && Number(totalAmount) >= 1
    ? Number(totalAmount)
    : fallbackTotal;

  const totalOrderPaise = Math.max(100, Math.round(safeTotalAmount * 100));
  const deliveryFeePaise = Math.min(totalOrderPaise, Math.max(0, Math.round(safeDeliveryFee * 100)));
  const rawFoodGrossPaise = Math.max(0, Math.round(computedFoodGross * 100));
  const foodGrossPaise = Math.min(totalOrderPaise - deliveryFeePaise, rawFoodGrossPaise);
  const applicableChargesPaise = Math.max(0, totalOrderPaise - foodGrossPaise - deliveryFeePaise);

  const restaurantCommissionPaise = Math.round(
    (foodGrossPaise * config.restaurantCommissionPct) / 100
  );
  const restaurantAmountPaise = Math.max(0, foodGrossPaise - restaurantCommissionPaise);

  const deliveryPlatformFeePaise = Math.round(
    (deliveryFeePaise * config.deliveryPlatformFeePct) / 100
  );
  const deliveryPartnerAmountPaise = Math.max(0, deliveryFeePaise - deliveryPlatformFeePaise);

  const adminAmountPaise = Math.max(
    0,
    totalOrderPaise - restaurantAmountPaise - deliveryPartnerAmountPaise
  );
  const adminCommissionPaise = restaurantCommissionPaise + deliveryPlatformFeePaise;

  return {
    subtotal: paiseToRupees(Math.round(safeSubtotal * 100)),
    discount: paiseToRupees(Math.round(safeDiscount * 100)),
    grossFoodAmount: paiseToRupees(foodGrossPaise),
    deliveryFee: paiseToRupees(deliveryFeePaise),
    applicableCharges: paiseToRupees(applicableChargesPaise),
    totalOrderAmount: paiseToRupees(totalOrderPaise),
    restaurantCommissionPct: config.restaurantCommissionPct,
    restaurantCommissionAmount: paiseToRupees(restaurantCommissionPaise),
    restaurantAmount: paiseToRupees(restaurantAmountPaise),
    deliveryPlatformFeePct: config.deliveryPlatformFeePct,
    deliveryPlatformFeeAmount: paiseToRupees(deliveryPlatformFeePaise),
    deliveryPartnerAmount: paiseToRupees(deliveryPartnerAmountPaise),
    adminCommissionAmount: paiseToRupees(adminCommissionPaise),
    adminAmount: paiseToRupees(adminAmountPaise),
    autoSettleOnlineOrders: config.autoSettleOnlineOrders
  };
}

function formatExactCurrency(amount) {
  const safe = Number(amount);
  if (!Number.isFinite(safe)) return "\u20B90.00";
  return `\u20B9${safe.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
}

export {
  calculatePaymentSplit,
  DEFAULT_COMMISSION_CONFIG,
  formatExactCurrency,
  normalizeCommissionConfig,
  SETTLEMENT_STATUS_META
};
