# AI Review：訂單、付款、運費、購物車

- 日期：2026-12-06
- 基準版本：`9af6f29`（main）
- 範圍：訂單（`orderRoutes` / `orderService`）、付款（`paymentService` / `ecpay`）、運費（`shipping`）、購物車（`cartRoutes` / dualAuth）與相關測試
- 審查方式：
  - security-reviewer、code-reviewer 兩個 subagent 只讀審查
  - test-runner 執行 `test:unit`、`test:integration`
  - 主 session 逐一抽查 High / Medium 項目對應的程式碼
- 狀態：已修正 #1–#7、#11、#14，並修正 #15 的一部分（修正紀錄見文末第七節）；其餘 Low 項目待處理

---

## 一、測試執行結果

| 指令 | 通過 | 失敗 | 跳過 | 備註 |
|------|------|------|------|------|
| `npm run test:unit` | 54 | 0 | 1 | 7 個測試檔 |
| `npm run test:integration` | 10 | 0 | 0 | `tests/integration/order-checkout.integration.test.js` |

- 被跳過的測試：`tests/shipping.test.js:29`，使用 `it.skip('商品小計 1,500 元時免基本運費')`。這正是能抓到 #1 Bug 的邊界測試。
- 警告：只有 Vite 的 `The CJS build of Vite's Node API is deprecated`，不影響測試結果。
- **全綠不代表沒有問題**：下面的 High 問題都沒有被現有測試抓到。

---

## 二、問題總覽

| # | 嚴重度 | 類別 | 標題 | 位置 | 來源 |
|---|--------|------|------|------|------|
| 1 | High | Bug / Test | 剛好 1,500 元仍收運費，對應測試被 skip | `src/utils/shipping.js:40`、`tests/shipping.test.js:29` | Code + Security |
| 2 | High | Security (IDOR) | 訂單詳情沒有檢查擁有者 | `src/routes/orderRoutes.js:351` | Code + Security |
| 3 | High | Bug / Validation | 購物車 PATCH 數量沒有驗證正整數 | `src/routes/cartRoutes.js:296-299` | Code + Security |
| 4 | Medium | Security (Payment) | QueryTradeInfo 沒帶 CheckMacValue 時跳過驗簽 | `src/services/paymentService.js:15` | Code + Security |
| 5 | Medium | Security (Config) | 管理員預設密碼寫死為 `12345678` | `src/database.js:117` | Security |
| 6 | Medium | Test / Doc | skip 讓測試數與文件宣稱的覆蓋範圍失真 | `tests/shipping.test.js:29`、docs | Code |
| 7 | Low | Security (Config) | ECPay 金鑰有 staging fallback | `src/utils/ecpay.js:4-7` | Security |
| 8 | Low | Robustness | 庫存檢查在 transaction 外，扣庫存沒有加條件 | `src/routes/orderRoutes.js:157-175`、`src/services/orderService.js:83` | Security |
| 9 | Low | Security (Auth) | `X-Session-Id` 沒有格式驗證 | `src/middleware/sessionMiddleware.js:2-5` | Security |
| 10 | Low | Security (Auth) | JWT role 取自 token，沒有以 DB 為準 | `src/middleware/authMiddleware.js:18-31` | Security |
| 11 | Low | Security (Info leak) | 頁面渲染錯誤直接回傳 `err.message` | `src/routes/pageRoutes.js:9,17` | Security |
| 12 | Low | Security (Enumeration) | 登入回應時間可推測帳號是否存在 | `src/routes/authRoutes.js:227-243` | Security |
| 13 | Low | Validation | 收件欄位沒有長度上限 | `src/routes/orderRoutes.js:124-139` | Security |
| 14 | Low | Test | 部分斷言偏弱 | `tests/orders.test.js:78-80,121`、`tests/cart.test.js:27` | Code |
| 15 | Low | Doc | OpenAPI 狀態碼不完整 | `src/routes/orderRoutes.js:347` 等 | Code |

統計：High 3、Medium 3、Low 9。

---

## 三、問題詳述

### #1 [High] 剛好 1,500 元仍收運費，對應測試被 skip

- **位置**
  - `src/utils/shipping.js:40`：`return subtotal > SHIPPING_RATES.FREE_SHIPPING_THRESHOLD;`
  - `tests/shipping.test.js:29`：`it.skip(...)`
- **問題**
  - 文件寫的是「滿 1,500 元免基本運費」，等於 `>=`（見 `docs/FEATURES.md:232`、`docs/ARCHITECTURE.md:420`、`docs/README.md:70`、`docs/CHANGELOG.md:73`）。
  - 前端 `public/js/pages/checkout.js:28` 用 `>= 1500`，`views/pages/cart.ejs:17` 用 `< 1500`。
  - 驗收測試 `tests/acceptance/coupon.test.js:74` 也預期 1,500 元免運。
