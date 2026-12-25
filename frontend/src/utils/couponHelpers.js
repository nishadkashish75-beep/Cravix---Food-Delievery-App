function normalizeCouponCode(raw) {
  return String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "")
    .slice(0, 32);
}

const DEFAULT_SEED_COUPONS = [
  {
    code: "CRAVIX20",
    title: "20% OFF up to ₹120",
    description: "Save 20% on food subtotal for orders above ₹299",
    discountType: "percentage",
    discountValue: 20,
    maxDiscountAmount: 120,
    minOrderAmount: 299,
    isActive: true,
    validFrom: "2025-01-01T00:00:00Z",
    validUntil: "2028-12-31T23:59:59Z",
    usageLimit: 500,
    usedCount: 0
  },
  {
    code: "WELCOME50",
    title: "Flat ₹50 OFF",
    description: "Instant ₹50 savings on any meal worth ₹199 or more",
    discountType: "fixed",
    discountValue: 50,
    maxDiscountAmount: 50,
    minOrderAmount: 199,
    isActive: true,
    validFrom: "2025-01-01T00:00:00Z",
    validUntil: "2028-12-31T23:59:59Z",
    usageLimit: 1000,
    usedCount: 0
  },
  {
    code: "FEAST150",
    title: "Flat ₹150 OFF on Party Orders",
    description: "Enjoy ₹150 off large group & family feasts above ₹699",
    discountType: "fixed",
    discountValue: 150,
    maxDiscountAmount: 150,
    minOrderAmount: 699,
    isActive: true,
    validFrom: "2025-01-01T00:00:00Z",
    validUntil: "2028-12-31T23:59:59Z",
    usageLimit: 300,
    usedCount: 0
  },
  {
    code: "BITE15",
    title: "15% OFF up to ₹100",
    description: "Classic 15% savings unlocked on orders ₹499 & above",
    discountType: "percentage",
    discountValue: 15,
    maxDiscountAmount: 100,
    minOrderAmount: 499,
    isActive: true,
    validFrom: "2025-01-01T00:00:00Z",
    validUntil: "2028-12-31T23:59:59Z",
    usageLimit: 0,
    usedCount: 0
  }
];

function formatCouponBenefit(coupon) {
  if (!coupon) return "";
  if (coupon.discountType === "percentage") {
    const cap = Number(coupon.maxDiscountAmount || 0);
    return cap > 0
      ? `${coupon.discountValue}% OFF up to ₹${cap}`
      : `${coupon.discountValue}% OFF`;
  }
  return `Flat ₹${coupon.discountValue} OFF`;
}

function validateCouponForOrder(coupon, subtotal, nowMs = Date.now()) {
  if (!coupon || typeof coupon !== "object") {
    return {
      valid: false,
      discountAmount: 0,
      reason: "Coupon code not found."
    };
  }
  const safeSubtotal = Math.max(0, Number(subtotal) || 0);
  if (coupon.isActive === false) {
    return {
      valid: false,
      discountAmount: 0,
      reason: `Coupon ${coupon.code} is currently inactive.`
    };
  }
  if (coupon.validFrom) {
    const startMs = Date.parse(coupon.validFrom);
    if (Number.isFinite(startMs) && nowMs < startMs) {
      return {
        valid: false,
        discountAmount: 0,
        reason: `Coupon ${coupon.code} is not active yet.`
      };
    }
  }
  if (coupon.validUntil) {
    const endMs = Date.parse(coupon.validUntil);
    if (Number.isFinite(endMs) && nowMs > endMs) {
      return {
        valid: false,
        discountAmount: 0,
        reason: `Coupon ${coupon.code} has expired.`
      };
    }
  }
  const usageLimit = Math.max(0, Math.round(Number(coupon.usageLimit) || 0));
  const usedCount = Math.max(0, Math.round(Number(coupon.usedCount) || 0));
  if (usageLimit > 0 && usedCount >= usageLimit) {
    return {
      valid: false,
      discountAmount: 0,
      reason: `Coupon ${coupon.code} has reached its maximum redemptions.`
    };
  }
  const minOrderAmount = Math.max(0, Number(coupon.minOrderAmount) || 0);
  if (safeSubtotal < minOrderAmount) {
    const shortfall = Math.max(1, Math.ceil(minOrderAmount - safeSubtotal));
    return {
      valid: false,
      discountAmount: 0,
      reason: `Minimum order of ₹${minOrderAmount} required for ${coupon.code} (add ₹${shortfall} more).`
    };
  }

  let rawDiscount = 0;
  const val = Math.max(0, Number(coupon.discountValue) || 0);
  if (coupon.discountType === "percentage") {
    const pct = Math.min(90, val);
    rawDiscount = Math.round((safeSubtotal * pct) / 100);
    const maxCap = Math.max(0, Number(coupon.maxDiscountAmount) || 0);
    if (maxCap > 0) {
      rawDiscount = Math.min(rawDiscount, maxCap);
    }
  } else {
    rawDiscount = Math.round(val);
  }
  const discountAmount = Math.max(0, Math.min(Math.max(0, safeSubtotal - 1), rawDiscount));
  if (discountAmount <= 0) {
    return {
      valid: false,
      discountAmount: 0,
      reason: "Order subtotal is too low for this coupon."
    };
  }

  return {
    valid: true,
    discountAmount,
    coupon: {
      ...coupon,
      code: normalizeCouponCode(coupon.code),
      title: coupon.title || formatCouponBenefit(coupon)
    }
  };
}

function computeOrderBillBreakdown({ subtotal, appliedCoupon = null, nowMs = Date.now() }) {
  const safeSubtotal = Math.max(0, Math.round(Number(subtotal) || 0));
  const deliveryFee = safeSubtotal >= 499 || safeSubtotal === 0 ? 0 : 35;
  const couponValidation = appliedCoupon
    ? validateCouponForOrder(appliedCoupon, safeSubtotal, nowMs)
    : { valid: false, discountAmount: 0, reason: "" };
  const discount = couponValidation.valid ? couponValidation.discountAmount : 0;
  const taxes = Math.round(Math.max(0, safeSubtotal - discount) * 0.05);
  const totalAmount = safeSubtotal > 0
    ? Math.max(1, safeSubtotal + deliveryFee + taxes - discount)
    : 0;
  return {
    subtotal: safeSubtotal,
    deliveryFee,
    discount,
    taxes,
    totalAmount,
    couponValidation
  };
}

export {
  computeOrderBillBreakdown,
  DEFAULT_SEED_COUPONS,
  formatCouponBenefit,
  normalizeCouponCode,
  validateCouponForOrder
};
