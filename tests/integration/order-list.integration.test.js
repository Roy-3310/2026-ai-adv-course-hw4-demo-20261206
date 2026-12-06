const request = require('supertest');
const { v4: uuidv4 } = require('uuid');
const app = require('../setup/testServer');
const { db, resetDatabase } = require('./helpers');

async function registerMember(email) {
  const response = await request(app)
    .post('/api/auth/register')
    .send({ email, password: 'password123', name: '訂單列表測試會員' });
  expect(response.status).toBe(201);
  return response.body.data;
}

// Insert orders directly so created_at and status can be controlled precisely
function insertOrder(userId, { status = 'pending', createdAt }) {
  const id = uuidv4();
  db.prepare(
    `INSERT INTO orders (id, order_no, user_id, recipient_name, recipient_email, recipient_address,
                         subtotal, total_amount, status, created_at)
     VALUES (?, ?, ?, '收件人', 'r@example.com', '台北市', 500, 560, ?, ?)`
  ).run(id, `ORD-TEST-${id.slice(0, 8)}`, userId, status, createdAt);
  return id;
}

function listOrders(token, query = '') {
  return request(app)
    .get(`/api/orders${query}`)
    .set('Authorization', `Bearer ${token}`);
}

describe('GET /api/orders 篩選與分頁（Integration）', () => {
  let member;
  let other;
  let ids;

  beforeEach(async () => {
    resetDatabase();
    member = await registerMember('order-list-member@example.com');
    other = await registerMember('order-list-other@example.com');

    // 12 orders, one per minute; index 11 is the newest. Every third order is paid.
    ids = [];
    for (let i = 0; i < 12; i++) {
      const minute = String(i).padStart(2, '0');
      ids.push(insertOrder(member.user.id, {
        status: i % 3 === 0 ? 'paid' : 'pending',
        createdAt: `2026-01-01 10:${minute}:00`
      }));
    }
    insertOrder(other.user.id, { status: 'paid', createdAt: '2026-01-01 12:00:00' });
    insertOrder(other.user.id, { status: 'failed', createdAt: '2026-01-01 12:01:00' });
  });

  it('第 1 頁回傳最新的 10 筆，順序由新到舊', async () => {
    const res = await listOrders(member.token);

    expect(res.status).toBe(200);
    expect(res.body.data.orders.map(order => order.id)).toEqual([...ids].reverse().slice(0, 10));
    expect(res.body.data.pagination).toEqual({ page: 1, limit: 10, total: 12, totalPages: 2 });
  });

  it('翻頁不重複、不遺漏', async () => {
    const page1 = await listOrders(member.token, '?limit=5&page=1');
    const page2 = await listOrders(member.token, '?limit=5&page=2');
    const page3 = await listOrders(member.token, '?limit=5&page=3');

    const all = [page1, page2, page3].flatMap(res => res.body.data.orders.map(order => order.id));
    expect(all).toEqual([...ids].reverse());
    expect(page3.body.data.pagination).toEqual({ page: 3, limit: 5, total: 12, totalPages: 3 });
  });

  it('超過最後一頁時回傳空陣列，total 不變', async () => {
    const res = await listOrders(member.token, '?page=5');

    expect(res.status).toBe(200);
    expect(res.body.data.orders).toEqual([]);
    expect(res.body.data.pagination).toEqual({ page: 5, limit: 10, total: 12, totalPages: 2 });
  });

  it('status 篩選與分頁一起使用時，total 只計算符合狀態的訂單', async () => {
    const res = await listOrders(member.token, '?status=paid&limit=3');

    const paidIds = ids.filter((_, i) => i % 3 === 0).reverse();
    expect(res.status).toBe(200);
    expect(res.body.data.orders.map(order => order.id)).toEqual(paidIds.slice(0, 3));
    expect(res.body.data.pagination).toEqual({ page: 1, limit: 3, total: 4, totalPages: 2 });
  });

  it('status=failed 不會回傳其他會員的失敗訂單', async () => {
    const res = await listOrders(member.token, '?status=failed');

    expect(res.status).toBe(200);
    expect(res.body.data.orders).toEqual([]);
    expect(res.body.data.pagination.total).toBe(0);
  });

  it('limit=100 時以 50 計，一次回傳全部 12 筆', async () => {
    const res = await listOrders(member.token, '?limit=100');

    expect(res.body.data.orders).toHaveLength(12);
    expect(res.body.data.pagination.limit).toBe(50);
  });

  it.each([
    '?status=unknown',
    '?page=0',
    '?page=abc',
    '?limit=-1',
    '?limit=1.5',
    '?page=1&page=2'
  ])('%s 回傳 400 且 data 為 null', async (query) => {
    const res = await listOrders(member.token, query);

    expect(res.status).toBe(400);
    expect(res.body.data).toBeNull();
    expect(res.body.error).toBe('VALIDATION_ERROR');
    expect(typeof res.body.message).toBe('string');
  });

  it('未登入時回傳 401', async () => {
    const res = await request(app).get('/api/orders');
    expect(res.status).toBe(401);
  });
});