- **情境**：小計剛好 1,500 元並選宅配時：
  - 結帳頁顯示運費 0、總額 1,500。
  - 後端建單算出 `shipping_fee: 120`、`total_amount: 1620`。
  - 送到綠界的金額和使用者看到的不一樣，等於多收客戶的錢。
- **建議**
  - 改成 `>=`。
  - 移除 `.skip`。
  - 補一個 API 層測試（小計 = 1500）。

### #2 [High] `GET /api/orders/:id` 沒有檢查擁有者（IDOR）

- **位置**：`src/routes/orderRoutes.js:351`。這裡用 `findOrderById(req.params.id)`，SQL 沒有帶 `user_id`。
- **問題**
  - 同一個檔案的 `/pay`（446 行）和 `/check-payment`（499 行）都用 `findOrderForUser`。
  - 規格 `docs/FEATURES.md:291,299` 要求「他人訂單視為 404」。
  - 很可能是抽出 orderService 時造成的回歸。
- **情境**
  - 會員 B 用自己的 JWT 查 A 的訂單 id，會拿到 200，內容包含收件人姓名、Email、地址、品項與 `merchant_trade_no`。
  - 訂單 UUID 會出現在 `/ecpay/payment/:orderId`、綠界 `ClientBackURL`、`/orders/:id` 頁面網址、Referer 等地方，有外流的可能。
- **建議**
  - 改用 `findOrderForUser(req.params.id, req.user.userId)`，查不到一律回 404。
  - 補「用他人 token 查詢回 404」的測試。

### #3 [High] `PATCH /api/cart/:itemId` 數量沒有驗證正整數

- **位置**：`src/routes/cartRoutes.js:296-299`。這裡只做 `Number(quantity)` 加上 `Number.isNaN` 檢查。
- **問題**
  - POST 有用共用的 `parsePositiveInteger`（`src/utils/validators.js:15`），PATCH 漏掉了。
  - 很可能是「整理共用輸入驗證」那次重構漏改。
  - 違反規格 `docs/FEATURES.md:191,202`。
- **情境**
  - `0`、`-1`、`null`、`""` 會撞到 DB 的 `CHECK(quantity > 0)`，回 500 INTERNAL_ERROR，而不是 400 VALIDATION_ERROR。
  - `1.5`、`0.01`：
    - SQLite 存成 REAL。
    - 結帳時 subtotal 變成非整數，違反 `docs/DEVELOPMENT.md:51`「金額一律以整數元」。
    - 庫存被扣成小數。
    - 送到綠界的金額被汙染。
  - `true`、`[3]` 會被轉成 1、3，當成合法值。
- **建議**
  - PATCH 改用 `parsePositiveInteger`，並考慮設定上限。
  - 可以在 DB 層或建單時加一道整數檢查作為防禦。
  - 補 0、負數、小數、字串、null 的測試。

### #4 [Medium] QueryTradeInfo 沒帶 CheckMacValue 時跳過驗簽

- **位置**：`src/services/paymentService.js:15`，條件是 `if (tradeInfo.CheckMacValue && !verifyCheckMacValue(...))`。
- **問題**
  - 回應沒有 `CheckMacValue` 欄位時，簽章驗證整段被短路。
  - 規格 `docs/FEATURES.md:380` 要求 `TradeStatus === '1'` 時必須驗證。
- **情境**：攻擊者需要能竄改上游回應（例如 DNS 汙染、惡意 proxy）。只要回傳 `TradeStatus=1` 加上正確的訂單編號與金額，訂單就會被標記為 paid。
- **建議**
  - `TradeStatus === '1'` 時一律呼叫 `verifyCheckMacValue`，缺少簽章就拋錯。
  - 補「缺少簽章」與「MerchantTradeNo 不符」的 integration 測試。
- **已確認沒問題**：
  - `verifyCheckMacValue` 使用 `timingSafeEqual`。
  - 金額與訂單編號都以伺服器端資料為準。
  - `markOrderPaid` 有 `status='pending'` 條件，重複呼叫是冪等的。

### #5 [Medium] 管理員預設密碼寫死

- **位置**：`src/database.js:117`（`process.env.ADMIN_PASSWORD || '12345678'`），`.env.example` 也是同一組值。
- **情境**：部署時忘了設 `ADMIN_PASSWORD`，攻擊者就能用公開的預設帳密登入後台，讀取所有訂單的個資。
- **建議**：正式環境缺少 `ADMIN_PASSWORD` 時拒絕啟動（做法同 `server.js` 對 `JWT_SECRET` 的檢查）。

