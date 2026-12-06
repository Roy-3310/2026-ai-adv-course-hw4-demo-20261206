// Query parsing for the member order list (GET /api/orders). Pure: no Express or DB.
const { parsePositiveInteger } = require('./validators');

const ORDER_STATUSES = Object.freeze(['pending', 'paid', 'failed']);
const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

/**
 * Parse { status, page, limit } from a query object.
 * Missing values use defaults; limit above MAX_LIMIT is capped.
 * Returns { ok: true, value: { status, page, limit, offset } } or { ok: false, message }.
 */
function parseOrderListQuery(query = {}) {
  const { status, page, limit } = query;

  if (status !== undefined && !ORDER_STATUSES.includes(status)) {
    return { ok: false, message: `status 必須為 ${ORDER_STATUSES.join('、')} 其中之一` };
  }

  const parsedPage = page === undefined ? DEFAULT_PAGE : parsePositiveInteger(page);
  if (parsedPage === null) {
    return { ok: false, message: 'page 必須為正整數' };
  }

  const parsedLimit = limit === undefined ? DEFAULT_LIMIT : parsePositiveInteger(limit);
  if (parsedLimit === null) {
    return { ok: false, message: 'limit 必須為正整數' };
  }

  const finalLimit = Math.min(parsedLimit, MAX_LIMIT);

  return {
    ok: true,
    value: {
      status: status === undefined ? null : status,
      page: parsedPage,
      limit: finalLimit,
      offset: (parsedPage - 1) * finalLimit
    }
  };
}

function buildPagination(page, limit, total) {
  return { page, limit, total, totalPages: Math.ceil(total / limit) };
}

module.exports = {
  ORDER_STATUSES,
  DEFAULT_PAGE,
  DEFAULT_LIMIT,
  MAX_LIMIT,
  parseOrderListQuery,
  buildPagination
};
