const {
  COUPON_ERRORS,
  CouponError,
  normalizeCouponCode,
  applyCoupon
} = require('../src/utils/coupon');

function expectCouponError(fn, code) {
  let error;
  try {
    fn();
  } catch (err) {
    error = err;
  }
  expect(error).toBeInstanceOf(CouponError);
  expect(error.code).toBe(code);
  expect(typeof error.message).toBe('string');
}

describe('Coupon module', () => {
  describe('未使用優惠碼', () => {
    it.each([undefined, null, '', '   '])('couponCode 為 %j 時折扣為 0', (code) => {
      expect(applyCoupon(code, 1000)).toEqual({ couponCode: null, discount: 0 });
    });
  });

  describe('FLOWER100：小計滿 800 折 100', () => {
    it('小計 800 元可使用，折抵 100 元', () => {
      expect(applyCoupon('FLOWER100', 800)).toEqual({ couponCode: 'FLOWER100', discount: 100 });
    });

    it('小計 799 元未達門檻', () => {
      expectCouponError(() => applyCoupon('FLOWER100', 799), COUPON_ERRORS.NOT_APPLICABLE);
    });
  });

  describe('SPRING10：9 折、四捨五入、最多折 300', () => {
    it.each([
      [1000, 100],
      [1234, 123],
      [1235, 124],
      [3000, 300],
      [3500, 300],
      [1, 0]
    ])('小計 %i 元折 %i 元', (subtotal, discount) => {
      expect(applyCoupon('SPRING10', subtotal)).toEqual({ couponCode: 'SPRING10', discount });
    });
  });

  it('SUMMER50 已失效', () => {
    expectCouponError(() => applyCoupon('SUMMER50', 1000), COUPON_ERRORS.EXPIRED);
  });

  it.each(['NOT-A-COUPON', 'FLOWER', 'toString', '__proto__', 'constructor'])(
    '不存在的優惠碼 %s 視為無效',
    (code) => {
      expectCouponError(() => applyCoupon(code, 1000), COUPON_ERRORS.INVALID);
    }
  );

  it('非字串的優惠碼視為無效', () => {
    expectCouponError(() => applyCoupon(100, 1000), COUPON_ERRORS.INVALID);
  });

  describe('不分大小寫', () => {
    it.each(['flower100', 'Flower100', '  flower100  '])('%j 會以大寫 FLOWER100 記錄', (code) => {
      expect(normalizeCouponCode(code)).toBe('FLOWER100');
      expect(applyCoupon(code, 800)).toEqual({ couponCode: 'FLOWER100', discount: 100 });
    });
  });

  it('subtotal 必須為非負整數', () => {
    expect(() => applyCoupon('SPRING10', -1)).toThrow(TypeError);
    expect(() => applyCoupon('SPRING10', 10.5)).toThrow(TypeError);
  });
});