### #6 [Medium] skip 讓測試數與文件宣稱的覆蓋範圍失真

- **問題**
  - `docs/TESTING.md:16`、`docs/FEATURES.md:17` 寫「55 項 Unit/API」，`docs/CHANGELOG.md:74` 寫「覆蓋免運邊界」。實際上唯一的邊界測試被 skip。
  - 違反 `docs/DEVELOPMENT.md:53`「邊界門檻應各有單元測試」。
- **建議**
  - 移除 skip。
  - CI 可以考慮掃描 `.skip` / `.only`，或在 skipped 數量大於 0 時視為失敗。

### #7 [Low] ECPay 金鑰有 staging fallback

- **位置**：`src/utils/ecpay.js:4-7`
- **問題**：設定 `ECPAY_ENV=production` 卻忘了設金鑰時，系統不會報錯，而是默默用 staging 金鑰簽章。
- **建議**：production 模式下缺少金鑰時拒絕啟動。

### #8 [Low] 庫存檢查在 transaction 外，扣庫存沒有加條件

- **位置**：`src/routes/orderRoutes.js:157-175`、`src/services/orderService.js:83`
- **現況**
  - better-sqlite3 是同步 API，handler 中間沒有 await，單一 process 下不會超賣。
  - 多 process 部署時，會由 `CHECK(stock >= 0)` 擋下並整筆 rollback。使用者看到的是 500，而不是 400 STOCK_INSUFFICIENT。
- **建議**
  - 把庫存檢查移進 transaction。
  - 扣庫存改成 `WHERE id = ? AND stock >= ?`，並檢查 `changes`，為 0 就轉成 400。

### #9 [Low] `X-Session-Id` 沒有格式驗證

- **位置**：`src/middleware/sessionMiddleware.js:2-5`
- **問題**
  - 伺服器端接受任何非空字串。官方前端用的是 `crypto.randomUUID()`，但第三方客戶端可能用低熵值，讓訪客購物車可被猜中。
  - 攻擊者知道受害者的 session id 時，可以事先塞入商品，登入合併後汙染對方的會員購物車。
- **建議**：驗證必須是 UUID 格式，或改由伺服器簽發 session id。

### #10 [Low] JWT role 取自 token，沒有以 DB 為準

- **位置**：`src/middleware/authMiddleware.js:18-31`
- **問題**：管理員被降權後，舊 token 在 7 天效期內仍保有 admin 權限。
- **建議**：從 DB 讀取 role，或加入 token 版本與撤銷機制。

### #11 [Low] 頁面渲染錯誤直接回傳 `err.message`

- **位置**：`src/routes/pageRoutes.js:9,17`
- **問題**：可能洩漏模板路徑等內部錯誤細節。
- **建議**：改用 `next(err)` 交給 errorHandler 處理。

### #12 [Low] 登入回應時間可推測帳號是否存在

- **位置**：`src/routes/authRoutes.js:227-243`
- **問題**：帳號不存在時會直接 return，不跑 bcrypt，回應明顯比較快。
- **建議**
  - 帳號不存在時也用 dummy hash 跑一次比對。
  - 加上 rate limit。

### #13 [Low] 收件欄位沒有長度上限

- **位置**：`src/routes/orderRoutes.js:124-139`
- **建議**：限制長度，例如姓名 ≤ 50、地址 ≤ 200、email ≤ 254。
- **XSS**：目前沒有發現，EJS 和前端都有正確跳脫。

### #14 [Low] 部分斷言偏弱

| 位置 | 問題 |
|------|------|
| `tests/orders.test.js:78-80` | 空購物車只檢查 400，沒檢查 `error === 'CART_EMPTY'` |
| `tests/orders.test.js:121` | 只用 `toHaveProperty('shipping_fee')`，沒驗證數值 |
| `tests/cart.test.js:27` | 只用 `toHaveProperty('quantity')`，沒驗證數值 |

### #15 [Low] OpenAPI 狀態碼不完整

- `GET /api/orders/:id` 修好 #2 之後，應註明「非本人視為 404」。
- `POST /api/orders` 沒有列出 401（`docs/DEVELOPMENT.md:241` 要求列出所有可能的狀態碼）。

---

## 四、測試覆蓋缺口（建議補上）

