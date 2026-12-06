const {
  DEFAULT_LIMIT,
  MAX_LIMIT,
  parseOrderListQuery,
  buildPagination
} = require('../src/utils/orderListQuery');

describe('Order list query', () => {
  describe('預設值', () => {
    it('不帶參數時為第 1 頁、每頁 10 筆、不篩選狀態', () => {
      expect(parseOrderListQuery({})).toEqual({
        ok: true,
        value: { status: null, page: 1, limit: DEFAULT_LIMIT, offset: 0 }
      });
    });

    it('query 物件省略時也使用預設值', () => {
      expect(parseOrderListQuery().value).toEqual({ status: null, page: 1, limit: 10, offset: 0 });
    });
  });

  describe('status', () => {
    it.each(['pending', 'paid', 'failed'])('允許 %s', (status) => {
      expect(parseOrderListQuery({ status }).value.status).toBe(status);
    });

    it.each(['unknown', '', 'PAID', 'cancelled', ['paid', 'pending']])('拒絕 %j', (status) => {
      const result = parseOrderListQuery({ status });
      expect(result.ok).toBe(false);
      expect(typeof result.message).toBe('string');
    });
  });

  describe('page 與 limit', () => {
    it('字串整數會轉為數字，並計算 offset', () => {
      expect(parseOrderListQuery({ page: '3', limit: '5' }).value).toEqual({
        status: null, page: 3, limit: 5, offset: 10
      });
    });

    it('limit 等於 50 時維持 50', () => {
      expect(parseOrderListQuery({ limit: '50' }).value.limit).toBe(50);
    });

    it('limit 超過 50 時以 50 計，offset 也以 50 計算', () => {
      expect(parseOrderListQuery({ page: '2', limit: '100' }).value).toEqual({
        status: null, page: 2, limit: MAX_LIMIT, offset: 50
      });
    });

    it('limit 為 1 時合法', () => {
      expect(parseOrderListQuery({ limit: '1' }).value.limit).toBe(1);
    });

    it.each(['0', '-1', '1.5', 'abc', '3abc', '', ' 2', ['1', '2']])('page 為 %j 時回錯', (page) => {
      expect(parseOrderListQuery({ page }).ok).toBe(false);
    });

    it.each(['0', '-1', '2.5', 'ten', '', ['5']])('limit 為 %j 時回錯', (limit) => {
      expect(parseOrderListQuery({ limit }).ok).toBe(false);
    });
  });

  describe('buildPagination', () => {
    it('totalPages 無條件進位', () => {
      expect(buildPagination(3, 5, 12)).toEqual({ page: 3, limit: 5, total: 12, totalPages: 3 });
    });

    it('剛好整除時不多一頁', () => {
      expect(buildPagination(1, 5, 10).totalPages).toBe(2);
    });

    it('沒有訂單時 totalPages 為 0', () => {
      expect(buildPagination(1, 10, 0)).toEqual({ page: 1, limit: 10, total: 0, totalPages: 0 });
    });
  });
});
