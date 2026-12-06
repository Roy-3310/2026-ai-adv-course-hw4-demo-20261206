// Coupon rules for checkout. Coupons only discount the product subtotal, never shipping.

const COUPON_ERRORS = Object.freeze({
  INVALID: 'COUPON_INVALID',
  EXPIRED: 'COUPON_EXPIRED',
  NOT_APPLICABLE: 'COUPON_NOT_APPLICABLE'
});

const COUPONS = Object.freeze({
  FLOWER100: Object.freeze({
    active: true,
    minSubtotal: 800,
    calculate: () => 100
  }),
  SPRING10: Object.freeze({
    active: true,
    minSubtotal: 0,
    // subtotal / 10 is exact for integers, avoiding float error from * 0.1
    calculate: (subtotal) => Math.min(Math.round(subtotal / 10), 300)
  }),
  SUMMER50: Object.freeze({
    active: false,
    minSubtotal: 0,
    calculate: () => 50
  })
});

class CouponError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'CouponError';
    this.code = code;
  }
}

/**
 * Normalize a coupon code for lookup and storage (trimmed, upper case).
 * Returns null when no coupon was given (undefined, null or blank string).
 */
function normalizeCouponCode(code) {
  if (code === undefined || code === null) return null;
  if (typeof code !== 'string') {
    throw new CouponError(COUPON_ERRORS.INVALID, 'couponCode 必須為字串');
  }
  const normalized = code.trim().toUpperCase();
  return normalized === '' ? null : normalized;
}

/**
 * Apply a coupon to a product subtotal.
 * Returns { couponCode, discount }; couponCode is null and discount 0 when no coupon is used.
 * Throws CouponError for unknown, expired or not-applicable coupons.
 */
function applyCoupon(code, subtotal) {
  if (!Number.isInteger(subtotal) || subtotal < 0) {
    throw new TypeError('subtotal 必須為非負整數');
  }

  const couponCode = normalizeCouponCode(code);
  if (couponCode === null) {
    return Object.freeze({ couponCode: null, discount: 0 });
  }

  const coupon = Object.prototype.hasOwnProperty.call(COUPONS, couponCode) ? COUPONS[couponCode] : null;
  if (!coupon) {
    throw new CouponError(COUPON_ERRORS.INVALID, '優惠碼無效');
  }
  if (!coupon.active) {
    throw new CouponError(COUPON_ERRORS.EXPIRED, '優惠碼已失效');
  }
  if (subtotal < coupon.minSubtotal) {
    throw new CouponError(
      COUPON_ERRORS.NOT_APPLICABLE,
      `商品小計需滿 ${coupon.minSubtotal.toLocaleString('en-US')} 元才能使用此優惠碼`
    );
  }

  // Never discount more than the subtotal itself
  const discount = Math.min(coupon.calculate(subtotal), subtotal);
  return Object.freeze({ couponCode, discount });
}

module.exports = {
  COUPONS,
  COUPON_ERRORS,
  CouponError,
  normalizeCouponCode,
  applyCoupon
};