1. 用他人 token 存取 `GET /api/orders/:id`、`/pay`、`/check-payment` 應回 404。
2. 購物車 PATCH 數量為 0、負數、小數、字串、null 時應回 400。
3. 購物車 PATCH 數量超過庫存時應回 STOCK_INSUFFICIENT。
4. 修改或刪除其他會員、其他 session 的購物車項目應回 404。
5. QueryTradeInfo 缺少 CheckMacValue、MerchantTradeNo 不符時，訂單應維持 pending。
6. 小計剛好 1,500 元時應免運（移除 skip，並加 API 層測試）。
7. 建單時不應帶入訪客 session 的購物車。
8. 建單的配送欄位驗證：`shippingMethod` 無效、`isRemoteArea` 傳字串 `"true"`。
9. 模擬付款 `action: 'fail'` 應轉成 failed，`action` 無效時應回 400。

---

## 五、已確認符合規格的部分

- **建單交易**
  - `createOrderFromCart`（`src/services/orderService.js:86-109`）在單一 `db.transaction()` 內依序完成：建立訂單、寫入品項快照、扣庫存、清空購物車。
  - integration 測試有驗證整筆回滾。
- **建單只接受 JWT**：使用 `router.use(authMiddleware)`。
- **dualAuth**：帶了 Bearer 但 token 無效時直接回 401，不會 fallback 到 session。
- **金額計算**：運費與總額完全由伺服器端計算，不接受前端傳入的金額。`shippingMethod` 有白名單驗證，`isRemoteArea` / `isExpress` 必須是 boolean。
- **SQL**：全部使用參數化查詢，沒有發現 SQL injection。
- **API 回應格式**：審查範圍內都符合 `{ data, error, message }`，錯誤時 `data: null`。
- **登入合併訪客購物車**（`mergeGuestCart`）：在 transaction 內完成，數量以庫存為上限。
- **後台路由**：整個 router 都套用 `authMiddleware` 與 `adminMiddleware`。
- **測試隔離**
  - Vitest 使用 `:memory:` DB。
  - integration 會比對 `database.sqlite` 的雜湊，確認沒被修改。
  - `playwright.config.js` 沒有設定 `webServer`。
  - 全專案只有一處 `.skip`（#1），沒有 `.only`、`.todo`。

---

## 六、建議修正順序

1. **#2 IDOR**：個資外洩，修正只要改一行。
2. **#1 免運門檻**：會多收客戶的錢，前後端也不一致。
3. **#3 購物車 PATCH 驗證**：可能讓金額與庫存變成小數。
4. **#4 驗簽短路**。
5. **#5 管理員預設密碼**。
6. 補齊第四節的測試缺口，並移除 skip（#6）。
7. 其餘 Low 項目。

---

## 七、修正紀錄（2026-12-06）

| # | 狀態 | 修正內容 |
|---|------|----------|
| 1 | ✅ 已修正 | `qualifiesForFreeShipping` 改用 `>=`；移除 `tests/shipping.test.js` 的 `it.skip` |
| 2 | ✅ 已修正 | `GET /api/orders/:id` 改用 `findOrderForUser`；新增「他人訂單回 404」測試 |
| 3 | ✅ 已修正 | PATCH 購物車改用 `parsePositiveInteger`；新增 0、-1、1.5、0.01、"abc"、null、""、true、[3] 回 400 的測試，以及跨 session 更新回 404 的測試 |
| 4 | ✅ 已修正 | `isTradePaid` 在已付款時一律驗證簽章；integration 新增「缺少簽章」與「MerchantTradeNo 不符」的案例 |
| 5 | ✅ 已修正 | `seedAdminUser` 在 `NODE_ENV=production` 且未設 `ADMIN_PASSWORD` 時拋錯 |
| 6 | ✅ 已修正 | 移除 skip；`docs/TESTING.md`、`docs/FEATURES.md` 的測試數改為 58 |
| 7 | ✅ 已修正 | `server.js` 在 `ECPAY_ENV=production` 缺少金鑰時拒絕啟動 |
| 11 | ✅ 已修正 | `pageRoutes` 渲染錯誤改用 `next(err)` 交給 errorHandler |
| 14 | ✅ 已修正 | 斷言改為檢查 `CART_EMPTY`、`shipping_fee` 的數值、`quantity: 1` |
| 15 | ◐ 部分修正 | 已在 `GET /api/orders/:id` 的 404 說明註明「不屬於目前使用者」，並重新產生 `openapi.json`；`POST /api/orders` 的 401 尚未補上 |
| 8, 9, 10, 12, 13 | ⏳ 待處理 | 牽涉架構或認證機制的調整，另開計畫處理 |

**驗證**
- `npm run test:unit`：58 通過、0 失敗、0 跳過
- `npm run test:integration`：10 通過、0 失敗
- 把 `src/` 還原成修正前的版本再跑一次新測試：unit 失敗 3 項、integration 失敗 1 項。代表新測試確實能抓到這些問題。
