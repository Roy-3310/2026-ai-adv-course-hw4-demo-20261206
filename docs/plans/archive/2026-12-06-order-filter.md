# 我的訂單篩選與分頁（Issue #7）

## User Story

身為會員，我想在「我的訂單」依付款狀態篩選並分頁瀏覽，訂單變多時仍能快速找到要看的訂單。

## Spec

- `GET /api/orders` 支援 query：
  - `status`：`pending`、`paid`、`failed`；省略時不篩選
  - `page`：正整數，預設 1
  - `limit`：正整數，預設 10，超過 50 以 50 計
- 只回傳自己的訂單，依 `created_at` 由新到舊（同秒以 rowid 由新到舊）
- 回應：`{ data: { orders, pagination: { page, limit, total, totalPages } }, error, message }`，與 `GET /api/admin/orders` 相同
- `status` 不在允許值內，或 `page`、`limit` 不是正整數 → 400 `VALIDATION_ERROR`，`data: null`
- 前台訂單頁配合新格式顯示，並提供上一頁／下一頁

不在範圍：後台訂單列表調整、日期區間或關鍵字搜尋、前台篩選 UI。

## Tasks

1. [x] 新增 `src/utils/orderListQuery.js`：`parseOrderListQuery()`、`buildPagination()`（純函式）
2. [x] `orderService.listOrdersForUser(userId, { status, limit, offset })` 回傳 `{ orders, total }`
3. [x] `GET /api/orders` 驗證 query、回傳 `pagination`，更新 `@openapi`
4. [x] 前台 `public/js/pages/orders.js`、`views/pages/orders.ejs` 讀取新格式並加上翻頁
5. [x] 單元測試 `tests/orderListQuery.test.js`；整合測試 `tests/integration/order-list.integration.test.js`
6. [x] 驗收測試 `npm run test:acceptance -- order-filter` 通過
7. [x] 更新 FEATURES、ARCHITECTURE、TESTING、README、CHANGELOG 與 `openapi.json`
